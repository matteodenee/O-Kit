package com.okit.paiement.messaging;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.okit.paiement.api.dto.Requetes.DemandeRemboursement;
import com.okit.paiement.domain.exception.EtatInvalideException;
import com.okit.paiement.domain.exception.NotFoundException;
import com.okit.paiement.domain.exception.RequeteInvalideException;
import com.okit.paiement.domain.service.PaiementService;
import com.okit.paiement.messaging.event.RemboursementDemandeEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.amqp.rabbit.annotation.RabbitListener;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Consomme les demandes de remboursement (retour accepté ou demande directe)
 * et déclenche le remboursement. Idempotent : une demande déjà traitée ou sans
 * objet est acquittée sans erreur (pas de rejeu). Une panne du PSP est relancée,
 * puis basculée en file d'erreur (DLQ) après épuisement des tentatives.
 */
@Component
@ConditionalOnProperty(name = "paiement.messaging.enabled", havingValue = "true")
public class RemboursementListener {

    private static final Logger log = LoggerFactory.getLogger(RemboursementListener.class);

    private final PaiementService service;
    private final ObjectMapper objectMapper;

    public RemboursementListener(PaiementService service, ObjectMapper objectMapper) {
        this.service = service;
        this.objectMapper = objectMapper;
    }

    @RabbitListener(queues = PaiementMessagingTopology.REFUND_QUEUE)
    public void surDemande(String payload) throws Exception {
        RemboursementDemandeEvent event = objectMapper.readValue(payload, RemboursementDemandeEvent.class);
        log.info("Demande de remboursement reçue (transaction {}, événement {})",
                event.idTransaction(), event.idEvenement());
        try {
            service.rembourser(new DemandeRemboursement(event.idTransaction(), event.montantTtc()));
        } catch (NotFoundException | EtatInvalideException | RequeteInvalideException e) {
            // Demande sans objet (déjà remboursée, transaction inconnue, montant invalide) :
            // on acquitte sans rejeu, inutile de boucler ou de remplir la DLQ.
            log.warn("Demande de remboursement ignorée (transaction {}) : {}",
                    event.idTransaction(), e.getMessage());
        }
        // Toute autre exception (ex. PSP indisponible) remonte : retry puis DLQ.
    }
}
