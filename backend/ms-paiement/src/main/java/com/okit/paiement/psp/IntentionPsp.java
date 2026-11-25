package com.okit.paiement.psp;

/**
 * Résultat de la création d'une intention de paiement chez le PSP.
 * Le {@code clientSecret} est renvoyé à l'app (il confirme CE seul paiement via la PaymentSheet).
 */
public record IntentionPsp(String paymentIntentId, String clientSecret) {
}
