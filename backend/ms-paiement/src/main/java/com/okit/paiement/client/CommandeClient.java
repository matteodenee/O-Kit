package com.okit.paiement.client;

import com.okit.paiement.config.PaiementProperties;
import com.okit.paiement.domain.exception.RequeteInvalideException;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import java.math.BigDecimal;
import java.math.RoundingMode;

/**
 * Appelle ms-commande pour récupérer le MONTANT d'une commande.
 * Le montant est ainsi calculé côté serveur (jamais lu dans la requête de l'app),
 * conformément au cours. Le token de l'acheteur est recopié (il possède la commande).
 */
@Component
public class CommandeClient {

    private final RestClient restClient;

    public CommandeClient(PaiementProperties properties) {
        this.restClient = RestClient.builder()
                .baseUrl(properties.services().commandeUrl())
                .build();
    }

    /** Montant TTC de la commande, converti en centimes. */
    public long recupererMontantCentimes(Long idCommande, String bearerToken) {
        try {
            CommandeMontant dto = restClient.get()
                    .uri("/api/v1/commandes/{id}", idCommande)
                    .header("Authorization", "Bearer " + bearerToken)
                    .retrieve()
                    .body(CommandeMontant.class);

            if (dto == null || dto.totalTtc() == null) {
                throw new RequeteInvalideException("Montant introuvable pour la commande " + idCommande);
            }
            return dto.totalTtc()
                    .movePointRight(2)
                    .setScale(0, RoundingMode.HALF_UP)
                    .longValueExact();
        } catch (RequeteInvalideException e) {
            throw e;
        } catch (RuntimeException e) {
            throw new RequeteInvalideException(
                    "Commande " + idCommande + " introuvable ou inaccessible : " + e.getMessage());
        }
    }

    /** Seul le total nous intéresse ; les autres champs du DTO commande sont ignorés. */
    record CommandeMontant(BigDecimal totalTtc) {
    }
}
