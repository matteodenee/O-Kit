package com.okit.paiement.psp;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.UUID;

/**
 * PSP factice déterministe, pour la CI et les tests d'intégration sans accès réseau.
 * Ce n'est pas un bouche-trou jetable : il reste le double permanent de Stripe en test.
 *
 * Règle de refus (reproductible) : un montant dont les centimes valent 02 est refusé
 * (clin d'œil à la carte de test Stripe 4000 0000 0000 0002). Tout autre montant est
 * accepté. Permet de couvrir les chemins 200 et 402 sans réseau.
 *
 * Activé par okit.paiement.psp.mode = fake.
 */
@Component
@ConditionalOnProperty(prefix = "okit.paiement.psp", name = "mode", havingValue = "fake")
public class FakePspClient implements PaiementPspClient {

    private static final Logger log = LoggerFactory.getLogger(FakePspClient.class);

    @Override
    public ResultatPsp debiter(DebitPsp demande) {
        long centimes = PaiementPspClient.enPlusPetiteUnite(demande.montantTtc());
        if (centimes % 100 == 2) {
            return ResultatPsp.refuse("Carte refusée (PSP factice)");
        }
        String reference = "pi_fake_" + UUID.randomUUID().toString().replace("-", "");
        log.debug("PSP factice : débit accepté {} ({} centimes)", reference, centimes);
        return ResultatPsp.accepte(reference);
    }

    @Override
    public void rembourser(String referenceTransaction, BigDecimal montant) {
        log.debug("PSP factice : remboursement {} de {}", referenceTransaction, montant);
    }
}
