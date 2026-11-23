package com.okit.paiement.psp;

/**
 * Résultat d'un débit auprès du PSP, traduit dans le vocabulaire du domaine
 * (indépendant de Stripe). {@code referenceTransaction} n'est renseigné que
 * lorsque le paiement est accepté ; {@code motifEchec} que lorsqu'il est refusé.
 */
public record ResultatPsp(boolean accepte, String referenceTransaction, String motifEchec) {

    public static ResultatPsp accepte(String referenceTransaction) {
        return new ResultatPsp(true, referenceTransaction, null);
    }

    public static ResultatPsp refuse(String motifEchec) {
        return new ResultatPsp(false, null, motifEchec);
    }
}
