package com.okit.paiement.messaging;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;

/**
 * Publisher inactif par défaut : utilisé quand paiement.messaging.enabled n'est pas "true"
 * (absent ou false). Permet de faire tourner le service et les tests REST sans broker RabbitMQ.
 */
@Component
@ConditionalOnProperty(name = "paiement.messaging.enabled", havingValue = "false", matchIfMissing = true)
public class NoOpPaiementEventPublisher implements PaiementEventPublisher {

    private static final Logger log = LoggerFactory.getLogger(NoOpPaiementEventPublisher.class);

    @Override
    public void publierReussi(Long idCommande, String idUtilisateur, String idTransaction,
                              BigDecimal montantTtc, String devise) {
        log.debug("Messagerie désactivée : PAYMENT_SUCCESS non publié (commande {})", idCommande);
    }

    @Override
    public void publierEchoue(Long idCommande, String idUtilisateur,
                              BigDecimal montantTtc, String devise, String motif) {
        log.debug("Messagerie désactivée : PAYMENT_FAILED non publié (commande {})", idCommande);
    }
}
