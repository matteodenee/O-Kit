package com.okit.paiement.api.dto;

/**
 * Réponse de POST /api/v1/payments/intents. L'app utilise le {@code clientSecret}
 * pour la PaymentSheet et la {@code publishableKey} pour initialiser le SDK Stripe.
 */
public record IntentionDto(String clientSecret, String publishableKey) {
}
