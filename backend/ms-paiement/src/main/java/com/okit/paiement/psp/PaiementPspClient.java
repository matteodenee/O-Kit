package com.okit.paiement.psp;

/**
 * Abstraction du prestataire de paiement pour les appels RÉSEAU (création d'intention,
 * remboursement). La vérification de signature des webhooks n'est pas ici : elle est
 * toujours réelle (crypto, sans réseau), voir {@link StripeWebhookVerifier}.
 *
 * Deux implémentations : {@link StripePspClient} (réelle) et {@link FakePspClient} (CI/tests).
 */
public interface PaiementPspClient {

    /** Crée un PaymentIntent (non confirmé) ; l'app le confirmera via la PaymentSheet. */
    IntentionPsp creerIntention(DebitPsp demande);

    /** Récupère le client_secret d'une intention existante (idempotence de /intents). */
    String recupererClientSecret(String paymentIntentId);

    /** Rembourse (total ou partiel) un paiement encaissé. */
    void rembourser(String paymentIntentId, long montantCentimes);
}
