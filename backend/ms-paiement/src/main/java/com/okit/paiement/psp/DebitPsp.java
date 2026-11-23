package com.okit.paiement.psp;

import java.math.BigDecimal;

/**
 * Demande de débit envoyée au PSP. L'id de commande sert aussi de clé
 * d'idempotence côté PSP (pas de double encaissement si ms-commande réessaie).
 */
public record DebitPsp(
        Long idCommande,
        String idUtilisateur,
        BigDecimal montantTtc,
        String devise
) {
}
