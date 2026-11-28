package com.okit.paiement.messaging.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Événement consommé par ms-paiement pour déclencher un remboursement :
 * émis par ms-retour-avoir (retour accepté) ou par une demande directe.
 * {@code idTransaction} et {@code montantTtc} suffisent à exécuter le remboursement.
 */
public record RemboursementDemandeEvent(
        UUID idEvenement,
        int version,
        String idTransaction,
        BigDecimal montantTtc,
        Long idCommande,
        String motif,
        Instant dateHeure
) {
}
