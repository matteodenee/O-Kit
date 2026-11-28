package com.okit.paiement.persistence.entity;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** TU : cycle de vie et règles de remboursement de l'entité Paiement (montants en centimes). */
class PaiementTest {

    private Paiement paiementDe10000() {
        return Paiement.creer(1L, "u1", 10_000L, "EUR");   // 100,00 €
    }

    @Test
    @DisplayName("Création : statut CREE")
    void creation() {
        Paiement p = paiementDe10000();
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.CREE);
        assertThat(p.estReussi()).isFalse();
    }

    @Test
    @DisplayName("Réussite (webhook) : statut REUSSI")
    void reussite() {
        Paiement p = paiementDe10000();
        p.associerIntent("pi_1");
        p.marquerReussi();

        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REUSSI);
        assertThat(p.estReussi()).isTrue();
    }

    @Test
    @DisplayName("Échec (webhook) : statut ECHOUE et motif conservé")
    void echec() {
        Paiement p = paiementDe10000();
        p.marquerEchoue("carte refusée");

        assertThat(p.getStatut()).isEqualTo(StatutPaiement.ECHOUE);
        assertThat(p.getMotifEchec()).isEqualTo("carte refusée");
    }

    @Test
    @DisplayName("Remboursement partiel puis total")
    void remboursementPartielPuisTotal() {
        Paiement p = paiementDe10000();
        p.marquerReussi();

        p.enregistrerRemboursement(4_000L);
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REUSSI);
        assertThat(p.getMontantRembourseCentimes()).isEqualTo(4_000L);

        p.enregistrerRemboursement(6_000L);
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REMBOURSE);
        assertThat(p.getMontantRembourseCentimes()).isEqualTo(10_000L);
    }

    @Test
    @DisplayName("Un remboursement supérieur au montant payé est refusé")
    void remboursementTropGrand() {
        Paiement p = paiementDe10000();
        p.marquerReussi();

        assertThatThrownBy(() -> p.enregistrerRemboursement(15_000L))
                .isInstanceOf(IllegalArgumentException.class);
    }

    @Test
    @DisplayName("On ne rembourse pas un paiement non encaissé (CREE)")
    void remboursementImpossibleSiNonEncaisse() {
        Paiement p = paiementDe10000();

        assertThatThrownBy(() -> p.enregistrerRemboursement(1_000L))
                .isInstanceOf(IllegalStateException.class);
    }
}
