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

    /**
     * Annulable tant qu'elle n'est pas expédiée : avant paiement (EN_ATTENTE_PAIEMENT, abandon
     * sans remboursement) comme après confirmation. Le remboursement éventuel est décidé en aval
     * selon la présence d'une transaction (cf. annulerCommande / RabbitPaiementClient).
     */
    public boolean estAnnulable() {
        return this == EN_ATTENTE_PAIEMENT || this == CONFIRMEE || this == EN_PREPARATION;
    }
}
