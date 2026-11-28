package com.okit.paiement.persistence.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

/**
 * Trace d'un événement Stripe déjà traité (déduplication des webhooks).
 * L'enregistrement se fait dans la MÊME transaction que la mise à jour du paiement :
 * un événement déjà présent est ignoré (Stripe peut livrer plusieurs fois).
 */
@Entity
@Table(name = "evenements_stripe")
@Getter
@NoArgsConstructor
public class EvenementStripe {

    @Id
    @Column(name = "event_id")
    private String eventId;   // "evt_..."

    @Column(nullable = false)
    private String type;      // ex. payment_intent.succeeded

    @CreationTimestamp
    private Instant recuLe;

    public EvenementStripe(String eventId, String type) {
        this.eventId = eventId;
        this.type = type;
    }
}
