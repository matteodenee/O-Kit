package com.okit.recommandation.api.dto;

/**
 * Recommandation minimale : aucun titre, prix ou image.
 * L'enrichissement catalogue est fait par le client mobile.
 */
public record RecommandationItem(
        String productId,
        double score,
        int rank
) {
}
