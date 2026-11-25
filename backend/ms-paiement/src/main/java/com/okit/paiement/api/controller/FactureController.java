package com.okit.paiement.api.controller;

import com.okit.paiement.api.dto.FactureDto;
import com.okit.paiement.domain.service.PaiementService;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Consultation des factures (reçus de paiement). */
@RestController
@RequestMapping("/api/v1/invoices")
@RequiredArgsConstructor
public class FactureController {

    private final PaiementService service;

    @Value("${okit.paiement.security.seller-role:SELLER}")
    private String sellerRole;

    /** Facture d'une commande : l'acheteur ne voit que la sienne, le vendeur toutes. */
    @GetMapping("/{idCommande}")
    public FactureDto facture(Authentication authentication, @PathVariable Long idCommande) {
        boolean estVendeur = authentication.getAuthorities().stream()
                .anyMatch(a -> a.getAuthority().equals("ROLE_" + sellerRole));
        return service.factureDeCommande(idCommande, authentication.getName(), estVendeur);
    }
}
