package com.okit.paiement.messaging.event;

import java.time.Instant;
import java.util.UUID;

/** Événement publié après le webhook payment_intent.payment_failed. */
public record PaiementEchoueEvent(
        UUID idEvenement,
        int version,
        Long idCommande,
        String idUtilisateur,
        long montantCentimes,
        String devise,
        String motif,
        Instant dateHeure
) {
    public static final int VERSION = 1;

    public static PaiementEchoueEvent nouveau(Long idCommande, String idUtilisateur,
                                              long montantCentimes, String devise, String motif) {
        return new PaiementEchoueEvent(UUID.randomUUID(), VERSION,
                idCommande, idUtilisateur, montantCentimes, devise, motif, Instant.now());
    }
}
