package com.okit.paiement.psp;

/**
 * Événement Stripe vérifié et décodé (ce dont le domaine a besoin).
 * {@code paymentIntentId} identifie le paiement concerné ; {@code motifEchec}
 * n'est renseigné que pour un échec.
 */
public record EvenementStripeDecode(
        String eventId,
        String type,
        String paymentIntentId,
        String motifEchec
) {
    public static final String PAYMENT_SUCCEEDED = "payment_intent.succeeded";
    public static final String PAYMENT_FAILED = "payment_intent.payment_failed";
}
