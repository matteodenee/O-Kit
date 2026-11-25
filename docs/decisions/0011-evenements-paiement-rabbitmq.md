# ADR 0011 — Événements de paiement sur RabbitMQ

## Statut

Acceptée. Prolonge l'[ADR 0009](0009-rabbitmq-interservice-messaging.md) et suit le
précédent déjà en place sur `main` : ms-catalogue publie `product.status.changed.v1`,
ms-utilisateur (wishlist) le consomme.

## Contexte

ms-paiement doit, en plus de l'appel **synchrone** `POST /api/v1/payments/process`
(contrat `PaiementClient`, le règlement a besoin d'une réponse immédiate 200/402),
émettre et recevoir des événements **asynchrones** : prévenir d'autres domaines
qu'un paiement a réussi/échoué, et déclencher un remboursement sur retour accepté.

## Décision

On réutilise le broker RabbitMQ déjà déployé (service `rabbitmq` du Compose) et les
**mêmes conventions** que catalogue / utilisateur.

### Propriétaire et topologie

ms-paiement possède l'exchange `okit.paiement.events`. Il consomme les remboursements
sur `okit.retour.events` (possédé par ms-retour-avoir, à venir).

| Événement | Sens | Exchange | Clé de routage |
|---|---|---|---|
| PAYMENT_SUCCEEDED | publié | `okit.paiement.events` | `payment.succeeded.v1` |
| PAYMENT_FAILED | publié | `okit.paiement.events` | `payment.failed.v1` |
| REFUND_REQUESTED | consommé | `okit.retour.events` | `refund.requested.v1` |

File de consommation : `paiement-service.refund-requested.v1` (+ DLQ
`…​.v1.dlq` via l'exchange `okit.retour.events.dlx`), même nommage que
`WishlistMessagingTopology`.

### Activation

Désactivée par défaut via `@ConditionalOnProperty("paiement.messaging.enabled")`
(comme `catalogue.messaging.enabled` / `wishlist.messaging.enabled`). Activée en
déploiement par `PAIEMENT_MESSAGING_ENABLED=true` ; les tests REST tournent sans broker.

### Schéma versionné et idempotence

Clés de routage suffixées `.v1`. Chaque message porte un identifiant d'événement
unique et une clé métier (`idTransaction`) ; la consommation du remboursement est
idempotente (une transaction déjà remboursée ou inconnue est acquittée sans rejeu).

### Reprise et file d'erreur

Publication best-effort : un broker indisponible ne fait jamais échouer un paiement
déjà encaissé (erreur journalisée, réponse HTTP conservée). À la consommation, les
messages non traitables après tentatives partent vers la DLQ.

## Conséquences

- ms-paiement se branche sur le `rabbitmq` existant (aucun nouveau service broker).
- ms-retour-avoir pourra publier `refund.requested.v1` sans modifier ms-paiement.
- Les consommateurs des événements de paiement (notifications, tableau de bord)
  pourront s'abonner plus tard sans changer ms-paiement.
