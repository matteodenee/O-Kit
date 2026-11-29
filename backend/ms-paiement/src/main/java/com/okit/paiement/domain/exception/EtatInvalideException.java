package com.okit.paiement.domain.exception;

/** -> HTTP 409 : action incompatible avec l'état courant (ex. rembourser un paiement refusé). */
public class EtatInvalideException extends RuntimeException {
    public EtatInvalideException(String message) {
        super(message);
    }
}
