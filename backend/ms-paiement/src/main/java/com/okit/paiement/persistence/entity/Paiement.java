package com.okit.paiement.persistence.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;

/**
 * Un paiement pour une commande. ms-paiement ne connaît ni les produits ni le
 * détail de la commande : id_commande et id_utilisateur sont des identifiants
 * opaques. Le montant est en ENTIERS DE CENTIMES (comme Stripe).
 *
 * Le statut n'est mis à jour QUE par le webhook Stripe (source de vérité).
 */
@Entity
@Table(name = "paiements")
@Getter
@Setter
@NoArgsConstructor
public class Paiement {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id_paiement")
    private Long id;

    @Column(nullable = false)
    private Long idCommande;

    /** "sub" du JWT Keycloak de l'acheteur. */
    @Column(nullable = false)
    private String idUtilisateur;

    /** Identifiant du PaymentIntent Stripe ("pi_..."), unique. */
    private String stripePaymentIntentId;

    @Column(nullable = false)
    private long montantCentimes;

    @Column(nullable = false)
    private String devise;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatutPaiement statut;

    /** Raison d'échec renvoyée par Stripe (carte refusée, fonds insuffisants...). */
    private String motifEchec;

    @Column(nullable = false)
    private long montantRembourseCentimes;

    @CreationTimestamp
    private Instant dateCreation;

    @UpdateTimestamp
    private Instant dateModification;

    @Version
    private Long version;

    /** Crée une intention de paiement (statut CREE), avant l'appel à Stripe. */
    public static Paiement creer(Long idCommande, String idUtilisateur, long montantCentimes, String devise) {
        Paiement p = new Paiement();
        p.idCommande = idCommande;
        p.idUtilisateur = idUtilisateur;
        p.montantCentimes = montantCentimes;
        p.devise = devise;
        p.statut = StatutPaiement.CREE;
        return p;
    }

    public void associerIntent(String stripePaymentIntentId) {
        this.stripePaymentIntentId = stripePaymentIntentId;
    }

    /** Appelé par le webhook sur payment_intent.succeeded. */
    public void marquerReussi() {
        this.motifEchec = null;
        this.statut = StatutPaiement.REUSSI;
    }

    /** Appelé par le webhook sur payment_intent.payment_failed. */
    public void marquerEchoue(String motif) {
        this.motifEchec = motif;
        this.statut = StatutPaiement.ECHOUE;
    }

    public boolean estReussi() {
        return statut == StatutPaiement.REUSSI;
    }

    /** Enregistre un remboursement (partiel ou total) déjà exécuté chez Stripe. */
    public void enregistrerRemboursement(long montantCentimes) {
        if (statut == null || !statut.estRemboursable()) {
            throw new IllegalStateException("Paiement non remboursable (statut " + statut + ")");
        }
        if (montantCentimes <= 0) {
            throw new IllegalArgumentException("Montant de remboursement invalide : " + montantCentimes);
        }
        long cumul = montantRembourseCentimes + montantCentimes;
        if (cumul > this.montantCentimes) {
            throw new IllegalArgumentException("Remboursement cumulé supérieur au montant payé");
        }
        this.montantRembourseCentimes = cumul;
        if (cumul == this.montantCentimes) {
            this.statut = StatutPaiement.REMBOURSE;
        }
    }
}
