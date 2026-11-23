package com.okit.paiement.persistence.entity;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** TU : cycle de vie et règles de remboursement de l'entité Paiement. */
class PaiementTest {

    private Paiement paiementDe100() {
        return Paiement.enAttente(1L, "u1", new BigDecimal("100.00"), "EUR");
    }

    @Test
    @DisplayName("Acceptation : statut ACCEPTE et référence PSP mémorisée")
    void acceptation() {
        Paiement p = paiementDe100();
        p.marquerAccepte("pi_1");

        assertThat(p.getStatut()).isEqualTo(StatutPaiement.ACCEPTE);
        assertThat(p.getIdTransactionPsp()).isEqualTo("pi_1");
        assertThat(p.estAccepte()).isTrue();
    }

    @Test
    @DisplayName("Refus : statut REFUSE et motif conservé")
    void refus() {
        Paiement p = paiementDe100();
        p.marquerRefuse("carte refusée");

        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REFUSE);
        assertThat(p.getMotifEchec()).isEqualTo("carte refusée");
        assertThat(p.estAccepte()).isFalse();
    }

    @Test
    @DisplayName("Remboursement partiel puis total")
    void remboursementPartielPuisTotal() {
        Paiement p = paiementDe100();
        p.marquerAccepte("pi_1");

        p.enregistrerRemboursement(new BigDecimal("40.00"));
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REMBOURSE_PARTIEL);
        assertThat(p.getMontantRembourse()).isEqualByComparingTo("40.00");

        p.enregistrerRemboursement(new BigDecimal("60.00"));
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REMBOURSE);
        assertThat(p.getMontantRembourse()).isEqualByComparingTo("100.00");
    }

    @Test
    @DisplayName("Un remboursement supérieur au montant payé est refusé")
    void remboursementTropGrand() {
        Paiement p = paiementDe100();
        p.marquerAccepte("pi_1");

        assertThatThrownBy(() -> p.enregistrerRemboursement(new BigDecimal("150.00")))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("On ne rembourse pas un paiement refusé")
    void remboursementImpossibleSiRefuse() {
        Paiement p = paiementDe100();
        p.marquerRefuse("x");

        assertThatThrownBy(() -> p.enregistrerRemboursement(new BigDecimal("10.00")))
                .isInstanceOf(IllegalStateException.class);
    }
}
