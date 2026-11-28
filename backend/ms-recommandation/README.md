# ms-recommandation

Microservice interne de recommandations produits pour OKIT.

Il lit uniquement les tables `reco_*` produites par le pipeline Spark
(`data-pipeline/`) et ne connaît ni le catalogue, ni les utilisateurs, ni les
prix. Il ne crée aucune table et n'appelle aucun autre service.

## Démarrage rapide en local

Toutes les commandes partent de la racine du dépôt. Chaque personne génère
**son propre** mot de passe : aucun secret n'est fourni avec le dépôt, et il ne
faut jamais réutiliser celui d'une autre machine ou du cluster.

Prérequis : Docker avec Compose. Pour l'étape de données : Java 17, `sbt` et
`spark-submit` (voir `data-pipeline/README.md` §5.2).

### 1. Créer le fichier `.env` et générer le mot de passe

```bash
if [ ! -f .env ]; then
  cp .env.example .env
  RECO_DB_PASSWORD="$(openssl rand -hex 24)"
  sed -i "s|^RECO_DB_PASSWORD=.*|RECO_DB_PASSWORD=$RECO_DB_PASSWORD|" .env
  unset RECO_DB_PASSWORD
fi
```

`.env` est ignoré par Git : le mot de passe reste sur la machine. Si `.env`
existe déjà, il est conservé tel quel ; vérifier simplement que
`RECO_DB_PASSWORD` y est défini, sans le régénérer (sinon il ne correspondra
plus au rôle déjà initialisé).

### 2. Démarrer PostgreSQL et initialiser la base `okit_reco`

```bash
docker compose up -d postgres
```

Le script est rejouable et met à jour le mot de passe du rôle à chaque
exécution. Il lit la valeur depuis `.env` sans l'afficher :

```bash
export RECO_DB_PASSWORD="$(grep '^RECO_DB_PASSWORD=' .env | cut -d= -f2-)"
export USER_DB_PASSWORD="$(grep '^USER_DB_PASSWORD=' .env | cut -d= -f2-)"

docker exec -i -e PGPASSWORD="$USER_DB_PASSWORD" o-kit-postgres-1 \
  psql -U okit_user -d postgres -v ON_ERROR_STOP=1 \
  -v reco_password="$RECO_DB_PASSWORD" -f - < data-pipeline/sql/init-reco.sql

unset RECO_DB_PASSWORD USER_DB_PASSWORD
```

Cela crée la base, le rôle `okit_reco_ro`, les tables finales, les tables de
staging, les index et les droits `SELECT`. Aucune valeur n'est affichée.

### 3. Remplir les tables `reco_*`

Sans données, le service démarre correctement mais renvoie une liste vide et
la section du front reste masquée. Deux options :

- **Importer un dump** des trois tables `reco_*` fourni par un camarade ;
- **Exécuter le pipeline** (plus long, nécessite `sbt` et `spark-submit`) :

```bash
docker compose up -d postgres catalogue-service
cd data-pipeline

export CATALOGUE_DB_PASSWORD="$(grep '^CATALOGUE_DB_PASSWORD=' ../.env | cut -d= -f2-)"
./export-catalogue.sh
unset CATALOGUE_DB_PASSWORD

export PRODUCTS_SOURCE=data/raw/catalogue.csv
export HERO_PRODUCT_ID=1       # adapter au premier ID ACTIF du catalogue exporté
export DB_NAME=okit_reco
export OKIT_ANALYTICS_DB_PASSWORD="$(grep '^USER_DB_PASSWORD=' ../.env | cut -d= -f2-)"

./run.sh generate
./run.sh pipeline

unset OKIT_ANALYTICS_DB_PASSWORD PRODUCTS_SOURCE HERO_PRODUCT_ID DB_NAME
cd ..
```

Si l'export ne trouve aucun produit, démarrer la pile complète
(`docker compose up -d`), attendre que le catalogue soit initialisé, puis
relancer l'export. Détails et dépannage : `data-pipeline/README.md` §5.2 et
§5.3.

### 4. Démarrer le microservice

