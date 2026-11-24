package com.okit.paiement.messaging.event;

import java.time.Instant;
import java.util.UUID;

/**
 * Événement publié après le webhook payment_intent.succeeded. {@code idEvenement}
 * est la clé d'idempotence côté consommateurs ; commande-service passe la commande à PAYÉE.
 */
public record PaiementReussiEvent(
        UUID idEvenement,
        int version,
        Long idCommande,
        String idUtilisateur,
        String paymentIntentId,
        long montantCentimes,
        String devise,
        Instant dateHeure
) {
    public static final int VERSION = 1;

    public static PaiementReussiEvent nouveau(Long idCommande, String idUtilisateur,
                                              String paymentIntentId, long montantCentimes, String devise) {
        return new PaiementReussiEvent(UUID.randomUUID(), VERSION,
                idCommande, idUtilisateur, paymentIntentId, montantCentimes, devise, Instant.now());
    }
}
