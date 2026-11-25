# ms-recommandation

Microservice interne de recommandations produits pour OKIT.

Il lit uniquement les tables `reco_*` produites par le pipeline Spark
(`data-pipeline/`) et ne connaît ni le catalogue, ni les utilisateurs, ni les
prix. Il ne crée aucune table et n'appelle aucun autre service.

## API

```http
GET /api/v1/recommendations?productId={id}&limit={n}
```

| Paramètre | Contrainte | Défaut |
| :--- | :--- | :--- |
| `productId` | obligatoire, non vide | — |
| `limit` | entier de 1 à 20 inclus | `5` |

- `productId` absent ou vide → `400`.
- `limit` hors de `1..20` → `400`.
- Produit inconnu ou aucune donnée → `200` avec `recommendations: []` ou un
  repli populaire ; jamais `500` pour une donnée absente.

Réponse :

```json
{
  "productId": "1",
  "strategy": "generic_item",
  "recommendations": [
    { "productId": "3", "score": 0.83, "rank": 1 }
  ]
}
```

Aucun titre, prix, image ni `userId` n'est renvoyé : l'enrichissement
catalogue est fait par le client mobile.

## Stratégies

| `strategy` | Condition |
| :--- | :--- |
| `generic_item` | Au moins une similarité existe pour `productId` dans le segment `-1`. |
| `segment_fallback` | Aucune similarité pour `productId` : seuls les produits populaires du segment `-1` sont utilisés. |

Quand les similarités sont **partielles**, le repli populaire complète la liste
jusqu'à `limit`, mais la stratégie reste **`generic_item`** : le repli ne
remplace pas la source principale, il la complète. `segment_fallback` est donc
réservé aux produits sans aucune similarité, y compris les produits inconnus.

## Plafond de 10 résultats

Le pipeline calcule au plus **10 similarités par produit** et **10 produits
populaires par segment** (rangs `1..10`). Même avec `limit=20`, le service
renvoie donc au maximum **10 recommandations** : il ne fabrique jamais de ligne
pour atteindre la limite demandée.

## Données

| Table | Usage |
| :--- | :--- |
| `reco_item_similarities` | similarités `source_product_id` → `recommended_product_id`, segment `-1` |
| `reco_segment_top_products` | repli populaire, segment `-1` |

- Le segment `-1` est fixé dans les requêtes SQL ; aucun segment utilisateur
  n'est exposé.
- Le produit demandé est toujours exclu et les identifiants sont dédupliqués ;
  les rangs sont renumérotés `1..N`.
- Accès via `JdbcTemplate` et requêtes préparées uniquement.
- Rôle PostgreSQL dédié `okit_reco_ro`, limité à `SELECT` sur les tables
  finales ; le schéma est créé par `data-pipeline/sql/init-reco.sql`.

## Configuration

| Variable | Défaut | Description |
| :--- | :--- | :--- |
| `SERVER_PORT` | `8086` | port HTTP |
| `RECO_DB_URL` | `jdbc:postgresql://localhost:5432/okit_reco` | base de recommandations |
| `RECO_DB_USERNAME` | `okit_reco_ro` | rôle lecture seule |
| `RECO_DB_PASSWORD` | **aucun** | obligatoire, jamais versionné |
| `RECO_DB_POOL_SIZE` | `5` | taille du pool Hikari |

Le pool est ouvert en lecture seule (`read-only: true`).

## Exploitation

- `GET /actuator/health/liveness` : état du processus uniquement.
- `GET /actuator/health/readiness` : état du processus **et de la base**
  (groupe `readinessState,db`). Sans `RECO_DB_PASSWORD` valide ou si la base est
  injoignable, la readiness est `DOWN` et Kubernetes ne route aucun trafic.
- `GET /actuator/prometheus` : métriques.
- Service `ClusterIP` interne : il n'est pas exposé publiquement et ne gère
  aucune authentification. L'API Gateway applique la règle `/api/** →
  authenticated` avant de transmettre la requête.

## Build local

```bash
mvn --batch-mode --no-transfer-progress clean package
RECO_DB_PASSWORD='...' java -jar target/ms-recommandation-0.1.0-SNAPSHOT.jar
```