```bash
docker compose up -d --build recommandation-service
```

Le conteneur `okit-ms-recommandation` écoute sur `127.0.0.1:8087`.

### 5. Vérifier

```bash
curl -s http://localhost:8087/actuator/health/readiness
curl -s 'http://localhost:8087/api/v1/recommendations?productId=1&limit=3'
```

Réponse attendue (les identifiants dépendent du catalogue local) :

```json
{
  "productId": "1",
  "strategy": "generic_item",
  "recommendations": [
    { "productId": "2", "score": 1.46, "rank": 1 },
    { "productId": "3", "score": 1.19, "rank": 2 },
    { "productId": "4", "score": 1.04, "rank": 3 }
  ]
}
```

Si les tables sont vides, la réponse reste un `200` avec
`"recommendations": []` ou un repli populaire : ce n'est pas une erreur.

### 6. Voir le résultat dans le front

```bash
docker compose up -d
cd apps/mobile-client
npm install
npm run web
```

Ouvrir `http://localhost:19006/produit/1` après connexion Keycloak : la
section « Vous aimerez aussi » apparaît sous le bloc panier. Via la gateway,
un JWT est obligatoire (`401` sans jeton) ; le microservice, lui, reste
interne.

### Exécution hors conteneur (facultatif)

```bash
cd backend/ms-recommandation
mvn --batch-mode --no-transfer-progress clean package

export RECO_DB_PASSWORD="$(grep '^RECO_DB_PASSWORD=' ../../.env | cut -d= -f2-)"
RECO_DB_URL=jdbc:postgresql://localhost:5432/okit_reco \
RECO_DB_USERNAME=okit_reco_ro \
RECO_DB_PASSWORD="$RECO_DB_PASSWORD" \
java -jar target/ms-recommandation-0.1.0-SNAPSHOT.jar
unset RECO_DB_PASSWORD
```

### Déploiement sur le cluster

Aucun mot de passe n'est nécessaire pour déployer : le Secret
`ms-recommandation-secrets` est créé une seule fois dans le cluster. Voir
`k8s/services/ms-recommandation/README.md` et la CI (`deploy:ms-recommandation`,
réservé à `main`).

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
| `SERVER_PORT` | `8086` | port HTTP (`8087` dans `compose.yaml`, le 8086 local étant pris par ms-paiement) |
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

## Dépannage

| Symptôme | Cause probable | Solution |
| :--- | :--- | :--- |
| `Define RECO_DB_PASSWORD in .env` au démarrage | variable absente | refaire l'étape 1 |
| readiness `DOWN`, logs `password authentication failed` | mot de passe du `.env` différent de celui du rôle | relancer l'étape 2, puis `docker compose restart recommandation-service` |
| `200` avec `recommendations: []` | tables vides | refaire l'étape 3 |
| `401` via la gateway | requête sans JWT | se connecter dans le front ; le service direct sur `8087` n'exige rien |
| port `8087` déjà utilisé | autre instance locale | `docker compose stop recommandation-service` et arrêter le jar éventuel |

Vérifier le contenu des tables avec le rôle en lecture seule, sans afficher le
mot de passe :

```bash
export RECO_DB_PASSWORD="$(grep '^RECO_DB_PASSWORD=' .env | cut -d= -f2-)"
export PGPASSWORD="$RECO_DB_PASSWORD"
docker exec -e PGPASSWORD="$PGPASSWORD" o-kit-postgres-1 \
  psql -U okit_reco_ro -d okit_reco \
  -c 'SELECT count(*) AS similarites FROM reco_item_similarities'
unset RECO_DB_PASSWORD PGPASSWORD
```

Logs utiles :

```bash
docker compose logs --tail=50 recommandation-service
```

## Build local

```bash
mvn --batch-mode --no-transfer-progress clean package
RECO_DB_PASSWORD='...' java -jar target/ms-recommandation-0.1.0-SNAPSHOT.jar
```

L'exécution complète hors conteneur est décrite dans « Démarrage rapide en
local » (section « Exécution hors conteneur »).
