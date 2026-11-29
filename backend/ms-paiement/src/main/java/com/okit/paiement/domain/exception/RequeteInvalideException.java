package com.okit.paiement.domain.exception;

/** -> HTTP 400 : la requête est syntaxiquement correcte mais métier invalide. */
public class RequeteInvalideException extends RuntimeException {
    public RequeteInvalideException(String message) {
        super(message);
    }
}
