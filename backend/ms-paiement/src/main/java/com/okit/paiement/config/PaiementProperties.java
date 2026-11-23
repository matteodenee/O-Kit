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
     * @param mode                 "stripe" (réel, défaut) ou "fake" (CI/tests sans réseau)
     * @param stripeApiKey         clé secrète de test Stripe (sk_test_...)
     * @param stripePaymentMethod  moyen de paiement de test confirmé côté serveur (ex. pm_card_visa)
     */
    public record Psp(String mode, String stripeApiKey, String stripePaymentMethod) {
    }

    /** Paramètres de facturation (séquence du type "FACLI <année> <numéro>"). */
    public record Facture(String prefixe) {
    }

    /** URLs des microservices appelés en REST. */
    public record Services(String commandeUrl) {
    }
}
