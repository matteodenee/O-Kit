package com.okit.paiement;

import com.okit.paiement.client.CommandeClient;
import com.okit.paiement.persistence.entity.Paiement;
import com.okit.paiement.persistence.entity.StatutPaiement;
import com.okit.paiement.persistence.repository.FactureRepository;
import com.okit.paiement.persistence.repository.PaiementRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** TI-contrat : flux du cours (intention + webhook source de vérité), PSP factice, vraie base. */
class PaiementApiTest extends AbstractIntegrationTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    PaiementRepository paiements;
    @Autowired
    FactureRepository factures;

    // ms-commande n'est pas démarré : on simule la récupération du montant (calculé serveur).
    @MockitoBean
    CommandeClient commandeClient;

    @Value("${okit.paiement.psp.webhook-secret}")
    String webhookSecret;

    @BeforeEach
    void setUp() {
        factures.deleteAll();
        paiements.deleteAll();
        when(commandeClient.recupererMontantCentimes(eq(1L), any())).thenReturn(4_990L); // 49,90 €
    }

    @Test
    @DisplayName("Sans token : 401 sur /intents ; acheteur sur /refund : 403")
    void securite() throws Exception {
        mvc.perform(post("/api/v1/payments/intents").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idCommande\":1}"))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/payments/refund").with(acheteur("u1"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idTransaction\":\"pi_x\",\"montantTtc\":10.00}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("POST /intents : 200, client_secret + publishable key renvoyés")
    void creationIntention() throws Exception {
        mvc.perform(post("/api/v1/payments/intents").with(acheteur("u1"))
                        .contentType(MediaType.APPLICATION_JSON).content("{\"idCommande\":1}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.clientSecret", startsWith("pi_fake_")))
                .andExpect(jsonPath("$.publishableKey").value("pk_test_fake"));

        // une intention CREE a été tracée pour la commande 1
        assertThat(paiements.findByIdCommandeAndStatutIn(1L, java.util.Set.of(StatutPaiement.CREE))).isPresent();
    }

    @Test
    @DisplayName("Webhook signé payment_intent.succeeded : paiement REUSSI + facture, source de vérité")
    void webhookSucces() throws Exception {
        seedPaiementCree("pi_ok");

        String payload = evenement("evt_1", "payment_intent.succeeded", "pi_ok");
        mvc.perform(post("/api/v1/payments/webhooks/stripe")
                        .header("Stripe-Signature", signer(payload))
                        .content(payload))
                .andExpect(status().isOk());

        Paiement p = paiements.findByStripePaymentIntentId("pi_ok").orElseThrow();
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REUSSI);
        assertThat(factures.findByIdCommande(p.getIdCommande())).isPresent();
    }

    @Test
    @DisplayName("Webhook à signature invalide : 400, rien n'est traité")
    void webhookSignatureInvalide() throws Exception {
        seedPaiementCree("pi_bad");

        String payload = evenement("evt_2", "payment_intent.succeeded", "pi_bad");
        mvc.perform(post("/api/v1/payments/webhooks/stripe")
                        .header("Stripe-Signature", "t=1,v1=faux")
                        .content(payload))
                .andExpect(status().isBadRequest());

        assertThat(paiements.findByStripePaymentIntentId("pi_bad").orElseThrow().getStatut())
                .isEqualTo(StatutPaiement.CREE);
    }

    @Test
    @DisplayName("Webhook rejoué (même event_id) : traité une seule fois (idempotence)")
    void webhookIdempotent() throws Exception {
        seedPaiementCree("pi_dup");
        String payload = evenement("evt_dup", "payment_intent.succeeded", "pi_dup");

        for (int i = 0; i < 2; i++) {
            mvc.perform(post("/api/v1/payments/webhooks/stripe")
                    .header("Stripe-Signature", signer(payload)).content(payload))
                    .andExpect(status().isOk());
        }

        // une seule facture malgré les deux livraisons
        assertThat(factures.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("Webhook payment_failed : paiement ECHOUE")
    void webhookEchec() throws Exception {
        seedPaiementCree("pi_ko");
        String payload = evenement("evt_3", "payment_intent.payment_failed", "pi_ko");

        mvc.perform(post("/api/v1/payments/webhooks/stripe")
                        .header("Stripe-Signature", signer(payload)).content(payload))
                .andExpect(status().isOk());

        assertThat(paiements.findByStripePaymentIntentId("pi_ko").orElseThrow().getStatut())
                .isEqualTo(StatutPaiement.ECHOUE);
    }

    @Test
    @DisplayName("Remboursement vendeur après succès : 204, montant remboursé enregistré")
    void remboursement() throws Exception {
        seedPaiementCree("pi_ref");
        // on le passe REUSSI via webhook
        String payload = evenement("evt_ref", "payment_intent.succeeded", "pi_ref");
        mvc.perform(post("/api/v1/payments/webhooks/stripe")
                .header("Stripe-Signature", signer(payload)).content(payload)).andExpect(status().isOk());

        mvc.perform(post("/api/v1/payments/refund").with(vendeur())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idTransaction\":\"pi_ref\",\"montantTtc\":49.90}"))
                .andExpect(status().isNoContent());

        Paiement p = paiements.findByStripePaymentIntentId("pi_ref").orElseThrow();
        assertThat(p.getStatut()).isEqualTo(StatutPaiement.REMBOURSE);
        assertThat(p.getMontantRembourseCentimes()).isEqualTo(4_990L);
    }

    // ------------------------------------------------------------------ utilitaires

    private void seedPaiementCree(String paymentIntentId) {
        Paiement p = Paiement.creer(1L, "u1", 4_990L, "EUR");
        p.associerIntent(paymentIntentId);
        paiements.save(p);
    }

    private static String evenement(String eventId, String type, String paymentIntentId) {
        return "{\"id\":\"%s\",\"object\":\"event\",\"type\":\"%s\",\"data\":{\"object\":{\"id\":\"%s\"}}}"
                .formatted(eventId, type, paymentIntentId);
    }

    /** Reproduit la signature Stripe : header "t=<ts>,v1=<HMAC-SHA256(ts.payload)>". */
    private String signer(String payload) throws Exception {
        long t = System.currentTimeMillis() / 1000;
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(webhookSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
        byte[] raw = mac.doFinal((t + "." + payload).getBytes(StandardCharsets.UTF_8));
        StringBuilder hex = new StringBuilder();
        for (byte b : raw) {
            hex.append(String.format("%02x", b));
        }
        return "t=" + t + ",v1=" + hex;
    }

    private static RequestPostProcessor acheteur(String sub) {
        return jwt().jwt(j -> j.subject(sub)).authorities(() -> "ROLE_BUYER");
    }

    private static RequestPostProcessor vendeur() {
        return jwt().jwt(j -> j.subject("vendeur")).authorities(() -> "ROLE_SELLER");
    }
}
