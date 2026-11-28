package com.okit.recommandation.domain;

import com.okit.recommandation.api.dto.RecommandationItem;
import com.okit.recommandation.api.dto.RecommandationResponse;
import com.okit.recommandation.persistence.RecommandationRepository;
import com.okit.recommandation.persistence.RecommandationRow;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class RecommandationServiceTest {

    @Mock
    private RecommandationRepository repository;

    @InjectMocks
    private RecommandationService service;

    @Test
    void keepsGenericItemWhenSimilaritiesFillTheLimit() {
        when(repository.findSimilarProducts("1", 3)).thenReturn(List.of(
                row("3", 0.9, 1),
                row("4", 0.8, 2),
                row("5", 0.7, 3)
        ));

        RecommandationResponse response = service.recommend("1", 3);

        assertThat(response.productId()).isEqualTo("1");
        assertThat(response.strategy()).isEqualTo(RecommandationService.STRATEGY_GENERIC_ITEM);
        assertThat(ids(response)).containsExactly("3", "4", "5");
        assertThat(ranks(response)).containsExactly(1, 2, 3);
        verify(repository, never()).findTopProducts(anyString(), anyInt());
    }

    @Test
    void keepsGenericItemWhenTheFallbackCompletesPartialSimilarities() {
        when(repository.findSimilarProducts("1", 4)).thenReturn(List.of(
                row("3", 0.9, 1),
                row("4", 0.8, 2)
        ));
        when(repository.findTopProducts("1", 4)).thenReturn(List.of(
                row("3", 50.0, 1),
                row("1", 40.0, 2),
                row("5", 30.0, 3),
                row("6", 20.0, 4),
                row("7", 10.0, 5)
        ));

        RecommandationResponse response = service.recommend("1", 4);

        assertThat(response.strategy()).isEqualTo(RecommandationService.STRATEGY_GENERIC_ITEM);
        assertThat(ids(response)).containsExactly("3", "4", "5", "6");
        assertThat(ranks(response)).containsExactly(1, 2, 3, 4);
        verify(repository).findTopProducts("1", 4);
    }

    @Test
    void usesSegmentFallbackForAKnownProductWithoutSimilarities() {
        when(repository.findSimilarProducts("7", 5)).thenReturn(List.of());
        when(repository.findTopProducts("7", 5)).thenReturn(List.of(
                row("2", 100.0, 1),
                row("3", 90.0, 2)
        ));

        RecommandationResponse response = service.recommend("7", 5);

        assertThat(response.strategy()).isEqualTo(RecommandationService.STRATEGY_SEGMENT_FALLBACK);
        assertThat(ids(response)).containsExactly("2", "3");
        assertThat(ranks(response)).containsExactly(1, 2);
    }

    @Test
    void usesSegmentFallbackForAnUnknownProduct() {
        when(repository.findSimilarProducts("99999", 5)).thenReturn(List.of());
        when(repository.findTopProducts("99999", 5)).thenReturn(List.of(
                row("2", 100.0, 1)
        ));

        RecommandationResponse response = service.recommend("99999", 5);

        assertThat(response.productId()).isEqualTo("99999");
        assertThat(response.strategy()).isEqualTo(RecommandationService.STRATEGY_SEGMENT_FALLBACK);
        assertThat(ids(response)).containsExactly("2");
        assertThat(ranks(response)).containsExactly(1);
    }

    @Test
    void deduplicatesTheFallbackAgainstSimilaritiesAndKeepsTheSimilarityScore() {
        when(repository.findSimilarProducts("1", 5)).thenReturn(List.of(
                row("2", 0.9, 1)
        ));
        when(repository.findTopProducts("1", 5)).thenReturn(List.of(
                row("2", 99.0, 1),
                row("3", 50.0, 2)
        ));

        RecommandationResponse response = service.recommend("1", 5);

        assertThat(ids(response)).containsExactly("2", "3");
        assertThat(response.recommendations().get(0).score()).isEqualTo(0.9);
        assertThat(ranks(response)).containsExactly(1, 2);
    }

    @Test
    void excludesTheCurrentProductFromBothSources() {
        when(repository.findSimilarProducts("1", 5)).thenReturn(List.of(
                row("1", 0.9, 1),
                row("2", 0.8, 2)
        ));
        when(repository.findTopProducts("1", 5)).thenReturn(List.of(
                row("1", 99.0, 1),
                row("2", 88.0, 2),
                row("3", 77.0, 3)
        ));

        RecommandationResponse response = service.recommend("1", 5);

        assertThat(ids(response)).containsExactly("2", "3");
        assertThat(ids(response)).doesNotContain("1");
        verify(repository).findTopProducts("1", 5);
    }

    @Test
    void renumbersRanksFromOneToN() {
        when(repository.findSimilarProducts("1", 2)).thenReturn(List.of(
                row("3", 0.9, 7),
                row("4", 0.8, 9)
        ));

        RecommandationResponse response = service.recommend("1", 2);

        assertThat(ranks(response)).containsExactly(1, 2);
    }

    @Test
    void stopsAtTheRequestedLimitEvenWhenTheFallbackHasMoreRows() {
        when(repository.findSimilarProducts("1", 2)).thenReturn(List.of(
                row("2", 0.9, 1)
        ));
        when(repository.findTopProducts("1", 2)).thenReturn(List.of(
                row("3", 80.0, 1),
                row("4", 70.0, 2),
                row("5", 60.0, 3)
        ));

        RecommandationResponse response = service.recommend("1", 2);

        assertThat(ids(response)).containsExactly("2", "3");
        assertThat(ranks(response)).containsExactly(1, 2);
    }

    private static RecommandationRow row(String productId, double score, int rank) {
        return new RecommandationRow(productId, score, rank);
    }

    private static List<String> ids(RecommandationResponse response) {
        return response.recommendations().stream()
                .map(RecommandationItem::productId)
                .toList();
    }

    private static List<Integer> ranks(RecommandationResponse response) {
        return response.recommendations().stream()
                .map(RecommandationItem::rank)
                .toList();
    }
}
