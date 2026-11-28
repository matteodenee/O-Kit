package com.okit.paiement.messaging;

/**
 * Noms RabbitMQ de ms-paiement. Même convention que ms-catalogue / ms-utilisateur
 * sur main : exchange {@code okit.<domaine>.events}, clés de routage versionnées
 * {@code x.y.v1}, files {@code <service>.<event>.v1} avec dead-letter.
 */
public final class PaiementMessagingTopology {

    // --- Événements PUBLIÉS par ms-paiement ---
    public static final String EXCHANGE = "okit.paiement.events";
    public static final String PAYMENT_SUCCEEDED_ROUTING_KEY = "payment.succeeded.v1";
    public static final String PAYMENT_FAILED_ROUTING_KEY = "payment.failed.v1";

    // --- Remboursements CONSOMMÉS (émis par ms-retour-avoir, à venir) ---
    public static final String REFUND_EXCHANGE = "okit.retour.events";
    public static final String REFUND_REQUESTED_ROUTING_KEY = "refund.requested.v1";
    public static final String REFUND_QUEUE = "paiement-service.refund-requested.v1";
    public static final String REFUND_DEAD_LETTER_EXCHANGE = "okit.retour.events.dlx";
    public static final String REFUND_DEAD_LETTER_QUEUE = "paiement-service.refund-requested.v1.dlq";
    public static final String REFUND_DEAD_LETTER_ROUTING_KEY = "paiement-service.refund-requested.v1.failed";

    private PaiementMessagingTopology() {
    }
}
