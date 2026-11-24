package com.okit.paiement.messaging;

/**
 * Publication des événements de paiement (après le webhook). Deux implémentations
 * interchangeables : RabbitMQ (réelle) et no-op (messagerie désactivée). Montants en centimes.
 */
public interface PaiementEventPublisher {

    void publierReussi(Long idCommande, String idUtilisateur, String paymentIntentId,
                       long montantCentimes, String devise);

    void publierEchoue(Long idCommande, String idUtilisateur,
                       long montantCentimes, String devise, String motif);
}
