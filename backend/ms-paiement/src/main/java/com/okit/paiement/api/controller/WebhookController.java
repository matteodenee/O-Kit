package com.okit.paiement.api.controller;

import com.okit.paiement.domain.service.PaiementService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Réception des webhooks Stripe. Route PUBLIQUE (Stripe n'a pas de token Keycloak) :
 * c'est la SIGNATURE qui authentifie. Le corps est pris BRUT (String), non désérialisé,
 * pour que la vérification de signature porte sur l'octet exact.
 */
@RestController
@RequestMapping("/api/v1/payments/webhooks")
@RequiredArgsConstructor
public class WebhookController {

    private final PaiementService service;

    @PostMapping("/stripe")
    public ResponseEntity<Void> stripe(@RequestBody String payload,
                                       @RequestHeader("Stripe-Signature") String signature) {
        service.traiterEvenement(payload, signature);
        return ResponseEntity.ok().build();   // 2xx vite ; une signature invalide donne 400 (handler)
    }
}
