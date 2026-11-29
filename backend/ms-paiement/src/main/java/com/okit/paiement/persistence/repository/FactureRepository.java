package com.okit.paiement.persistence.repository;

import com.okit.paiement.persistence.entity.Facture;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.Optional;

/** Spring Data génère le SQL à partir du nom des méthodes. */
public interface FactureRepository extends JpaRepository<Facture, Long> {

    /** Consultation de la facture d'une commande (endpoint GET /api/v1/invoices/{idCommande}). */
    Optional<Facture> findByIdCommande(Long idCommande);

    Optional<Facture> findByNumero(String numero);

    /** Réserve le prochain numéro de séquence (atomique, sans collision entre instances). */
    @Query(value = "SELECT nextval('seq_numero_facture')", nativeQuery = true)
    long prochainNumeroSequence();
}
