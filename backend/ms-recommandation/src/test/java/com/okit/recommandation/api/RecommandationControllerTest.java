package com.okit.recommandation.api;

import com.okit.recommandation.api.dto.RecommandationItem;
import com.okit.recommandation.api.dto.RecommandationResponse;
import com.okit.recommandation.domain.RecommandationService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@WebMvcTest(RecommandationController.class)
class RecommandationControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @MockitoBean
    private RecommandationService recommandationService;

    @Test
    void exposesTheExactJsonContractWithoutCatalogueDataNorUserIdentifier() throws Exception {
        when(recommandationService.recommend("1", 5))
                .thenReturn(new RecommandationResponse(
                        "1",
                        RecommandationService.STRATEGY_GENERIC_ITEM,
                        List.of(new RecommandationItem("3", 0.83, 1))
                ));

        mockMvc.perform(get("/api/v1/recommendations").param("productId", "1"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.productId").value("1"))
                .andExpect(jsonPath("$.strategy").value("generic_item"))
                .andExpect(jsonPath("$.recommendations[0].productId").value("3"))
                .andExpect(jsonPath("$.recommendations[0].score").value(0.83))
                .andExpect(jsonPath("$.recommendations[0].rank").value(1))
                .andExpect(jsonPath("$.recommendations[0].title").doesNotExist())
                .andExpect(jsonPath("$.recommendations[0].price").doesNotExist())
                .andExpect(jsonPath("$.recommendations[0].image").doesNotExist())
                .andExpect(jsonPath("$.recommendations[0].userId").doesNotExist())
                .andExpect(jsonPath("$.userId").doesNotExist());

        verify(recommandationService).recommend("1", 5);
    }

    @Test
    void appliesTheDefaultLimitOfFive() throws Exception {
        when(recommandationService.recommend(anyString(), anyInt()))
                .thenReturn(new RecommandationResponse(
                        "1",
                        RecommandationService.STRATEGY_GENERIC_ITEM,
                        List.of()
                ));

        mockMvc.perform(get("/api/v1/recommendations").param("productId", "1"))
                .andExpect(status().isOk());

        verify(recommandationService).recommend("1", 5);
    }

    @Test
    void acceptsTheMaximumLimitOfTwenty() throws Exception {
        when(recommandationService.recommend("1", 20))
                .thenReturn(new RecommandationResponse(
                        "1",
                        RecommandationService.STRATEGY_GENERIC_ITEM,
                        List.of()
                ));

        mockMvc.perform(get("/api/v1/recommendations")
                        .param("productId", "1")
                        .param("limit", "20"))
                .andExpect(status().isOk());

        verify(recommandationService).recommend("1", 20);
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 21})
    void rejectsLimitsOutsideOneToTwenty(int limit) throws Exception {
        mockMvc.perform(get("/api/v1/recommendations")
                        .param("productId", "1")
                        .param("limit", String.valueOf(limit)))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(recommandationService);
    }

    @Test
    void rejectsAMissingProductId() throws Exception {
        mockMvc.perform(get("/api/v1/recommendations"))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(recommandationService);
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    void rejectsABlankProductId(String productId) throws Exception {
        mockMvc.perform(get("/api/v1/recommendations").param("productId", productId))
                .andExpect(status().isBadRequest());

        verifyNoInteractions(recommandationService);
    }

    @Test
    void returnsTwoHundredWithAnEmptyListWhenNothingIsRecommended() throws Exception {
        when(recommandationService.recommend("99999", 5))
                .thenReturn(new RecommandationResponse(
                        "99999",
                        RecommandationService.STRATEGY_SEGMENT_FALLBACK,
                        List.of()
                ));

        mockMvc.perform(get("/api/v1/recommendations").param("productId", "99999"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.productId").value("99999"))
                .andExpect(jsonPath("$.strategy").value("segment_fallback"))
                .andExpect(jsonPath("$.recommendations").isArray())
                .andExpect(jsonPath("$.recommendations").isEmpty());
    }
}
