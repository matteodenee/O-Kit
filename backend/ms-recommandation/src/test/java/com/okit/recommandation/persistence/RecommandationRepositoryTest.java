package com.okit.recommandation.persistence;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.jdbc.JdbcTest;
import org.springframework.boot.test.autoconfigure.jdbc.AutoConfigureTestDatabase;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.TestPropertySource;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

@JdbcTest
@AutoConfigureTestDatabase(replace = AutoConfigureTestDatabase.Replace.NONE)
@Import(RecommandationRepository.class)
@TestPropertySource(properties = {
        "spring.datasource.url=jdbc:h2:mem:reco-repository;MODE=PostgreSQL;"
                + "DATABASE_TO_LOWER=TRUE;DB_CLOSE_DELAY=-1",
        "spring.datasource.driver-class-name=org.h2.Driver",
        "spring.datasource.username=sa",
        "spring.datasource.password=",
        "spring.datasource.hikari.read-only=false"
})
class RecommandationRepositoryTest {

    @Autowired
    private RecommandationRepository repository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUpSchema() {
        jdbcTemplate.execute("DROP ALL OBJECTS");

        // "rank" est un mot réservé : il reste entre guillemets comme dans le
        // schéma PostgreSQL et dans les requêtes du repository.
        jdbcTemplate.execute("""
                CREATE TABLE reco_item_similarities (
                    source_product_id      VARCHAR(64)      NOT NULL,
                    recommended_product_id VARCHAR(64)      NOT NULL,
                    segment                INTEGER          NOT NULL,
                    score                  DOUBLE PRECISION NOT NULL,
                    "rank"                 INTEGER          NOT NULL
                )
                """);
        jdbcTemplate.execute("""
                CREATE TABLE reco_segment_top_products (
                    segment    INTEGER          NOT NULL,
                    product_id VARCHAR(64)      NOT NULL,
                    score      DOUBLE PRECISION NOT NULL,
                    "rank"     INTEGER          NOT NULL
                )
                """);

        insertSimilarity("1", "2", -1, 0.80, 2);
        insertSimilarity("1", "3", -1, 0.90, 1);
        insertSimilarity("1", "4", -1, 0.70, 3);
        insertSimilarity("1", "5", 0, 0.95, 1);
        insertSimilarity("2", "6", -1, 0.60, 1);

        insertTopProduct(-1, "2", 10.0, 2);
        insertTopProduct(-1, "3", 20.0, 1);
        insertTopProduct(-1, "1", 30.0, 3);
        insertTopProduct(-1, "4", 40.0, 4);
        insertTopProduct(0, "5", 50.0, 1);
    }

    @Test
    void returnsSimilaritiesOrderedByRankForTheGenericSegment() {
        List<RecommandationRow> rows = repository.findSimilarProducts("1", 10);

        assertThat(rows).extracting(RecommandationRow::productId)
                .containsExactly("3", "2", "4");
        assertThat(rows).extracting(RecommandationRow::rank)
                .containsExactly(1, 2, 3);
        assertThat(rows).extracting(RecommandationRow::score)
                .containsExactly(0.90, 0.80, 0.70);
    }

    @Test
    void appliesTheLimitToSimilarities() {
        List<RecommandationRow> rows = repository.findSimilarProducts("1", 2);

        assertThat(rows).extracting(RecommandationRow::productId)
                .containsExactly("3", "2");
    }

    @Test
    void returnsNoSimilarityForAnUnknownProduct() {
        assertThat(repository.findSimilarProducts("99999", 10)).isEmpty();
    }

    @Test
    void ignoresSegmentsOtherThanTheGenericOne() {
        List<RecommandationRow> rows = repository.findSimilarProducts("1", 10);

        assertThat(rows).extracting(RecommandationRow::productId)
                .doesNotContain("5");
    }

    @Test
    void returnsTopProductsOrderedByRankWithoutTheExcludedProduct() {
        List<RecommandationRow> rows = repository.findTopProducts("1", 10);

        assertThat(rows).extracting(RecommandationRow::productId)
                .containsExactly("3", "2", "4");
        // Les rangs bruts sont conservés : le produit 1 (rang 3) est exclu,
        // la renumérotation 1..N est faite par le service.
        assertThat(rows).extracting(RecommandationRow::rank)
                .containsExactly(1, 2, 4);
        assertThat(rows).extracting(RecommandationRow::productId)
                .doesNotContain("1", "5");
    }

    @Test
    void appliesTheLimitToTopProducts() {
        List<RecommandationRow> rows = repository.findTopProducts("1", 2);

        assertThat(rows).extracting(RecommandationRow::productId)
                .containsExactly("3", "2");
    }

    @Test
    void keepsTheExcludedProductOutOnlyWhenItIsPresent() {
        List<RecommandationRow> rows = repository.findTopProducts("99999", 10);

        assertThat(rows).extracting(RecommandationRow::productId)
                .containsExactly("3", "2", "1", "4");
        assertThat(rows).extracting(RecommandationRow::productId)
                .doesNotContain("5");
    }

    private void insertSimilarity(
            String sourceProductId,
            String recommendedProductId,
            int segment,
            double score,
            int rank
    ) {
        jdbcTemplate.update("""
                        INSERT INTO reco_item_similarities
                            (source_product_id, recommended_product_id, segment, score, "rank")
                        VALUES (?, ?, ?, ?, ?)
                        """,
                sourceProductId, recommendedProductId, segment, score, rank);
    }

    private void insertTopProduct(int segment, String productId, double score, int rank) {
        jdbcTemplate.update("""
                        INSERT INTO reco_segment_top_products (segment, product_id, score, "rank")
                        VALUES (?, ?, ?, ?)
                        """,
                segment, productId, score, rank);
    }
}
