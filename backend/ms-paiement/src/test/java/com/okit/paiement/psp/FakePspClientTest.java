package com.okit.paiement.psp;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** TU : le PSP factice fabrique une intention (id + client_secret), sans réseau. */
class FakePspClientTest {

    private final FakePspClient psp = new FakePspClient();

    @Test
    @DisplayName("Création d'intention : id pi_fake_ et client_secret dérivé")
    void creerIntention() {
        IntentionPsp intention = psp.creerIntention(new DebitPsp(1L, "u1", 4_990L, "EUR"));

        assertThat(intention.paymentIntentId()).startsWith("pi_fake_");
        assertThat(intention.clientSecret()).startsWith(intention.paymentIntentId());
        assertThat(intention.clientSecret()).contains("_secret");
    }

    @Test
    @DisplayName("Récupération du client_secret d'une intention existante")
    void recupererClientSecret() {
        assertThat(psp.recupererClientSecret("pi_fake_abc")).isEqualTo("pi_fake_abc_secret_test");
    }
}
