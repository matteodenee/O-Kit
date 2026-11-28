package com.okit.paiement.api.dto;

import com.okit.paiement.persistence.entity.Facture;

import java.math.BigDecimal;
import java.time.Instant;

/** Réponse JSON décrivant une facture (reçu de paiement). Montant en euros, lisible. */
public record FactureDto(
        String numero,
        Long idCommande,
        String idUtilisateur,
        BigDecimal montantTtc,
        String devise,
        String paymentIntentId,
        Instant dateEmission
) {
    /** À appeler dans une transaction : lit le paiement associé (LAZY). */
    public static FactureDto de(Facture f) {
        return new FactureDto(
                f.getNumero(),
                f.getIdCommande(),
                f.getIdUtilisateur(),
                f.getMontantTtc(),
                f.getDevise(),
                f.getPaiement().getStripePaymentIntentId(),
                f.getDateEmission());
    }
}
