package com.okit.paiement;

import com.okit.paiement.messaging.PaiementMessagingTopology;
import com.okit.paiement.messaging.event.RemboursementDemandeEvent;
import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;
import com.okit.paiement.persistence.repository.PaiementRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.amqp.rabbit.core.RabbitTemplate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.test.context.ActiveProfiles;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.containers.RabbitMQContainer;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.awaitility.Awaitility.await;

/**
 * Test événementiel : avec un vrai broker RabbitMQ (Testcontainers), un message
 * de remboursement consommé déclenche l'enregistrement du remboursement.
 * La messagerie est activée explicitement (paiement.messaging.enabled=true).
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "paiement.messaging.enabled=true")
@Testcontainers
@ActiveProfiles("test")
class RemboursementMessagingTest {

    @ServiceConnection
    static final PostgreSQLContainer<?> postgres = new PostgreSQLContainer<>("postgres:16-alpine");
    @ServiceConnection
    static final RabbitMQContainer rabbit = new RabbitMQContainer("rabbitmq:4.1-management-alpine");

    static {
        postgres.start();
        rabbit.start();
    }

    @Autowired
    RabbitTemplate rabbitTemplate;
    @Autowired
    PaiementRepository paiements;

    @Test
    @DisplayName("Un événement de remboursement consommé rembourse le paiement")
    void remboursementParEvenement() {
        // Un paiement déjà encaissé de 100 EUR.
        Paiement paiement = Paiement.enAttente(1L, "u1", new BigDecimal("100.00"), "EUR");
        paiement.marquerAccepte("pi_msg_1");
        paiements.save(paiement);

        // On publie une demande de remboursement partiel de 30 EUR (refund.requested.v1).
        RemboursementDemandeEvent event = new RemboursementDemandeEvent(
                UUID.randomUUID(), 1, "pi_msg_1", new BigDecimal("30.00"), 1L, "retour accepté", Instant.now());
        rabbitTemplate.convertAndSend(
                PaiementMessagingTopology.REFUND_EXCHANGE,
                PaiementMessagingTopology.REFUND_REQUESTED_ROUTING_KEY,
                event);

        // Le listener consomme et enregistre le remboursement.
        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> {
            Paiement rafraichi = paiements.findByIdTransactionPsp("pi_msg_1").orElseThrow();
            assertThat(rafraichi.getStatut()).isEqualTo(StatutPaiement.REMBOURSE_PARTIEL);
            assertThat(rafraichi.getMontantRembourse()).isEqualByComparingTo("30.00");
        });
    }
}
