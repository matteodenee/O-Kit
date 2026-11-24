package com.okit.paiement.domain.service;

import com.okit.paiement.api.dto.FactureDto;
import com.okit.paiement.api.dto.IntentionDto;
import com.okit.paiement.api.dto.PaiementDto;
import com.okit.paiement.api.dto.Requetes.DemandeRemboursement;
import com.okit.paiement.client.CommandeClient;
import com.okit.paiement.config.PaiementProperties;
import com.okit.paiement.domain.exception.EtatInvalideException;
import com.okit.paiement.domain.exception.NotFoundException;
import com.okit.paiement.domain.exception.RequeteInvalideException;
import com.okit.paiement.messaging.PaiementEventPublisher;
import com.okit.paiement.persistence.entity.EvenementStripe;
import com.okit.paiement.persistence.entity.Facture;
import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;
import com.okit.paiement.persistence.repository.EvenementStripeRepository;
import com.okit.paiement.persistence.repository.FactureRepository;
import com.okit.paiement.persistence.repository.PaiementRepository;
import com.okit.paiement.psp.DebitPsp;
import com.okit.paiement.psp.EvenementStripeDecode;
import com.okit.paiement.psp.IntentionPsp;
import com.okit.paiement.psp.PaiementPspClient;
import com.okit.paiement.psp.StripeWebhookVerifier;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Year;
import java.util.List;
import java.util.Set;

/**
 * Orchestration du paiement selon le cours :
 * - creerIntention : montant calculé serveur -> PaymentIntent -> client_secret rendu à l'app ;
 * - traiterEvenement : le WEBHOOK est la source de vérité (seul à changer le statut), idempotent ;
 * - remboursement : action vendeur.
 * Les appels réseau (Stripe, commande) se font hors transaction DB.
 */
@Service
@Slf4j
public class PaiementService {

    /** Statuts "actifs" (tout sauf ECHOUE) : au plus un par commande. */
    private static final Set<StatutPaiement> ACTIFS =
            Set.of(StatutPaiement.CREE, StatutPaiement.REUSSI, StatutPaiement.REMBOURSE);

    private final PaiementRepository paiements;
    private final FactureRepository factures;
    private final EvenementStripeRepository evenements;
    private final PaiementPspClient psp;
    private final StripeWebhookVerifier webhookVerifier;
    private final CommandeClient commandeClient;
    private final PaiementProperties properties;
    private final TransactionTemplate tx;
    private final PaiementEventPublisher publisher;

    public PaiementService(PaiementRepository paiements, FactureRepository factures,
                           EvenementStripeRepository evenements, PaiementPspClient psp,
                           StripeWebhookVerifier webhookVerifier, CommandeClient commandeClient,
                           PaiementProperties properties, TransactionTemplate tx,
                           PaiementEventPublisher publisher) {
        this.paiements = paiements;
        this.factures = factures;
        this.evenements = evenements;
        this.psp = psp;
        this.webhookVerifier = webhookVerifier;
        this.commandeClient = commandeClient;
        this.properties = properties;
        this.tx = tx;
        this.publisher = publisher;
    }

    /**
     * Crée (ou récupère) l'intention de paiement d'une commande et renvoie le client_secret.
     * Le montant est récupéré auprès de ms-commande (jamais lu dans la requête de l'app).
     */
    public IntentionDto creerIntention(Long idCommande, String idUtilisateur, String bearerToken) {
        // Idempotence : une intention active existe déjà ?
        var existant = paiements.findByIdCommandeAndStatutIn(idCommande, ACTIFS);
        if (existant.isPresent()) {
            Paiement p = existant.get();
            if (p.getStatut() != StatutPaiement.CREE) {
                throw new EtatInvalideException("La commande " + idCommande + " est déjà payée");
            }
            String secret = psp.recupererClientSecret(p.getStripePaymentIntentId());
            return new IntentionDto(secret, properties.psp().publishableKey());
        }

        long montantCentimes = commandeClient.recupererMontantCentimes(idCommande, bearerToken);
        String devise = properties.devise();

        // Trace CREE avant l'appel à Stripe (transaction courte).
        Paiement enCours = tx.execute(s -> paiements.save(
                Paiement.creer(idCommande, idUtilisateur, montantCentimes, devise)));
        Long idPaiement = enCours.getId();

        // Appel à Stripe HORS transaction.
        IntentionPsp intention = psp.creerIntention(
                new DebitPsp(idCommande, idUtilisateur, montantCentimes, devise));

        tx.executeWithoutResult(s -> recharger(idPaiement).associerIntent(intention.paymentIntentId()));
        log.info("Intention créée pour la commande {} : {}", idCommande, intention.paymentIntentId());
        return new IntentionDto(intention.clientSecret(), properties.psp().publishableKey());
    }

