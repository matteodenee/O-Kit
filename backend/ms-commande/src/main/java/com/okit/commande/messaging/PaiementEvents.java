package com.okit.commande.messaging;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** Événements de ms-paiement consommés par commande (on ne garde que les champs utiles). */
public final class PaiementEvents {

    private PaiementEvents() {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record PaiementReussi(Long idCommande, String paymentIntentId) {
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    public record PaiementEchoue(Long idCommande) {
    }
}
