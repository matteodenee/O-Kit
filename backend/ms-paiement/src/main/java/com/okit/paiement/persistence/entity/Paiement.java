package com.okit.paiement.persistence.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.UpdateTimestamp;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Un règlement pour une commande. ms-paiement ne connaît ni les produits ni le
 * détail de la commande : id_commande et id_utilisateur sont des identifiants
 * opaques fournis par ms-commande (aucune clé étrangère inter-service).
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

    /** Identifiant de la commande réglée (renvoyé par ms-commande). */
    @Column(nullable = false)
    private Long idCommande;

    /** "sub" du JWT Keycloak de l'acheteur. */
    @Column(nullable = false)
    private String idUtilisateur;

    @Column(nullable = false)
    private BigDecimal montantTtc;

    @Column(nullable = false)
    private String devise;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private StatutPaiement statut;

    /** Référence PSP (PaymentIntent Stripe, "pi_..."). C'est l'idTransaction rendu à ms-commande. */
    private String idTransactionPsp;

    /** Raison du refus renvoyée par le PSP (ex. carte refusée, 402). */
    private String motifEchec;

    @Column(nullable = false)
    private BigDecimal montantRembourse = BigDecimal.ZERO;

    @CreationTimestamp
    private Instant dateCreation;

    @UpdateTimestamp
    private Instant dateModification;

    @Version
    private Long version;

    /** Fabrique un paiement en attente, à persister avant l'appel au PSP. */
    public static Paiement enAttente(Long idCommande, String idUtilisateur, BigDecimal montantTtc, String devise) {
        Paiement p = new Paiement();
        p.idCommande = idCommande;
        p.idUtilisateur = idUtilisateur;
        p.montantTtc = montantTtc;
        p.devise = devise;
        p.statut = StatutPaiement.EN_ATTENTE;
        return p;
    }

    /** Le PSP a encaissé : on mémorise sa référence de transaction. */
    public void marquerAccepte(String idTransactionPsp) {
        this.idTransactionPsp = idTransactionPsp;
        this.motifEchec = null;
        this.statut = StatutPaiement.ACCEPTE;
    }

    /** Le PSP a refusé : on garde le motif pour l'historique et le support. */
    public void marquerRefuse(String motif) {
        this.motifEchec = motif;
        this.statut = StatutPaiement.REFUSE;
    }

    public boolean estAccepte() {
        return statut != null && statut.estEncaisse();
    }

    /** Enregistre un remboursement (partiel ou total) déjà exécuté chez le PSP. */
    public void enregistrerRemboursement(BigDecimal montant) {
        if (statut == null || !statut.estRemboursable()) {
            throw new IllegalStateException("Paiement non remboursable (statut " + statut + ")");
        }
        if (montant == null || montant.signum() <= 0) {
            throw new IllegalArgumentException("Montant de remboursement invalide : " + montant);
        }
        BigDecimal cumul = montantRembourse.add(montant);
        if (cumul.compareTo(montantTtc) > 0) {
            throw new IllegalArgumentException("Remboursement cumulé (" + cumul
                    + ") supérieur au montant payé (" + montantTtc + ")");
        }
        this.montantRembourse = cumul;
        this.statut = cumul.compareTo(montantTtc) == 0
                ? StatutPaiement.REMBOURSE
                : StatutPaiement.REMBOURSE_PARTIEL;
    }
}
