package com.okit.recommandation.domain;

import com.okit.recommandation.api.dto.RecommandationItem;
import com.okit.recommandation.api.dto.RecommandationResponse;
import com.okit.recommandation.persistence.RecommandationRepository;
import com.okit.recommandation.persistence.RecommandationRow;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Fusionne les similarités et le repli populaire du segment générique.
 *
 * Le service ne connaît ni le catalogue ni les utilisateurs : il ne manipule
 * que des identifiants produits, des scores et des rangs.
 */
@Service
public class RecommandationService {

    public static final String STRATEGY_GENERIC_ITEM = "generic_item";
    public static final String STRATEGY_SEGMENT_FALLBACK = "segment_fallback";

    private final RecommandationRepository repository;

    public RecommandationService(RecommandationRepository repository) {
        this.repository = repository;
    }

    @Transactional(readOnly = true)
    public RecommandationResponse recommend(String productId, int limit) {
        List<RecommandationRow> similarities = repository.findSimilarProducts(productId, limit);

        Map<String, RecommandationRow> merged = new LinkedHashMap<>();
        for (RecommandationRow row : similarities) {
            if (!productId.equals(row.productId())) {
                merged.putIfAbsent(row.productId(), row);
            }
        }

        boolean usedFallback = false;
        if (merged.size() < limit) {
            // On demande jusqu'à `limit` lignes pour absorber les doublons
            // éventuels avec les similarités déjà retenues.
            List<RecommandationRow> popular = repository.findTopProducts(productId, limit);
            for (RecommandationRow row : popular) {
                if (merged.size() >= limit) {
                    break;
                }
                if (!productId.equals(row.productId())) {
                    merged.putIfAbsent(row.productId(), row);
                }
            }
        }

        List<RecommandationItem> items = new ArrayList<>(merged.size());
        int rank = 1;
        for (RecommandationRow row : merged.values()) {
            items.add(new RecommandationItem(row.productId(), row.score(), rank++));
        }

        // Un produit inconnu n'a aucune similarité : le repli est alors la
        // seule source. Un produit connu conserve la stratégie générique même
        // si le repli complète la liste.
        String strategy = similarities.isEmpty()
                ? STRATEGY_SEGMENT_FALLBACK
                : STRATEGY_GENERIC_ITEM;

        return new RecommandationResponse(productId, strategy, List.copyOf(items));
    }
}
