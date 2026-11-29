package com.okit.paiement.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.okit.paiement.messaging.event.PaiementEchoueEvent;
import com.okit.paiement.messaging.event.PaiementReussiEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Publication réelle sur RabbitMQ. Best-effort : un broker indisponible ne doit
 * jamais faire échouer un paiement déjà encaissé — l'erreur est journalisée.
 * Messages envoyés en JSON String (même convention que ms-catalogue sur main).
 */
@Component
@ConditionalOnProperty(name = "paiement.messaging.enabled", havingValue = "true")
public class RabbitPaiementEventPublisher implements PaiementEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(RabbitPaiementEventPublisher.class);

    private final RabbitTemplate rabbit;
    private final ObjectMapper objectMapper;

    public RabbitPaiementEventPublisher(RabbitTemplate rabbit, ObjectMapper objectMapper) {
        this.rabbit = rabbit;
        this.objectMapper = objectMapper;
    }

    @Override
    public void publierReussi(Long idCommande, String idUtilisateur, String paymentIntentId,
                              long montantCentimes, String devise) {
        PaiementReussiEvent event = PaiementReussiEvent.nouveau(
                idCommande, idUtilisateur, paymentIntentId, montantCentimes, devise);
        publier(PaiementMessagingTopology.PAYMENT_SUCCEEDED_ROUTING_KEY, event, "payment.succeeded.v1", idCommande);
    }

    @Override
    public void publierEchoue(Long idCommande, String idUtilisateur,
                              long montantCentimes, String devise, String motif) {
        PaiementEchoueEvent event = PaiementEchoueEvent.nouveau(
                idCommande, idUtilisateur, montantCentimes, devise, motif);
        publier(PaiementMessagingTopology.PAYMENT_FAILED_ROUTING_KEY, event, "payment.failed.v1", idCommande);
    }

    private void publier(String routingKey, Object event, String nom, Long idCommande) {
        try {
            String payload = objectMapper.writeValueAsString(event);
            rabbit.convertAndSend(PaiementMessagingTopology.EXCHANGE, routingKey, payload);
            log.debug("Événement {} publié (commande {})", nom, idCommande);
        } catch (Exception e) {
            log.error("Échec de publication de l'événement {} (commande {}) : {}",
                    nom, idCommande, e.getMessage());
        }
    }
}
