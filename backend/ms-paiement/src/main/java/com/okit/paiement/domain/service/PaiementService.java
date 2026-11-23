package com.okit.paiement.domain.service;

import com.okit.paiement.api.dto.FactureDto;
import com.okit.paiement.api.dto.PaiementDto;
import com.okit.paiement.api.dto.Requetes.DemandePaiement;
import com.okit.paiement.api.dto.Requetes.DemandeRemboursement;
import com.okit.paiement.config.PaiementProperties;
import com.okit.paiement.domain.exception.EtatInvalideException;
import com.okit.paiement.domain.exception.NotFoundException;
import com.okit.paiement.domain.exception.PaiementRefuseException;
import com.okit.paiement.domain.exception.RequeteInvalideException;
import com.okit.paiement.persistence.entity.Facture;
import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;
import com.okit.paiement.messaging.PaiementEventPublisher;
import com.okit.paiement.persistence.repository.FactureRepository;
import com.okit.paiement.persistence.repository.PaiementRepository;
import com.okit.paiement.psp.DebitPsp;
import com.okit.paiement.psp.PaiementPspClient;
import com.okit.paiement.psp.ResultatPsp;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

import java.math.BigDecimal;
import java.time.Year;
import java.util.List;
import java.util.Set;

/**
 * Orchestration du paiement : persistance -> appel PSP (hors transaction DB) ->
 * mise à jour transactionnelle et émission de la facture. L'appel réseau au PSP
 * n'est jamais tenu à l'intérieur d'une transaction ouverte (même principe que
 * ms-commande), pour ne pas bloquer une connexion pendant un appel distant.
 */
@Service
@Slf4j
public class PaiementService {

    /** Statuts qui signifient "l'argent a été encaissé" : sert à l'idempotence. */
    private static final Set<StatutPaiement> ENCAISSES =
            Set.of(StatutPaiement.ACCEPTE, StatutPaiement.REMBOURSE_PARTIEL, StatutPaiement.REMBOURSE);

    private final PaiementRepository paiements;
    private final FactureRepository factures;
    private final PaiementPspClient psp;
    private final PaiementProperties properties;
    private final TransactionTemplate tx;
    private final PaiementEventPublisher evenements;

    public PaiementService(PaiementRepository paiements, FactureRepository factures,
                           PaiementPspClient psp, PaiementProperties properties,
                           TransactionTemplate tx, PaiementEventPublisher evenements) {
        this.paiements = paiements;
        this.factures = factures;
        this.psp = psp;
        this.properties = properties;
        this.tx = tx;
        this.evenements = evenements;
    }

    /**
     * Règle une commande. Idempotent : si la commande est déjà encaissée, renvoie
     * le paiement existant sans réappeler le PSP. En cas de refus du PSP, lève une
     * {@link PaiementRefuseException} (HTTP 402).
     */
    public PaiementDto payer(String idUtilisateur, DemandePaiement demande) {
        // 1. Idempotence : la commande a-t-elle déjà un règlement encaissé ?
        var dejaRegle = paiements.findByIdCommandeAndStatutIn(demande.idCommande(), ENCAISSES);
        if (dejaRegle.isPresent()) {
            log.info("Commande {} déjà réglée (paiement {}), pas de nouvel encaissement",
                    demande.idCommande(), dejaRegle.get().getId());
            return PaiementDto.de(dejaRegle.get());
        }

        String devise = properties.devise();

        // 2. Trace du paiement en attente, avant l'appel au PSP (transaction courte).
        Paiement enAttente = tx.execute(s -> paiements.save(
                Paiement.enAttente(demande.idCommande(), idUtilisateur, demande.montantTtc(), devise)));
        Long idPaiement = enAttente.getId();

        // 3. Appel au PSP, HORS transaction DB.
        ResultatPsp resultat = psp.debiter(
                new DebitPsp(demande.idCommande(), idUtilisateur, demande.montantTtc(), devise));

        // 4. Suite transactionnelle selon le verdict du PSP.
        if (resultat.accepte()) {
            PaiementDto dto = tx.execute(s -> {
                Paiement p = recharger(idPaiement);
                p.marquerAccepte(resultat.referenceTransaction());
                Facture facture = factures.save(Facture.pour(p, numeroFacture()));
                log.info("Paiement {} accepté (commande {}), facture {}",
                        p.getId(), p.getIdCommande(), facture.getNumero());
                return PaiementDto.de(p);
            });
            // Événement publié APRÈS le commit (best-effort : voir le publisher).
            evenements.publierReussi(dto.idCommande(), dto.idUtilisateur(),
                    dto.idTransaction(), dto.montantTtc(), dto.devise());
            return dto;
        }

        tx.executeWithoutResult(s -> recharger(idPaiement).marquerRefuse(resultat.motifEchec()));
        evenements.publierEchoue(demande.idCommande(), idUtilisateur,
                demande.montantTtc(), devise, resultat.motifEchec());
        log.info("Paiement refusé pour la commande {} : {}", demande.idCommande(), resultat.motifEchec());
        throw new PaiementRefuseException(resultat.motifEchec());
    }

