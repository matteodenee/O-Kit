package com.okit.paiement.psp;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * PSP factice déterministe, pour la CI et les tests sans accès réseau.
 * Il fabrique un faux PaymentIntent (id + client_secret). Le résultat réel d'un
 * paiement arrive de toute façon par le webhook (qu'un test peut simuler).
 *
 * Activé par okit.paiement.psp.mode = fake.
 */
@Component
@ConditionalOnProperty(prefix = "okit.paiement.psp", name = "mode", havingValue = "fake")
public class FakePspClient implements PaiementPspClient {

    private static final Logger log = LoggerFactory.getLogger(FakePspClient.class);

    @Override
    public IntentionPsp creerIntention(DebitPsp demande) {
        String id = "pi_fake_" + UUID.randomUUID().toString().replace("-", "");
        log.debug("PSP factice : intention créée {} ({} centimes)", id, demande.montantCentimes());
        return new IntentionPsp(id, id + "_secret_test");
    }

    @Override
    public String recupererClientSecret(String paymentIntentId) {
        return paymentIntentId + "_secret_test";
    }

    @Override
    public void rembourser(String paymentIntentId, long montantCentimes) {
        log.debug("PSP factice : remboursement {} de {} centimes", paymentIntentId, montantCentimes);
    }
}
