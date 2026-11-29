package com.okit.paiement.domain.exception;

/** -> HTTP 402 : le PSP a refusé le règlement (carte refusée, fonds insuffisants...). */
public class PaiementRefuseException extends RuntimeException {
    public PaiementRefuseException(String message) {
        super(message);
    }
}
