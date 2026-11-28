package com.okit.paiement.psp;

/**
 * Le PSP est injoignable ou renvoie une erreur technique (≠ un refus de carte).
 * Distingue la panne (à retenter / 503) du refus métier (402).
 */
public class PspIndisponibleException extends RuntimeException {

    public PspIndisponibleException(String message, Throwable cause) {
        super(message, cause);
    }
}
