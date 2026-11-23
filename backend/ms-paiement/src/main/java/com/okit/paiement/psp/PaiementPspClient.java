package com.okit.paiement.psp;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Abstraction du prestataire de paiement. Le domaine ne dépend que de cette
 * interface : l'implémentation réelle ({@link StripePspClient}) et celle de test
 * ({@link FakePspClient}) sont interchangeables (propriété okit.paiement.psp.mode).
 */
public interface PaiementPspClient {

    /** Débite l'acheteur. Ne lève pas d'exception sur un refus : le refus est un résultat. */
    ResultatPsp debiter(DebitPsp demande);

    /** Rembourse (total ou partiel) une transaction déjà encaissée. */
    void rembourser(String referenceTransaction, BigDecimal montant);

    /**
     * Convertit un montant (ex. 49.90 EUR) dans la plus petite unité monétaire
     * attendue par les PSP (centimes -> 4990). Vaut pour les devises à 2 décimales
     * comme l'EUR, seule devise utilisée par O'kit.
     */
    static long enPlusPetiteUnite(BigDecimal montant) {
        return montant.setScale(2, RoundingMode.HALF_UP).movePointRight(2).longValueExact();
    }
}
