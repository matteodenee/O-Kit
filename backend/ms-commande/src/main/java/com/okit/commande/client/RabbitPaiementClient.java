package com.okit.commande.client;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.okit.commande.messaging.CommandeMessagingTopology;
import com.okit.commande.messaging.event.RemboursementDemandeEvent;
import lombok.extern.slf4j.Slf4j;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Component;

/**
 * Implémentation réelle de {@link PaiementClient} une fois ms-paiement disponible.
 *
 * <p>Le paiement est désormais asynchrone (PaymentSheet : PaymentIntent + webhook), donc
 * {@code payer} n'est plus appelé. Le remboursement, lui, est publié en événement
 * {@code refund.requested.v1} sur l'exchange des retours : ms-paiement le consomme
 * (RemboursementListener) et exécute le remboursement Stripe de façon idempotente.
 *
 * <p>Active uniquement quand la messagerie est branchée (prod/compose) ; {@code @Primary}
 * la fait gagner sur {@link MockPaiementClient} (utilisé par défaut dans les tests sans broker).
 */
@Slf4j
@Primary
@Component
@ConditionalOnProperty(name = "commande.messaging.enabled", havingValue = "true")
public class RabbitPaiementClient implements PaiementClient {

    private final RabbitTemplate rabbitTemplate;
    private final ObjectMapper objectMapper;

    public RabbitPaiementClient(RabbitTemplate rabbitTemplate, ObjectMapper objectMapper) {
        this.rabbitTemplate = rabbitTemplate;
        this.objectMapper = objectMapper;
    }

    @Override
    public ResultatPaiement payer(Long idCommande, String idUtilisateur, BigDecimal montantTtc) {
        throw new UnsupportedOperationException(
                "Paiement synchrone supprimé : le règlement passe par PaymentSheet (PaymentIntent + webhook).");
    }

    @Override
    public void rembourser(String idTransaction, BigDecimal montantTtc) {
        if (idTransaction == null || idTransaction.isBlank()) {
            // Commande annulée sans paiement abouti (ex. EN_ATTENTE_PAIEMENT) : rien à rembourser.
            log.warn("Remboursement ignoré : aucune transaction associée (montant {})", montantTtc);
            return;
        }
        RemboursementDemandeEvent event = new RemboursementDemandeEvent(
                UUID.randomUUID(), 1, idTransaction, montantTtc, null, "Annulation commande", Instant.now());
        try {
            String json = objectMapper.writeValueAsString(event);
            rabbitTemplate.convertAndSend(
                    CommandeMessagingTopology.REFUND_EXCHANGE,
                    CommandeMessagingTopology.REFUND_REQUESTED_ROUTING_KEY,
                    json);
            log.info("Demande de remboursement publiée (transaction {}, montant {} EUR)", idTransaction, montantTtc);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("Sérialisation de la demande de remboursement impossible", e);
        }
    }
}
