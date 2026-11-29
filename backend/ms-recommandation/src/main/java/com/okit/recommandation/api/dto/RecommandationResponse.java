package com.okit.recommandation.api.dto;

import java.util.List;

/**
 * Réponse du service : identifiants, scores, rangs et stratégie uniquement.
 * Aucun userId n'est exposé.
 */
public record RecommandationResponse(
        String productId,
        String strategy,
        List<RecommandationItem> recommendations
) {
}
