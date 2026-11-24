package com.okit.paiement.psp;

/**
 * Données nécessaires pour créer une intention de paiement chez le PSP.
 * Le montant est en centimes et a été calculé CÔTÉ SERVEUR (jamais lu dans la requête).
 * idCommande sert de clé d'idempotence côté PSP (pas de double intention si réessai).
 */
public record DebitPsp(
        Long idCommande,
        String idUtilisateur,
        long montantCentimes,
        String devise
) {
}
