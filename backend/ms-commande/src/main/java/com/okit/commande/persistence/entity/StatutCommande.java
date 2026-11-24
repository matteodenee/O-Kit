package com.okit.commande.persistence.entity;

import java.util.Set;

/**
 * Cycle de vie : PANIER -> EN_ATTENTE_PAIEMENT -> CONFIRMEE -> EN_PREPARATION -> EXPEDIEE -> LIVREE
 * (ou ANNULEE). Le passage EN_ATTENTE_PAIEMENT -> CONFIRMEE | ANNULEE est piloté par les
 * événements de ms-paiement (webhook Stripe), jamais en synchrone.
 */
public enum StatutCommande {
    PANIER, EN_ATTENTE_PAIEMENT, CONFIRMEE, EN_PREPARATION, EXPEDIEE, LIVREE, ANNULEE;

    public boolean peutPasserA(StatutCommande cible) {
        return switch (this) {
            case PANIER -> cible == EN_ATTENTE_PAIEMENT;
            case EN_ATTENTE_PAIEMENT -> Set.of(CONFIRMEE, ANNULEE).contains(cible);
            case CONFIRMEE -> Set.of(EN_PREPARATION, ANNULEE).contains(cible);
            case EN_PREPARATION -> Set.of(EXPEDIEE, ANNULEE).contains(cible);
            case EXPEDIEE -> cible == LIVREE;
            case LIVREE, ANNULEE -> false;
        };
    }

    /** Une commande peut être annulée (en entier ou ligne par ligne) tant qu'elle n'est pas expédiée. */
    public boolean estAnnulable() {
        return this == CONFIRMEE || this == EN_PREPARATION;
    }
}
