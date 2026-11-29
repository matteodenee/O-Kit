package com.okit.recommandation.persistence;

/**
 * Ligne brute lue en base avant fusion et renumérotation.
 */
public record RecommandationRow(
        String productId,
        double score,
        int rank
) {
}
