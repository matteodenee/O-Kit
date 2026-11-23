package com.okit.paiement.api.dto;

import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;

import java.math.BigDecimal;
import java.time.Instant;

/** Réponse JSON décrivant un paiement. */
public record PaiementDto(
        Long idPaiement,
        Long idCommande,
        String idUtilisateur,
        BigDecimal montantTtc,
        String devise,
        StatutPaiement statut,
        String idTransaction,
        BigDecimal montantRembourse,
        Instant dateCreation
) {
    public static PaiementDto de(Paiement p) {
        return new PaiementDto(
                p.getId(),
                p.getIdCommande(),
                p.getIdUtilisateur(),
                p.getMontantTtc(),
                p.getDevise(),
                p.getStatut(),
                p.getIdTransactionPsp(),
                p.getMontantRembourse(),
                p.getDateCreation());
    }
}
