package com.okit.paiement.psp;

import com.okit.paiement.config.PaiementProperties;
import com.stripe.Stripe;
import com.stripe.exception.CardException;
import com.stripe.exception.StripeException;
import com.stripe.model.PaymentIntent;
import com.stripe.model.Refund;
import com.stripe.net.RequestOptions;
import com.stripe.param.PaymentIntentCreateParams;
import com.stripe.param.RefundCreateParams;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/**
 * Implémentation réelle du PSP via Stripe (mode test).
 *
 * Le contrat avec ms-commande ne transporte pas de carte : le paiement est
 * confirmé côté serveur avec un moyen de paiement de test Stripe
 * (ex. {@code pm_card_visa}). C'est un vrai appel à l'API Stripe, qui produit
 * une transaction visible dans le dashboard — rien n'est simulé ici.
 *
 * Active par défaut (okit.paiement.psp.mode = stripe).
 */
@Component
@ConditionalOnProperty(prefix = "okit.paiement.psp", name = "mode", havingValue = "stripe", matchIfMissing = true)
public class StripePspClient implements PaiementPspClient {

    private static final Logger log = LoggerFactory.getLogger(StripePspClient.class);

    private final PaiementProperties properties;

    public StripePspClient(PaiementProperties properties) {
        this.properties = properties;
    }

    @PostConstruct
    void configurerCle() {
        Stripe.apiKey = properties.psp().stripeApiKey();
        if (Stripe.apiKey == null || Stripe.apiKey.isBlank()) {
            log.warn("STRIPE_API_KEY absente : les appels Stripe échoueront. "
                    + "Renseignez-la dans .env ou passez okit.paiement.psp.mode=fake.");
        }
    }

    @Override
    public ResultatPsp debiter(DebitPsp demande) {
        long montant = PaiementPspClient.enPlusPetiteUnite(demande.montantTtc());
        try {
            PaymentIntentCreateParams params = PaymentIntentCreateParams.builder()
                    .setAmount(montant)
                    .setCurrency(demande.devise().toLowerCase())
                    .setConfirm(true)
                    .setPaymentMethod(properties.psp().stripePaymentMethod())
                    .setAutomaticPaymentMethods(
                            PaymentIntentCreateParams.AutomaticPaymentMethods.builder()
                                    .setEnabled(true)
                                    .setAllowRedirects(
                                            PaymentIntentCreateParams.AutomaticPaymentMethods.AllowRedirects.NEVER)
                                    .build())
                    .putMetadata("id_commande", String.valueOf(demande.idCommande()))
                    .putMetadata("id_utilisateur", demande.idUtilisateur())
                    .build();

            // Idempotence PSP : un seul encaissement même si ms-commande réessaie.
            RequestOptions options = RequestOptions.builder()
                    .setIdempotencyKey("okit-commande-" + demande.idCommande())
                    .build();

            PaymentIntent intent = PaymentIntent.create(params, options);
            if ("succeeded".equals(intent.getStatus())) {
                return ResultatPsp.accepte(intent.getId());
            }
            // Non abouti sans exception (ex. requires_action) : traité comme un refus.
            return ResultatPsp.refuse("Paiement non abouti (statut Stripe : " + intent.getStatus() + ")");

        } catch (CardException e) {
            // Carte refusée (ex. pm_card_chargeDeclined) : refus métier, pas une panne.
            String motif = e.getStripeError() != null && e.getStripeError().getMessage() != null
                    ? e.getStripeError().getMessage()
                    : "Carte refusée";
            return ResultatPsp.refuse(motif);
        } catch (StripeException e) {
            throw new PspIndisponibleException("Appel Stripe en échec : " + e.getMessage(), e);
        }
    }

    @Override
    public void rembourser(String referenceTransaction, BigDecimal montant) {
        try {
            RefundCreateParams params = RefundCreateParams.builder()
                    .setPaymentIntent(referenceTransaction)
                    .setAmount(PaiementPspClient.enPlusPetiteUnite(montant))
                    .build();
            Refund.create(params);
        } catch (StripeException e) {
            throw new PspIndisponibleException(
                    "Remboursement Stripe en échec pour " + referenceTransaction + " : " + e.getMessage(), e);
        }
    }
}
