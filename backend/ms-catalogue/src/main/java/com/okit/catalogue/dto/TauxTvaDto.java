package com.okit.catalogue.dto;

import java.math.BigDecimal;

public record TauxTvaDto(
        Long idTauxTva,
        BigDecimal taux
) {
}
