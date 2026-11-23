package com.okit.paiement;

import com.jayway.jsonpath.JsonPath;
import com.okit.paiement.persistence.entity.StatutPaiement;
import com.okit.paiement.persistence.repository.FactureRepository;
import com.okit.paiement.persistence.repository.PaiementRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/** TI-contrat : endpoints REST de ms-paiement avec une vraie base, PSP factice, sans broker. */
class PaiementApiTest extends AbstractIntegrationTest {

    @Autowired
    MockMvc mvc;
    @Autowired
    PaiementRepository paiements;
    @Autowired
    FactureRepository factures;

    @BeforeEach
    void clean() {
        factures.deleteAll();
        paiements.deleteAll();
    }

    @Test
    @DisplayName("Sans token : 401 ; acheteur sur le remboursement (route vendeur) : 403")
    void securite() throws Exception {
        mvc.perform(post("/api/v1/payments/process").contentType(MediaType.APPLICATION_JSON)
                        .content(corpsPaiement(1L, "49.90")))
                .andExpect(status().isUnauthorized());

        mvc.perform(post("/api/v1/payments/refund").with(acheteur("u1"))
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idTransaction\":\"pi_x\",\"montantTtc\":10.00}"))
                .andExpect(status().isForbidden());
    }

    @Test
    @DisplayName("Paiement accepté : 200, statut ACCEPTE, idTransaction et facture générés")
    void paiementAccepte() throws Exception {
        mvc.perform(process("u1", 1L, "49.90"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.statut").value("ACCEPTE"))
                .andExpect(jsonPath("$.idCommande").value(1))
                .andExpect(jsonPath("$.idTransaction", startsWith("pi_fake_")));

        // La facture de la commande est consultable.
        mvc.perform(get("/api/v1/invoices/1").with(acheteur("u1")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.numero", startsWith("FACLI-")))
                .andExpect(jsonPath("$.montantTtc").value(49.90));
    }

    @Test
    @DisplayName("Paiement refusé par le PSP : 402, aucune facture")
    void paiementRefuse() throws Exception {
        mvc.perform(process("u1", 2L, "49.02"))      // centimes = 02 -> refus du PSP factice
                .andExpect(status().isPaymentRequired());

        mvc.perform(get("/api/v1/invoices/2").with(acheteur("u1")))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Idempotence : payer deux fois la même commande n'encaisse qu'une fois")
    void idempotence() throws Exception {
        String premier = mvc.perform(process("u1", 1L, "49.90"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String second = mvc.perform(process("u1", 1L, "49.90"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();

        // Même transaction renvoyée, un seul paiement encaissé en base.
        assertThat(JsonPath.read(premier, "$.idTransaction").toString())
                .isEqualTo(JsonPath.read(second, "$.idTransaction").toString());
        assertThat(paiements.findByIdCommandeAndStatutIn(1L,
                java.util.Set.of(StatutPaiement.ACCEPTE)).isPresent()).isTrue();
        assertThat(paiements.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("Facture d'un autre acheteur : 404 (isolation)")
    void isolationFacture() throws Exception {
        mvc.perform(process("u1", 1L, "49.90")).andExpect(status().isOk());

        mvc.perform(get("/api/v1/invoices/1").with(acheteur("u2")))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Remboursement par le vendeur : 204, montant remboursé enregistré")
    void remboursement() throws Exception {
        String reponse = mvc.perform(process("u1", 1L, "49.90"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        String idTransaction = JsonPath.read(reponse, "$.idTransaction");

        mvc.perform(post("/api/v1/payments/refund").with(vendeur())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"idTransaction\":\"%s\",\"montantTtc\":49.90}".formatted(idTransaction)))
                .andExpect(status().isNoContent());

        var paiement = paiements.findByIdTransactionPsp(idTransaction).orElseThrow();
        assertThat(paiement.getStatut()).isEqualTo(StatutPaiement.REMBOURSE);
        assertThat(paiement.getMontantRembourse()).isEqualByComparingTo("49.90");
    }

    // ------------------------------------------------------------------ utilitaires

    private org.springframework.test.web.servlet.RequestBuilder process(String user, Long idCommande, String montant) {
        return post("/api/v1/payments/process").with(acheteur(user))
                .contentType(MediaType.APPLICATION_JSON)
                .content(corpsPaiement(idCommande, montant));
    }

    private static String corpsPaiement(Long idCommande, String montant) {
        return "{\"idCommande\":%d,\"montantTtc\":%s}".formatted(idCommande, montant);
    }

    private static RequestPostProcessor acheteur(String sub) {
        return jwt().jwt(j -> j.subject(sub)).authorities(() -> "ROLE_BUYER");
    }

    private static RequestPostProcessor vendeur() {
        return jwt().jwt(j -> j.subject("vendeur")).authorities(() -> "ROLE_SELLER");
    }
}
