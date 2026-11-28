package com.okit.paiement.api.controller;

import com.okit.paiement.api.dto.IntentionDto;
import com.okit.paiement.api.dto.PaiementDto;
import com.okit.paiement.api.dto.Requetes.DemandeIntention;
import com.okit.paiement.api.dto.Requetes.DemandeRemboursement;
import com.okit.paiement.domain.service.PaiementService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/** Paiement acheteur (intention, historique) et remboursement vendeur. */
@RestController
@RequestMapping("/api/v1/payments")
@RequiredArgsConstructor
public class PaiementController {

    private final PaiementService service;

    /**
     * Crée l'intention de paiement et renvoie le client_secret (+ clé publique).
     * L'app ne fournit que l'id de commande ; le montant est calculé serveur.
     */
    @PostMapping("/intents")
    public IntentionDto creerIntention(@AuthenticationPrincipal Jwt jwt, @Valid @RequestBody DemandeIntention demande) {
        return service.creerIntention(demande.idCommande(), jwt.getSubject(), jwt.getTokenValue());
    }

    /** Historique des paiements de l'acheteur connecté. */
    @GetMapping("/me")
    public List<PaiementDto> mesPaiements(@AuthenticationPrincipal Jwt jwt) {
        return service.mesPaiements(jwt.getSubject());
    }

    /** Remboursement (action vendeur). 204 si effectué. */
    @PostMapping("/refund")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void refund(@Valid @RequestBody DemandeRemboursement demande) {
        service.rembourser(demande);
    }
}
