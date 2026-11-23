package com.okit.paiement.messaging.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Événement PAYMENT_SUCCESS publié après l'encaissement d'une commande.
 * {@code idEvenement} est la clé d'idempotence côté consommateurs.
 */
public record PaiementReussiEvent(
        UUID idEvenement,
        int version,
        Long idCommande,
        String idUtilisateur,
        String idTransaction,
        BigDecimal montantTtc,
        String devise,
        Instant dateHeure
) {
    public static final int VERSION = 1;

    public static PaiementReussiEvent nouveau(Long idCommande, String idUtilisateur,
                                              String idTransaction, BigDecimal montantTtc, String devise) {
        return new PaiementReussiEvent(UUID.randomUUID(), VERSION,
                idCommande, idUtilisateur, idTransaction, montantTtc, devise, Instant.now());
    }
}
