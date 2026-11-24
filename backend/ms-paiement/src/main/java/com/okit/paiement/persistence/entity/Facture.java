package com.okit.paiement.persistence.entity;

import jakarta.persistence.*;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.hibernate.annotations.CreationTimestamp;

import java.math.BigDecimal;
import java.time.Instant;

/**
 * Facture (reçu de paiement) émise à l'encaissement d'une commande.
 * ms-paiement ne dispose que du montant TTC : la ventilation HT/TVA détaillée
 * reste du ressort de ms-commande (qui connaît les lignes).
 */
@Entity
@Table(name = "factures")
@Getter
@Setter
@NoArgsConstructor
public class Facture {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    @Column(name = "id_facture")
    private Long id;

    /** Numéro lisible et unique, ex. "FACLI-2025-000001". */
    @Column(nullable = false, unique = true)
    private String numero;

    @OneToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "id_paiement", nullable = false, unique = true)
    private Paiement paiement;

    @Column(nullable = false)
    private Long idCommande;

    @Column(nullable = false)
    private String idUtilisateur;

    @Column(nullable = false)
    private BigDecimal montantTtc;

    @Column(nullable = false)
    private String devise;

    @CreationTimestamp
    private Instant dateEmission;

    /** Construit la facture à partir du paiement encaissé et d'un numéro déjà réservé. */
    public static Facture pour(Paiement paiement, String numero) {
        Facture f = new Facture();
        f.numero = numero;
        f.paiement = paiement;
        f.idCommande = paiement.getIdCommande();
        f.idUtilisateur = paiement.getIdUtilisateur();
        // centimes -> euros pour une facture lisible
        f.montantTtc = BigDecimal.valueOf(paiement.getMontantCentimes(), 2);
        f.devise = paiement.getDevise();
        return f;
    }
}
