package com.okit.paiement.persistence.repository;

import com.okit.paiement.persistence.entity.EvenementStripe;
import org.springframework.data.jpa.repository.JpaRepository;

/** Déduplication des webhooks : existsById(eventId) dit si l'événement a déjà été traité. */
public interface EvenementStripeRepository extends JpaRepository<EvenementStripe, String> {
}
