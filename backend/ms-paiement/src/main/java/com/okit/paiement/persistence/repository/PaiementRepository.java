package com.okit.paiement.persistence.repository;

import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

/** Spring Data génère le SQL à partir du nom des méthodes. */
public interface PaiementRepository extends JpaRepository<Paiement, Long> {

    /** Retrouve un paiement par son PaymentIntent Stripe : point d'entrée du webhook et du remboursement. */
    Optional<Paiement> findByStripePaymentIntentId(String stripePaymentIntentId);

    /** Idempotence /intents : existe-t-il déjà une intention active (non échouée) pour cette commande ? */
    Optional<Paiement> findByIdCommandeAndStatutIn(Long idCommande, Collection<StatutPaiement> statuts);

    /** Historique des paiements d'un acheteur, les plus récents d'abord. */
    List<Paiement> findByIdUtilisateurOrderByDateCreationDesc(String idUtilisateur);

    /** Vue vendeur / back-office (filtrée par statuts). */
    Page<Paiement> findByStatutIn(Collection<StatutPaiement> statuts, Pageable pageable);
}
