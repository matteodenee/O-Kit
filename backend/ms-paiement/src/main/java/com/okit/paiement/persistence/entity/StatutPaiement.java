package com.okit.paiement.persistence.entity;

/**
 * Cycle de vie d'un paiement (vocabulaire du cours) :
 * CREE (intention créée, en attente de la carte) -> REUSSI | ECHOUE (décidé par le webhook),
 * puis REUSSI -> REMBOURSE.
 */
public enum StatutPaiement {
    CREE, REUSSI, ECHOUE, REMBOURSE;

    /** On ne rembourse qu'un paiement encaissé. */
    public boolean estRemboursable() {
        return this == REUSSI;
    }

    /** Vrai dès que l'argent a été encaissé (même s'il a été rendu depuis). */
    public boolean estEncaisse() {
        return this == REUSSI || this == REMBOURSE;
    }
}
