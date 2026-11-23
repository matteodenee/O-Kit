package com.okit.paiement.messaging;

import java.math.BigDecimal;

/**
 * Publication des événements de paiement. Deux implémentations interchangeables :
 * RabbitMQ (réelle) et no-op (quand la messagerie est désactivée).
 */
public interface PaiementEventPublisher {

    void publierReussi(Long idCommande, String idUtilisateur, String idTransaction,
                       BigDecimal montantTtc, String devise);

    void publierEchoue(Long idCommande, String idUtilisateur,
                       BigDecimal montantTtc, String devise, String motif);
}
