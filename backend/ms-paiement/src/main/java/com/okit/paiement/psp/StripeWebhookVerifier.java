package com.okit.paiement.psp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.okit.paiement.config.PaiementProperties;
import com.stripe.exception.SignatureVerificationException;
import com.stripe.model.Event;
import com.stripe.net.Webhook;
import org.springframework.stereotype.Component;

/**
 * Vérifie la signature d'un webhook Stripe (header Stripe-Signature) avec le webhook-secret,
 * puis décode l'événement. Toujours actif : c'est de la crypto locale, sans réseau — donc
 * pas besoin de double factice. Signature invalide -> {@link SignatureWebhookInvalideException} (400).
 */
@Component
public class StripeWebhookVerifier {

    private final String webhookSecret;
    private final ObjectMapper objectMapper;

    public StripeWebhookVerifier(PaiementProperties properties, ObjectMapper objectMapper) {
        this.webhookSecret = properties.psp().webhookSecret();
        this.objectMapper = objectMapper;
    }

    public EvenementStripeDecode verifierEtDecoder(String payload, String signature) {
        Event event;
        try {
            event = Webhook.constructEvent(payload, signature, webhookSecret);
        } catch (SignatureVerificationException e) {
            throw new SignatureWebhookInvalideException("Signature de webhook invalide : " + e.getMessage());
        }

        String paymentIntentId = null;
        String motifEchec = null;
        try {
            String rawJson = event.getDataObjectDeserializer().getRawJson();
            if (rawJson != null) {
                JsonNode objet = objectMapper.readTree(rawJson);
                paymentIntentId = texteOuNull(objet.path("id"));
                motifEchec = texteOuNull(objet.path("last_payment_error").path("message"));
            }
        } catch (Exception e) {
            // Corps vérifié par la signature mais illisible : on remonte en 400 plutôt que d'ignorer.
            throw new SignatureWebhookInvalideException("Corps de webhook illisible : " + e.getMessage());
        }

        return new EvenementStripeDecode(event.getId(), event.getType(), paymentIntentId, motifEchec);
    }

    private static String texteOuNull(JsonNode node) {
        return node != null && node.isTextual() ? node.asText() : null;
    }
}
