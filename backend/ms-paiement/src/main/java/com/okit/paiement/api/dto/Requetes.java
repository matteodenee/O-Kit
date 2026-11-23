package com.okit.paiement.api.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;

import java.math.BigDecimal;

/** Corps JSON reçus par l'API. Les annotations déclenchent un 400 automatique si invalide. */
public final class Requetes {

    private Requetes() {
    }

    /** POST /api/v1/payments/process : appelé par ms-commande avec le token de l'acheteur. */
    public record DemandePaiement(
            @NotNull Long idCommande,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) BigDecimal montantTtc
    ) {
    }

    /** POST /api/v1/payments/refund : remboursement d'une transaction encaissée. */
    public record DemandeRemboursement(
            @NotBlank String idTransaction,
            @NotNull @DecimalMin(value = "0.00", inclusive = false) BigDecimal montantTtc
    ) {
    }
}
