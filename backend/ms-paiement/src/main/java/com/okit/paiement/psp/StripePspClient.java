package com.okit.paiement.psp;

import com.okit.paiement.config.PaiementProperties;
import com.stripe.Stripe;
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

/**
 * Implémentation réelle via Stripe (mode test). Crée un PaymentIntent NON confirmé :
 * c'est l'app (PaymentSheet) qui collecte la carte et confirme. Le serveur ne voit
 * jamais la carte. Actif par défaut (okit.paiement.psp.mode = stripe).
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
        Stripe.apiKey = properties.psp().secretKey();
        if (Stripe.apiKey == null || Stripe.apiKey.isBlank()) {
            log.warn("Clé secrète Stripe absente : les appels échoueront. "
                    + "Renseignez STRIPE_API_KEY (.env) ou passez okit.paiement.psp.mode=fake.");
        }
    }

    @Override
    public IntentionPsp creerIntention(DebitPsp demande) {
        try {
            PaymentIntentCreateParams params = PaymentIntentCreateParams.builder()
                    .setAmount(demande.montantCentimes())
                    .setCurrency(demande.devise().toLowerCase())
                    .setAutomaticPaymentMethods(
                            PaymentIntentCreateParams.AutomaticPaymentMethods.builder()
                                    .setEnabled(true)
                                    .build())
                    .putMetadata("id_commande", String.valueOf(demande.idCommande()))
                    .putMetadata("id_utilisateur", demande.idUtilisateur())
                    .build();

            // Idempotence : un réessai ne crée pas une seconde intention pour la même commande.
            RequestOptions options = RequestOptions.builder()
                    .setIdempotencyKey("okit-commande-" + demande.idCommande())
                    .build();

            PaymentIntent intent = PaymentIntent.create(params, options);
            return new IntentionPsp(intent.getId(), intent.getClientSecret());
        } catch (StripeException e) {
            throw new PspIndisponibleException("Création de l'intention Stripe en échec : " + e.getMessage(), e);
        }
    }

    @Override
    public String recupererClientSecret(String paymentIntentId) {
        try {
            return PaymentIntent.retrieve(paymentIntentId).getClientSecret();
        } catch (StripeException e) {
            throw new PspIndisponibleException(
                    "Récupération de l'intention " + paymentIntentId + " en échec : " + e.getMessage(), e);
        }
    }

    @Override
    public void rembourser(String paymentIntentId, long montantCentimes) {
        try {
            RefundCreateParams params = RefundCreateParams.builder()
                    .setPaymentIntent(paymentIntentId)
                    .setAmount(montantCentimes)
                    .build();
            Refund.create(params);
        } catch (StripeException e) {
            throw new PspIndisponibleException(
                    "Remboursement Stripe en échec pour " + paymentIntentId + " : " + e.getMessage(), e);
        }
    }
}
