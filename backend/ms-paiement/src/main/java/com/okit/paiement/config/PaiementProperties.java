package com.okit.paiement.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Valeurs lues dans application.yml, section "okit.paiement". */
@ConfigurationProperties("okit.paiement")
public record PaiementProperties(
        String devise,          // code ISO 4217, ex. "EUR"
        Psp psp,
        Facture facture,
        Services services
) {
    /**
     * Configuration du prestataire de paiement (PSP) externe : Stripe.
     *
     * @param mode             "stripe" (réel, défaut) ou "fake" (CI/tests sans réseau)
     * @param secretKey        clé secrète (sk_test_...), côté serveur uniquement
     * @param publishableKey   clé publique (pk_test_...), renvoyée à l'app pour initialiser le SDK
     * @param webhookSecret    secret de signature des webhooks (whsec_...), pour vérifier Stripe-Signature
     */
    public record Psp(String mode, String secretKey, String publishableKey, String webhookSecret) {
    }

    /** Paramètres de facturation (séquence du type "FACLI <année> <numéro>"). */
    public record Facture(String prefixe) {
    }

    /** URLs des microservices appelés en REST. */
    public record Services(String commandeUrl) {
    }
}
