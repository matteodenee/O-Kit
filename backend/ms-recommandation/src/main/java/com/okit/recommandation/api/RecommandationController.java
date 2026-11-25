package com.okit.recommandation.api;

import com.okit.recommandation.api.dto.RecommandationResponse;
import com.okit.recommandation.domain.RecommandationService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/recommendations")
public class RecommandationController {

    private static final int MIN_LIMIT = 1;
    private static final int MAX_LIMIT = 20;

    private final RecommandationService recommandationService;

    public RecommandationController(RecommandationService recommandationService) {
        this.recommandationService = recommandationService;
    }

    @GetMapping
    public RecommandationResponse recommendations(
            @RequestParam String productId,
            @RequestParam(defaultValue = "5") int limit
    ) {
        String normalizedProductId = productId.trim();
        if (normalizedProductId.isEmpty()) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "productId est obligatoire"
            );
        }
        if (limit < MIN_LIMIT || limit > MAX_LIMIT) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "limit doit être compris entre " + MIN_LIMIT + " et " + MAX_LIMIT
            );
        }
        return recommandationService.recommend(normalizedProductId, limit);
    }
}