    /**
     * Traite un webhook Stripe (déjà vérifié par signature en amont). SOURCE DE VÉRITÉ :
     * seul endroit qui passe un paiement à REUSSI/ECHOUE. Idempotent (table evenements_stripe).
     */
    public void traiterEvenement(String payload, String signature) {
        EvenementStripeDecode evt = webhookVerifier.verifierEtDecoder(payload, signature);

        // Mise à jour + trace de l'événement dans la MÊME transaction ; renvoie la publication à faire après commit.
        Runnable publication = tx.execute(s -> {
            if (evenements.existsById(evt.eventId())) {
                log.debug("Événement {} déjà traité, ignoré", evt.eventId());
                return null;
            }
            evenements.save(new EvenementStripe(evt.eventId(), evt.type()));

            if (evt.paymentIntentId() == null) {
                return null;
            }
            Paiement p = paiements.findByStripePaymentIntentId(evt.paymentIntentId()).orElse(null);
            if (p == null) {
                log.info("Webhook pour un PaymentIntent inconnu ({}), ignoré", evt.paymentIntentId());
                return null;
            }

            if (EvenementStripeDecode.PAYMENT_SUCCEEDED.equals(evt.type()) && !p.estReussi()) {
                p.marquerReussi();
                Facture facture = factures.save(Facture.pour(p, numeroFacture()));
                log.info("Paiement {} réussi (commande {}), facture {}",
                        p.getStripePaymentIntentId(), p.getIdCommande(), facture.getNumero());
                Long idc = p.getIdCommande();
                String idu = p.getIdUtilisateur();
                String pi = p.getStripePaymentIntentId();
                long montant = p.getMontantCentimes();
                String devise = p.getDevise();
                return () -> publisher.publierReussi(idc, idu, pi, montant, devise);
            }

            if (EvenementStripeDecode.PAYMENT_FAILED.equals(evt.type()) && p.getStatut() == StatutPaiement.CREE) {
                p.marquerEchoue(evt.motifEchec());
                log.info("Paiement échoué (commande {}) : {}", p.getIdCommande(), evt.motifEchec());
                Long idc = p.getIdCommande();
                String idu = p.getIdUtilisateur();
                long montant = p.getMontantCentimes();
                String devise = p.getDevise();
                String motif = evt.motifEchec();
                return () -> publisher.publierEchoue(idc, idu, montant, devise, motif);
            }
            return null;
        });

        if (publication != null) {
            publication.run();   // publication APRÈS le commit (best-effort)
        }
    }

    /** Rembourse (total ou partiel) un paiement, via son PaymentIntent. Montant en euros dans la requête. */
    public void rembourser(DemandeRemboursement demande) {
        String paymentIntentId = demande.idTransaction();
        long montantCentimes = enCentimes(demande.montantTtc());

        Paiement paiement = paiements.findByStripePaymentIntentId(paymentIntentId)
                .orElseThrow(() -> new NotFoundException("Aucun paiement pour la transaction " + paymentIntentId));
        if (!paiement.getStatut().estRemboursable()) {
            throw new EtatInvalideException("Paiement non remboursable (statut " + paiement.getStatut() + ")");
        }
        long restant = paiement.getMontantCentimes() - paiement.getMontantRembourseCentimes();
        if (montantCentimes > restant) {
            throw new RequeteInvalideException("Remboursement supérieur au montant restant");
        }

        psp.rembourser(paymentIntentId, montantCentimes);
        tx.executeWithoutResult(s -> paiements.findByStripePaymentIntentId(paymentIntentId)
                .orElseThrow().enregistrerRemboursement(montantCentimes));
        log.info("Remboursement de {} centimes enregistré sur {}", montantCentimes, paymentIntentId);
    }

    /** Facture d'une commande. L'acheteur ne voit que la sienne ; le vendeur, toutes. */
    @Transactional(readOnly = true)
    public FactureDto factureDeCommande(Long idCommande, String idUtilisateur, boolean estVendeur) {
        Facture facture = factures.findByIdCommande(idCommande)
                .filter(f -> estVendeur || f.getIdUtilisateur().equals(idUtilisateur))
                .orElseThrow(() -> new NotFoundException("Aucune facture pour la commande " + idCommande));
        return FactureDto.de(facture);
    }

    /** Historique des paiements de l'acheteur connecté. */
    @Transactional(readOnly = true)
    public List<PaiementDto> mesPaiements(String idUtilisateur) {
        return paiements.findByIdUtilisateurOrderByDateCreationDesc(idUtilisateur)
                .stream().map(PaiementDto::de).toList();
    }

    /** Tous les paiements (vue vendeur / back-office). */
    @Transactional(readOnly = true)
    public List<PaiementDto> tousPaiements() {
        return paiements.findAll().stream().map(PaiementDto::de).toList();
    }

    private Paiement recharger(Long idPaiement) {
        return paiements.findById(idPaiement)
                .orElseThrow(() -> new IllegalStateException("Paiement " + idPaiement + " introuvable"));
    }

    private String numeroFacture() {
        long sequence = factures.prochainNumeroSequence();
        return "%s-%d-%06d".formatted(properties.facture().prefixe(), Year.now().getValue(), sequence);
    }

    private static long enCentimes(BigDecimal montantEuros) {
        return montantEuros.setScale(2, RoundingMode.HALF_UP).movePointRight(2).longValueExact();
    }
}
