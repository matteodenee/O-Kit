package com.okit.paiement.persistence.entity;

/**
 * Cycle de vie d'un paiement :
 * EN_ATTENTE -> ACCEPTE | REFUSE, puis ACCEPTE -> REMBOURSE_PARTIEL -> REMBOURSE.
 */
public enum StatutPaiement {
    EN_ATTENTE, ACCEPTE, REFUSE, REMBOURSE_PARTIEL, REMBOURSE;

    /** On ne rembourse qu'un paiement encaissé (éventuellement déjà remboursé en partie). */
    public boolean estRemboursable() {
        return this == ACCEPTE || this == REMBOURSE_PARTIEL;
    }

    /** Vrai dès que l'argent a été encaissé, même s'il a été rendu depuis. */
    public boolean estEncaisse() {
        return this == ACCEPTE || this == REMBOURSE_PARTIEL || this == REMBOURSE;
    }
}
