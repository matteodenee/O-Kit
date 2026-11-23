package com.okit.paiement.messaging.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/** Événement PAYMENT_FAILED publié quand le PSP refuse le règlement. */
public record PaiementEchoueEvent(
        UUID idEvenement,
        int version,
        Long idCommande,
        String idUtilisateur,
        BigDecimal montantTtc,
        String devise,
        String motif,
        Instant dateHeure
) {
    public static final int VERSION = 1;

    public static PaiementEchoueEvent nouveau(Long idCommande, String idUtilisateur,
                                              BigDecimal montantTtc, String devise, String motif) {
        return new PaiementEchoueEvent(UUID.randomUUID(), VERSION,
                idCommande, idUtilisateur, montantTtc, devise, motif, Instant.now());
    }
}
