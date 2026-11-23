package com.okit.paiement.api.controller;

import com.okit.paiement.api.dto.PaiementDto;
import com.okit.paiement.api.dto.Requetes.DemandePaiement;
import com.okit.paiement.api.dto.Requetes.DemandeRemboursement;
import com.okit.paiement.domain.service.PaiementService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** Règlement et remboursement. */
@RestController
@RequestMapping("/api/v1/payments")
@RequiredArgsConstructor
public class PaiementController {

    private final PaiementService service;

    /**
     * Règle une commande. Appelé par ms-commande en transmettant le token de
     * l'acheteur : l'identité du payeur vient du JWT, jamais du corps de requête.
     * 200 si accepté, 402 (ProblemDetail) si le PSP refuse.
     */
    @PostMapping("/process")
    public PaiementDto process(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DemandePaiement demande) {
        return service.payer(jwt.getSubject(), demande);
    }

    /** Remboursement (action vendeur / back-office). 204 si effectué. */
    @PostMapping("/refund")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void refund(@Valid @RequestBody DemandeRemboursement demande) {
        service.rembourser(demande);
    }
}
