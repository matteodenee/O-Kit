package com.okit.commande.messaging.event;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * Demande de remboursement émise par ms-commande à l'annulation d'une commande payée.
 * Mêmes champs que l'événement consommé par ms-paiement (RemboursementListener) : la
 * sérialisation JSON est donc directement compatible. {@code idTransaction} et
 * {@code montantTtc} suffisent à exécuter le remboursement ; les autres champs tracent l'origine.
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
