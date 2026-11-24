package com.okit.paiement.api.controller;

import com.okit.paiement.api.dto.PaiementDto;
import com.okit.paiement.domain.service.PaiementService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/** Vue vendeur / back-office des paiements. */
@RestController
@RequestMapping("/api/v1/seller/paiements")
@RequiredArgsConstructor
public class SellerPaiementController {

    private final PaiementService service;

    @GetMapping
    public List<PaiementDto> tous() {
        return service.tousPaiements();
    }
}
