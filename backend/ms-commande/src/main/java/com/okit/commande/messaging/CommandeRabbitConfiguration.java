package com.okit.commande.messaging;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * File de commande abonnée aux événements de paiement (succès + échec), avec file d'erreur.
 * Activée via commande.messaging.enabled=true (OFF par défaut : tests sans broker).
 */
@Configuration
@ConditionalOnProperty(name = "commande.messaging.enabled", havingValue = "true")
public class CommandeRabbitConfiguration {

    @Bean
    TopicExchange paiementEventsExchange() {
        return new TopicExchange(CommandeMessagingTopology.PAIEMENT_EXCHANGE, true, false);
    }

    /** Exchange des retours/avoirs : on y PUBLIE les demandes de remboursement (annulations). */
    @Bean
    TopicExchange retourEventsExchange() {
        return new TopicExchange(CommandeMessagingTopology.REFUND_EXCHANGE, true, false);
    }

    @Bean
    DirectExchange paiementEventsDeadLetterExchange() {
        return new DirectExchange(CommandeMessagingTopology.DEAD_LETTER_EXCHANGE, true, false);
    }

    @Bean
    Queue paiementQueue() {
        return QueueBuilder.durable(CommandeMessagingTopology.QUEUE)
                .deadLetterExchange(CommandeMessagingTopology.DEAD_LETTER_EXCHANGE)
                .deadLetterRoutingKey(CommandeMessagingTopology.DEAD_LETTER_ROUTING_KEY)
                .build();
    }

    @Bean
    Queue paiementDeadLetterQueue() {
        return QueueBuilder.durable(CommandeMessagingTopology.DEAD_LETTER_QUEUE).build();
    }

    @Bean
    Binding bindingPaiementReussi(@Qualifier("paiementQueue") Queue paiementQueue, TopicExchange paiementEventsExchange) {
        return BindingBuilder.bind(paiementQueue).to(paiementEventsExchange)
                .with(CommandeMessagingTopology.PAYMENT_SUCCEEDED_ROUTING_KEY);
    }

    @Bean
    Binding bindingPaiementEchoue(@Qualifier("paiementQueue") Queue paiementQueue, TopicExchange paiementEventsExchange) {
        return BindingBuilder.bind(paiementQueue).to(paiementEventsExchange)
                .with(CommandeMessagingTopology.PAYMENT_FAILED_ROUTING_KEY);
    }

    @Bean
    Binding bindingPaiementDlq(@Qualifier("paiementDeadLetterQueue") Queue paiementDeadLetterQueue,
                               DirectExchange paiementEventsDeadLetterExchange) {
        return BindingBuilder.bind(paiementDeadLetterQueue).to(paiementEventsDeadLetterExchange)
                .with(CommandeMessagingTopology.DEAD_LETTER_ROUTING_KEY);
    }
}
