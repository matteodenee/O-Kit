package com.okit.commande.messaging;

/**
 * Noms RabbitMQ pour consommer les événements de ms-paiement (exchange okit.paiement.events).
 * Même convention que WishlistMessagingTopology sur main.
 */
public final class CommandeMessagingTopology {

    public static final String PAIEMENT_EXCHANGE = "okit.paiement.events";
    public static final String PAYMENT_SUCCEEDED_ROUTING_KEY = "payment.succeeded.v1";
    public static final String PAYMENT_FAILED_ROUTING_KEY = "payment.failed.v1";

    public static final String QUEUE = "commande-service.paiement.v1";
    public static final String DEAD_LETTER_EXCHANGE = "okit.paiement.events.dlx";
    public static final String DEAD_LETTER_QUEUE = "commande-service.paiement.v1.dlq";
    public static final String DEAD_LETTER_ROUTING_KEY = "commande-service.paiement.v1.failed";

    // Publication des demandes de remboursement (annulation d'une commande payée) :
    // exchange des retours/avoirs, consommé par ms-paiement (RemboursementListener).
    public static final String REFUND_EXCHANGE = "okit.retour.events";
    public static final String REFUND_REQUESTED_ROUTING_KEY = "refund.requested.v1";

    private CommandeMessagingTopology() {
    }
}
