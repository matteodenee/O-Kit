# ms-paiement

Microservice de **paiement, facturation et remboursement** pour O'kit.

Il traite les règlements via un PSP externe (**Stripe**, en mode test), génère les
factures et exécute les remboursements liés aux retours. Il ne connaît ni les produits
ni les commandes : `idCommande`, `idUtilisateur` sont des identifiants opaques fournis
par les autres microservices (aucune FK inter-service).

## Démarrage

Prérequis : Java 21, Maven, PostgreSQL, Docker (tests Testcontainers).

```bash
cd backend/ms-paiement
export DB_PASSWORD=...
export STRIPE_API_KEY=sk_test_...      # clé de test Stripe
mvn spring-boot:run                    # port 8086 par défaut
mvn verify                             # tests (Docker requis)
```

Le schéma est géré uniquement par Flyway (`db/migration/`).

## Variables d'environnement

| Variable | Défaut | Rôle |
|---|---|---|
| `SERVER_PORT` | `8086` | Port HTTP |
| `DB_URL` | `jdbc:postgresql://localhost:5436/okit_paiement_db` | Base PostgreSQL |
| `DB_USERNAME` | `okit_paiement` | Utilisateur |
| `DB_PASSWORD` | *(obligatoire)* | Mot de passe |
| `STRIPE_API_KEY` | *(vide)* | Clé secrète de test Stripe (`sk_test_...`) — jamais commitée |
| `OIDC_ISSUER_URI` | `http://localhost:8090/realms/okit` | Issuer Keycloak |
| `COMMANDE_SERVICE_URL` | `http://localhost:8085` | URL de ms-commande |
| `SWAGGER_ENABLED` | `true` | Swagger UI (`/swagger-ui.html`) |

## Sécurité

JWT Keycloak. Les rôles sont lus dans `realm_access.roles` et préfixés `ROLE_`
(même convention que ms-commande / ms-utilisateur).

| Chemin | Rôle requis | Exposé via la gateway |
|---|---|---|
| `POST /api/v1/payments/process` | `BUYER` (appelé par ms-commande, token acheteur transmis) | oui |
| `POST /api/v1/payments/refund` | `SELLER` | oui |
| `GET /api/v1/invoices/{idCommande}` | `BUYER` ou `SELLER` | oui |
| `GET /api/v1/seller/paiements/**` | `SELLER` | oui |
| `/actuator/health`, `/actuator/info` | public | — |

> Statut de ce module : **squelette en cours de construction**. Les endpoints et la
> logique métier sont ajoutés incrément par incrément (voir l'historique Git).
