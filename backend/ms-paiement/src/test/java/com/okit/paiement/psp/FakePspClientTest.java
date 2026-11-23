package com.okit.paiement.psp;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;

/** TU : logique du PSP factice et conversion des montants (sans Spring, sans réseau). */
class FakePspClientTest {

    private final FakePspClient psp = new FakePspClient();

    @Test
    @DisplayName("Un montant normal est accepté avec une référence pi_fake_")
    void accepteMontantNormal() {
        ResultatPsp r = psp.debiter(new DebitPsp(1L, "u1", new BigDecimal("49.90"), "EUR"));

        assertThat(r.accepte()).isTrue();
        assertThat(r.referenceTransaction()).startsWith("pi_fake_");
        assertThat(r.motifEchec()).isNull();
    }

    @Test
    @DisplayName("Un montant dont les centimes valent 02 est refusé")
    void refuseMontantEnDeuxCentimes() {
        ResultatPsp r = psp.debiter(new DebitPsp(1L, "u1", new BigDecimal("49.02"), "EUR"));

        assertThat(r.accepte()).isFalse();
        assertThat(r.referenceTransaction()).isNull();
        assertThat(r.motifEchec()).isNotBlank();
    }

    @Test
    @DisplayName("Conversion d'un montant EUR en centimes")
    void conversionEnCentimes() {
        assertThat(PaiementPspClient.enPlusPetiteUnite(new BigDecimal("49.90"))).isEqualTo(4990L);
        assertThat(PaiementPspClient.enPlusPetiteUnite(new BigDecimal("0.02"))).isEqualTo(2L);
        assertThat(PaiementPspClient.enPlusPetiteUnite(new BigDecimal("100"))).isEqualTo(10000L);
    }
}
