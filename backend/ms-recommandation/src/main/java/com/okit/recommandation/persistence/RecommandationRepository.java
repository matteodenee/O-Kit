package com.okit.recommandation.persistence;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;

/**
 * Accès en lecture seule aux tables produites par le pipeline Spark.
 *
 * Le segment -1 est imposé ici, jamais par l'appelant.
 */
@Repository
public class RecommandationRepository {

    private final JdbcTemplate jdbcTemplate;

    public RecommandationRepository(JdbcTemplate jdbcTemplate) {
        this.jdbcTemplate = jdbcTemplate;
    }

    /**
     * Similarités produit -> produit du segment générique.
     */
    public List<RecommandationRow> findSimilarProducts(String productId, int limit) {
        return jdbcTemplate.query("""
                        SELECT recommended_product_id, score, "rank"
                        FROM reco_item_similarities
                        WHERE source_product_id = ?
                          AND segment = -1
                        ORDER BY "rank", recommended_product_id
                        LIMIT ?
                        """,
                (resultSet, rowNumber) -> new RecommandationRow(
                        resultSet.getString("recommended_product_id"),
                        resultSet.getDouble("score"),
                        resultSet.getInt("rank")
                ),
                productId,
                limit
        );
    }

    /**
     * Repli : produits populaires du segment générique, en excluant toujours
     * le produit demandé.
     */
    public List<RecommandationRow> findTopProducts(String excludedProductId, int limit) {
        return jdbcTemplate.query("""
                        SELECT product_id, score, "rank"
                        FROM reco_segment_top_products
                        WHERE segment = -1
                          AND product_id <> ?
                        ORDER BY "rank", product_id
                        LIMIT ?
                        """,
                (resultSet, rowNumber) -> new RecommandationRow(
                        resultSet.getString("product_id"),
                        resultSet.getDouble("score"),
                        resultSet.getInt("rank")
                ),
                excludedProductId,
                limit
        );
    }
}
