package com.okit.paiement.messaging;

import com.okit.paiement.messaging.event.PaiementEchoueEvent;
import com.okit.paiement.messaging.event.PaiementReussiEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/**
 * Publication réelle sur RabbitMQ. Best-effort : un broker indisponible ne doit
 * jamais faire échouer un paiement déjà encaissé — l'erreur est journalisée,
 * la réponse HTTP à ms-commande reste un succès.
 */
@Component
@ConditionalOnProperty(name = "paiement.messaging.enabled", havingValue = "true")
public class RabbitPaiementEventPublisher implements PaiementEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(RabbitPaiementEventPublisher.class);

    private final RabbitTemplate rabbit;

    public RabbitPaiementEventPublisher(RabbitTemplate rabbit) {
        this.rabbit = rabbit;
    }

    @Override
    public void publierReussi(Long idCommande, String idUtilisateur, String idTransaction,
                              BigDecimal montantTtc, String devise) {
        PaiementReussiEvent event = PaiementReussiEvent.nouveau(
                idCommande, idUtilisateur, idTransaction, montantTtc, devise);
        publier(PaiementMessagingTopology.PAYMENT_SUCCEEDED_ROUTING_KEY, event, "payment.succeeded.v1", idCommande);
    }

    @Override
    public void publierEchoue(Long idCommande, String idUtilisateur,
                              BigDecimal montantTtc, String devise, String motif) {
        PaiementEchoueEvent event = PaiementEchoueEvent.nouveau(
                idCommande, idUtilisateur, montantTtc, devise, motif);
        publier(PaiementMessagingTopology.PAYMENT_FAILED_ROUTING_KEY, event, "payment.failed.v1", idCommande);
    }

    private void publier(String routingKey, Object event, String nom, Long idCommande) {
        try {
            rabbit.convertAndSend(PaiementMessagingTopology.EXCHANGE, routingKey, event);
            log.debug("Événement {} publié (commande {})", nom, idCommande);
        } catch (RuntimeException e) {
            log.error("Échec de publication de l'événement {} (commande {}) : {}",
                    nom, idCommande, e.getMessage());
        }
    }
}
