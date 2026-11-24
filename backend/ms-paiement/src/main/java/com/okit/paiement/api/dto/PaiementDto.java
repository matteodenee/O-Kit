package com.okit.paiement.api.dto;

import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;

import java.time.Instant;

/** Réponse JSON décrivant un paiement (vue acheteur / vendeur). Montants en centimes. */
public record PaiementDto(
        Long idPaiement,
        Long idCommande,
        String idUtilisateur,
        long montantCentimes,
        String devise,
        StatutPaiement statut,
        String paymentIntentId,
        long montantRembourseCentimes,
        Instant dateCreation
) {
    public static PaiementDto de(Paiement p) {
        return new PaiementDto(
                p.getId(),
                p.getIdCommande(),
                p.getIdUtilisateur(),
                p.getMontantCentimes(),
                p.getDevise(),
                p.getStatut(),
                p.getStripePaymentIntentId(),
                p.getMontantRembourseCentimes(),
                p.getDateCreation());
    }
}
