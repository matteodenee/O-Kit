package com.okit.paiement.messaging;

import org.springframework.amqp.core.Binding;
import org.springframework.amqp.core.BindingBuilder;
import org.springframework.amqp.core.DirectExchange;
import org.springframework.amqp.core.Queue;
import org.springframework.amqp.core.QueueBuilder;
import org.springframework.amqp.core.TopicExchange;
import org.springframework.amqp.support.converter.Jackson2JsonMessageConverter;
import org.springframework.amqp.support.converter.MessageConverter;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/**
 * Topologie RabbitMQ de ms-paiement (même structure que WishlistRabbitConfiguration sur main).
 * Activée seulement si paiement.messaging.enabled=true (OFF par défaut : CI / tests REST sans broker).
 */
@Configuration
@ConditionalOnProperty(name = "paiement.messaging.enabled", havingValue = "true")
public class PaiementRabbitConfiguration {

    /** Exchange possédé par ms-paiement : il y publie payment.succeeded.v1 / payment.failed.v1. */
    @Bean
    TopicExchange paiementEventsExchange() {
        return new TopicExchange(PaiementMessagingTopology.EXCHANGE, true, false);
    }

    /** Exchange des remboursements (possédé par ms-retour-avoir, déclaré ici aussi pour s'y abonner). */
    @Bean
    TopicExchange retourEventsExchange() {
        return new TopicExchange(PaiementMessagingTopology.REFUND_EXCHANGE, true, false);
    }

    @Bean
    DirectExchange retourEventsDeadLetterExchange() {
        return new DirectExchange(PaiementMessagingTopology.REFUND_DEAD_LETTER_EXCHANGE, true, false);
    }

    /** File des remboursements à traiter ; les échecs partent vers la DLQ. */
    @Bean
    Queue refundRequestedQueue() {
        return QueueBuilder.durable(PaiementMessagingTopology.REFUND_QUEUE)
                .deadLetterExchange(PaiementMessagingTopology.REFUND_DEAD_LETTER_EXCHANGE)
                .deadLetterRoutingKey(PaiementMessagingTopology.REFUND_DEAD_LETTER_ROUTING_KEY)
                .build();
    }

    @Bean
    Queue refundRequestedDeadLetterQueue() {
        return QueueBuilder.durable(PaiementMessagingTopology.REFUND_DEAD_LETTER_QUEUE).build();
    }

    @Bean
    Binding refundRequestedBinding(
            @Qualifier("refundRequestedQueue") Queue refundRequestedQueue,
            TopicExchange retourEventsExchange) {
        return BindingBuilder.bind(refundRequestedQueue)
                .to(retourEventsExchange)
                .with(PaiementMessagingTopology.REFUND_REQUESTED_ROUTING_KEY);
    }

    @Bean
    Binding refundRequestedDeadLetterBinding(
            @Qualifier("refundRequestedDeadLetterQueue") Queue refundRequestedDeadLetterQueue,
            DirectExchange retourEventsDeadLetterExchange) {
        return BindingBuilder.bind(refundRequestedDeadLetterQueue)
                .to(retourEventsDeadLetterExchange)
                .with(PaiementMessagingTopology.REFUND_DEAD_LETTER_ROUTING_KEY);
    }

    /** Messages sérialisés en JSON. */
    @Bean
    MessageConverter messageConverter() {
        return new Jackson2JsonMessageConverter();
    }
}