    /** Rembourse (total ou partiel) une transaction encaissée. */
    public void rembourser(DemandeRemboursement demande) {
        Paiement paiement = paiements.findByIdTransactionPsp(demande.idTransaction())
                .orElseThrow(() -> new NotFoundException(
                        "Aucun paiement pour la transaction " + demande.idTransaction()));

        if (!paiement.getStatut().estRemboursable()) {
            throw new EtatInvalideException(
                    "Paiement non remboursable (statut " + paiement.getStatut() + ")");
        }
        BigDecimal restant = paiement.getMontantTtc().subtract(paiement.getMontantRembourse());
        if (demande.montantTtc().compareTo(restant) > 0) {
            throw new RequeteInvalideException(
                    "Remboursement (" + demande.montantTtc() + ") supérieur au montant restant (" + restant + ")");
        }

        // Débloque l'argent chez le PSP, HORS transaction DB.
        psp.rembourser(demande.idTransaction(), demande.montantTtc());

        tx.executeWithoutResult(s -> paiements.findByIdTransactionPsp(demande.idTransaction())
                .orElseThrow()
                .enregistrerRemboursement(demande.montantTtc()));
        // TODO (étape 6) : consommer REFUND_REQUESTED / publier le remboursement effectué.
        log.info("Remboursement de {} enregistré sur la transaction {}",
                demande.montantTtc(), demande.idTransaction());
    }

    /** Facture d'une commande. L'acheteur ne voit que la sienne ; le vendeur, toutes. */
    @Transactional(readOnly = true)
    public FactureDto factureDeCommande(Long idCommande, String idUtilisateur, boolean estVendeur) {
        Facture facture = factures.findByIdCommande(idCommande)
                .filter(f -> estVendeur || f.getIdUtilisateur().equals(idUtilisateur))
                // on ne révèle pas l'existence de la facture d'un autre acheteur
                .orElseThrow(() -> new NotFoundException("Aucune facture pour la commande " + idCommande));
        return FactureDto.de(facture);
    }

    /** Historique des paiements de l'acheteur connecté. */
    @Transactional(readOnly = true)
    public List<PaiementDto> mesPaiements(String idUtilisateur) {
        return paiements.findByIdUtilisateurOrderByDateCreationDesc(idUtilisateur)
                .stream().map(PaiementDto::de).toList();
    }

    private Paiement recharger(Long idPaiement) {
        return paiements.findById(idPaiement)
                .orElseThrow(() -> new IllegalStateException("Paiement " + idPaiement + " introuvable"));
    }

    /** Numéro lisible et unique : "FACLI-<annee>-<000001>". */
    private String numeroFacture() {
        long sequence = factures.prochainNumeroSequence();
        return "%s-%d-%06d".formatted(properties.facture().prefixe(), Year.now().getValue(), sequence);
    }
}
