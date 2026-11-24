package com.okit.paiement.psp;

/** Signature de webhook Stripe absente ou invalide -> HTTP 400. */
public class SignatureWebhookInvalideException extends RuntimeException {
    public SignatureWebhookInvalideException(String message) {
        super(message);
    }
}
