package com.okit.commande.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.okit.commande.domain.service.CommandeService;
import com.okit.commande.messaging.PaiementEvents.PaiementEchoue;
import com.okit.commande.messaging.PaiementEvents.PaiementReussi;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.amqp.support.AmqpHeaders;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.messaging.handler.annotation.Header;
import org.springframework.stereotype.Component;

/**
 * Consomme les événements de ms-paiement (JSON String, comme ms-catalogue) :
 * payment.succeeded.v1 -> commande CONFIRMEE ; payment.failed.v1 -> ANNULEE + stock libéré.
 * Idempotent (le service ignore une commande qui n'est plus EN_ATTENTE_PAIEMENT).
 */
@Component
@ConditionalOnProperty(name = "commande.messaging.enabled", havingValue = "true")
public class PaiementEventListener {

    private static final Logger log = LoggerFactory.getLogger(PaiementEventListener.class);

    private final CommandeService service;
    private final ObjectMapper objectMapper;

    public PaiementEventListener(CommandeService service, ObjectMapper objectMapper) {
        this.service = service;
        this.objectMapper = objectMapper;
    }

    @RabbitListener(queues = CommandeMessagingTopology.QUEUE)
    public void onEvenement(String payload, @Header(AmqpHeaders.RECEIVED_ROUTING_KEY) String routingKey)
            throws Exception {
        if (CommandeMessagingTopology.PAYMENT_SUCCEEDED_ROUTING_KEY.equals(routingKey)) {
            PaiementReussi e = objectMapper.readValue(payload, PaiementReussi.class);
            service.confirmerPaiement(e.idCommande(), e.paymentIntentId());
        } else if (CommandeMessagingTopology.PAYMENT_FAILED_ROUTING_KEY.equals(routingKey)) {
            PaiementEchoue e = objectMapper.readValue(payload, PaiementEchoue.class);
            service.annulerPourPaiementEchoue(e.idCommande());
        } else {
            log.debug("Événement paiement ignoré (routing key {})", routingKey);
        }
    }
}
