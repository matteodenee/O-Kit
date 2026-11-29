# O-Kit — Pipeline de données & recommandations

Module autonome de la Tâche 1 : génération de données synthétiques, nettoyage
Spark, rapport analytique, profilage RFM + KMeans et recommandations par
co-occurrence, avec export transactionnel vers PostgreSQL.

Le module ne modifie aucun service existant (`backend/`, `k8s/`) et ne dépend
pas du catalogue réel : les identifiants produits sont synthétiques (`p0001`,
`p0002`, …), avec un support optionnel d’export catalogue.

```text
data-pipeline/
├── build.sbt
├── project/build.properties
├── sql/init.sql
├── src/main/scala/com/okit/analytics/DataGenerator.scala
├── src/main/scala/com/okit/analytics/PipelineJob.scala
├── src/test/scala/com/okit/analytics/PipelineSpec.scala
├── run.sh
└── README.md
```

---

## 1. Prérequis

| Outil | Version | Remarque |
|---|---|---|
| Java | 17 | `JAVA_HOME` utilisé par Spark et sbt |
| Scala | 2.12.18 | fixée dans `build.sbt` |
| sbt | 1.10.7 | fixée dans `project/build.properties` |
| Spark | 3.5.x | `spark-submit` sur le `PATH` |
| PostgreSQL | 16+ | conteneur `o-kit-postgres-1` par défaut |
| Docker | — | uniquement pour `./run.sh init-db` |

Par défaut, `run.sh` utilise :

```bash
JAVA_HOME=/usr/lib/jvm/java-17-openjdk-amd64
SPARK_MASTER=local[*]
POSTGRES_CONTAINER=o-kit-postgres-1
```

Surchargez ces valeurs par variable d’environnement si nécessaire.

---

## 2. Démarrage rapide

```bash
cd data-pipeline

# 1. Crée la base okit_analytics et ses tables
./run.sh init-db

# 2. Génère 300 000 événements synthétiques dans data/raw/
./run.sh generate

# 3. Exécute le pipeline complet et publie dans PostgreSQL
./run.sh pipeline
```

Ou en une seule commande :

```bash
./run.sh all
```

Les tests :

```bash
./run.sh test
```

### Jeu de données réduit

```bash
NUM_EVENTS=50000 NUM_USERS=5000 ./run.sh generate
./run.sh pipeline
```

### Mot de passe PostgreSQL

Aucun secret n’est stocké dans le dépôt. Le pipeline lit, dans l’ordre :

1. `--db-password` (argument) ;
2. `OKIT_ANALYTICS_DB_PASSWORD` ;
3. `USER_DB_PASSWORD`.

```bash
export OKIT_ANALYTICS_DB_PASSWORD='...'
./run.sh pipeline
```

---

## 3. Données d’entrée

`DataGenerator` produit trois fichiers JSONL dans `data/raw/` :

### `events.json`

```json
{
  "event_id": "evt_000000001",
  "user_id": "3f2a…",
  "session_id": "sess_000000001",
  "product_id": "p0001",
  "event_type": "purchase",
  "price": 49.90,
  "ts": "2026-11-24T10:15:30Z"
}
```

- `user_id` est pseudonymisé en SHA-256 (32 caractères hexadécimaux).
- `event_type` ∈ `view`, `add_to_cart`, `purchase`.
- `price` est nul pour les vues, renseigné pour les achats.
- Des anomalies contrôlées sont injectées : doublons, `user_id` ou
  `event_type` nuls, prix négatifs, timestamps invalides.

### `products.json`

```json
{"product_id": "p0001", "title": "…", "category": "…", "price": 49.90}
```

### `users.json`

```json
{"user_id": "3f2a…", "country": "FR", "signup_date": "2025-06-14"}
```

### Options du générateur

| Option | Défaut | Description |
|---|---|---|
| `--num-events` | `300000` | Nombre d’événements de base |
| `--num-users` | `max(1000, min(500000, num-events/6))` | Utilisateurs distincts |
| `--num-products` | `200` | Produits synthétiques |
| `--output-dir` | `data/raw` | Répertoire de sortie |
| `--seed` | `42` | Graine aléatoire |
| `--days` | `30` | Fenêtre temporelle |
| `--end-date` | aujourd’hui (UTC) | Date de fin `YYYY-MM-DD` |
| `--products-source` | — | Catalogue JSON/JSONL/CSV optionnel |
| `--hero-product-id` | `p0001` | Produit à forte popularité (skew) |
| `--non-buyer-ratio` | `0.2` | Part de visiteurs sans achat |
| `--hash-salt` | `OKIT_HASH_SALT` ou `okit-dev-salt` | Sel de pseudonymisation |

Le générateur crée volontairement un skew autour du produit phare (environ
15 % des événements) afin de valider la gestion des jointures déséquilibrées.

---

## 4. Pipeline Spark

`PipelineJob` enchaîne les étapes suivantes.

### 4.1 Bronze

- Lecture JSON avec `StructType` explicite (aucune inférence).
- Écriture Parquet partitionnée par `event_date` dans
  `data/bronze/events/`.

### 4.2 Silver — nettoyage

- Rejet des `user_id`, `event_type`, `session_id`, `product_id` nuls ou vides.
- Rejet des prix négatifs.
- Rejet des timestamps invalides, avec parsing multi-format
  (ISO `Z`, ISO avec offset, `yyyy-MM-dd HH:mm:ss`).
- Rejet des types d’événements inconnus.
- Dérivation de `event_date` et `revenue`
  (`revenue = price` pour `purchase`, sinon `0`).
- Déduplication sur `(user_id, session_id, ts, event_type)`.
- Écriture Parquet partitionnée dans `data/silver/events/`.

### 4.3 Rapport analytique

`data/gold/analytics/report.json` contient :

- volumétrie par type d’événement ;
- entonnoir par sessions (`view → add_to_cart → purchase`) et taux associés ;
- nombre de sessions et durée moyenne ;
- Top-3 produits par catégorie ;
- métriques de qualité (lignes brutes, lignes valides, doublons, rejets).

### 4.4 Gold — profils RFM + KMeans

Pour chaque utilisateur :

- `frequency` : nombre d’achats ;
- `monetary` : revenu total ;
- `n_views`, `n_carts` ;
- `recency_days` : jours depuis le dernier achat (ou le dernier événement),
  borné à `≥ 0`.

Règles de segmentation :

- **non-acheteurs** : isolés en `segment = 0`, sans passer par KMeans ;
- **acheteurs** : `VectorAssembler → StandardScaler → KMeans(k=3, seed=42)` ;
- segments produits : `cluster + 1`, donc `1..3` ;
- aucun sentinelle `999` ;
- la silhouette est calculée et journalisée lorsqu’elle est disponible.

Sorties : `data/gold/user_profiles/` et table `reco_user_profiles`.

### 4.5 Recommandations

1. **Cap de session** : au plus 50 produits distincts par session, triés par
   poids (`purchase=5`, `add_to_cart=3`, `view=1`), puis par récence.
2. **Co-occurrence** : paires de produits partageant une session, pondérées
   par le produit des poids.
3. **Normalisation** :

   ```text
   score(A, B) = raw(A, B) / sqrt(popularité(A) × popularité(B))
   ```

   Ce score pénalise les produits intrinsèquement populaires et favorise les
   associations spécifiques.
4. **Classement** : Top 10 par `(source_product_id, segment)`.
5. **Segment générique `-1`** : mêmes calculs sur l’ensemble des sessions,
   pour couvrir les visiteurs non profilés.
6. **Produits populaires** : Top 10 par segment, incluant `-1`.

Sorties : `data/gold/item_similarities/`,
`data/gold/segment_top_products/`.

### 4.6 Écriture PostgreSQL

- Spark écrit d’abord les données dans les tables `*_staging` en `append`.
- Puis une transaction JDBC unique exécute, pour chaque table cible :
  `TRUNCATE` + `INSERT INTO … SELECT … FROM staging`.
- En cas d’erreur : `ROLLBACK`, aucune table cible partiellement remplie.
- Aucun `mode("overwrite")` direct sur les tables cibles.

Tables publiées :

| Table | Contenu |
|---|---|
| `reco_user_profiles` | Profils RFM et segment par utilisateur |
| `reco_item_similarities` | Similarités produit → produit par segment |
| `reco_segment_top_products` | Top produits par segment |

---

## 5. Modèle de données PostgreSQL

Le script `sql/init.sql` est idempotent : il crée la base si besoin, puis les
tables, index et contraintes.

```sql
reco_user_profiles(user_id PK, segment 0..3, recency_days, frequency,
                   monetary, updated_at)

reco_item_similarities(source_product_id, recommended_product_id, segment -1..3,
                       score ≥ 0, rank 1..10,
                       PK(source, recommended, segment),
                       CHECK source <> recommended)

reco_segment_top_products(segment -1..3, product_id, score ≥ 0, rank 1..10,
                          PK(segment, product_id))
```

Trois tables de staging sans contrainte accueillent les écritures Spark :
`reco_user_profiles_staging`, `reco_item_similarities_staging`,
`reco_segment_top_products_staging`.

Initialisation manuelle, sans Docker :

```bash
psql -h localhost -U okit_user -d postgres \
     -v db_name=okit_analytics -f sql/init.sql
```

### 5.1 Base `okit_reco` et rôle lecture seule (Tâche 2)

La Tâche 2 utilise une base dédiée `okit_reco` et un rôle `okit_reco_ro`
limité à `SELECT`. Le script `sql/init-reco.sql` est rejouable : il crée la
base, le rôle, les trois tables finales, les trois tables de staging et les
index seulement s’ils n’existent pas. Les types sont alignés sur le schéma
Scala du pipeline (`INTEGER`, `BIGINT`, `DOUBLE PRECISION`, `VARCHAR`,
`TIMESTAMPTZ`).

Le mot de passe n’est jamais écrit dans le dépôt. Il est saisi sans écho :

```bash
cd data-pipeline
read -rsp 'Mot de passe PostgreSQL admin (okit_user) : ' PGPASSWORD_ADMIN; echo
read -rsp 'Mot de passe okit_reco_ro : ' RECO_DB_PASSWORD; echo

docker exec -i -e PGPASSWORD="$PGPASSWORD_ADMIN" o-kit-postgres-1 \
  psql -U okit_user -d postgres -v ON_ERROR_STOP=1 \
  -v reco_password="$RECO_DB_PASSWORD" -f - < sql/init-reco.sql

unset PGPASSWORD_ADMIN RECO_DB_PASSWORD
```

Droits accordés :

- `CONNECT` sur `okit_reco` ;
- `USAGE` sur le schéma `public` ;
- `SELECT` sur `reco_user_profiles`, `reco_item_similarities` et
  `reco_segment_top_products` ;
- `ALTER DEFAULT PRIVILEGES` pour les futures tables du même propriétaire.

Les tables de staging ne sont pas accessibles au rôle lecture seule.

### 5.2 Export du catalogue et régénération sur les IDs réels

Le pipeline doit utiliser les identifiants de `ms-catalogue`, pas les IDs
synthétiques `p0001`. `export-catalogue.sh` exporte les produits `ACTIF` au
format attendu par `--products-source` :

```text
product_id,title,category,price
```

```bash
cd data-pipeline
read -rsp 'Mot de passe okit_catalogue : ' CATALOGUE_DB_PASSWORD; echo
export CATALOGUE_DB_PASSWORD

./export-catalogue.sh          # écrit data/raw/catalogue.csv
unset CATALOGUE_DB_PASSWORD
```

Régénération complète vers `okit_reco` :

```bash
cd data-pipeline
export PRODUCTS_SOURCE=data/raw/catalogue.csv
export HERO_PRODUCT_ID=1       # premier ID du catalogue exporté
export DB_NAME=okit_reco

read -rsp 'Mot de passe okit_user : ' OKIT_ANALYTICS_DB_PASSWORD; echo

./run.sh generate
./run.sh pipeline

unset OKIT_ANALYTICS_DB_PASSWORD PRODUCTS_SOURCE HERO_PRODUCT_ID DB_NAME
```

Vérification des identifiants :

```bash
read -rsp 'Mot de passe okit_user : ' PGPASSWORD_ADMIN; echo

docker exec -e PGPASSWORD="$PGPASSWORD_ADMIN" o-kit-postgres-1 \
  psql -U okit_user -d okit_reco -c "
    SELECT count(DISTINCT source_product_id) AS produits_distincts,
           count(*) AS similarities,
           count(*) FILTER (WHERE source_product_id !~ '^[0-9]+$') AS non_numeriques
    FROM reco_item_similarities;"
```

Comparaison avec le catalogue :

```bash
read -rsp 'Mot de passe okit_catalogue : ' PGPASSWORD_CATALOGUE; echo

docker exec -e PGPASSWORD="$PGPASSWORD_CATALOGUE" o-kit-postgres-1 \
  psql -U okit_catalogue -d okit_catalogue -tAc \
  "SELECT id_produit FROM produit WHERE statut = 'ACTIF' ORDER BY 1" \
  | sort > /tmp/okit-catalogue-ids.txt

docker exec -e PGPASSWORD="$PGPASSWORD_ADMIN" o-kit-postgres-1 \
  psql -U okit_user -d okit_reco -tAc \
  "SELECT DISTINCT source_product_id FROM reco_item_similarities ORDER BY 1" \
  | sort > /tmp/okit-reco-ids.txt

comm -23 /tmp/okit-reco-ids.txt /tmp/okit-catalogue-ids.txt
# aucune ligne = tous les IDs de reco existent dans le catalogue
```

### 5.3 Chargement des tables `reco_*` dans la PostgreSQL du cluster

Le pipeline Spark tourne hors du cluster. Pour alimenter la base utilisée par
`ms-recommandation`, créer d’abord la base et le rôle sur `postgres-db`, puis
charger les données par port-forward.

```bash
export NS=polytech-dams5-07

read -rsp 'Mot de passe okit_reco_ro (cluster) : ' RECO_DB_PASSWORD; echo
kubectl -n "$NS" exec -i deploy/postgres-db -- \
  psql -U postgres -v ON_ERROR_STOP=1 \
  -v reco_password="$RECO_DB_PASSWORD" -f - < data-pipeline/sql/init-reco.sql
unset RECO_DB_PASSWORD
```

Port-forward sur un port local libre (`15432` pour ne pas masquer le
PostgreSQL local) :

```bash
kubectl -n "$NS" port-forward deploy/postgres-db 15432:5432
```

Dans un second terminal, exporter les données locales :

```bash
read -rsp 'Mot de passe PostgreSQL local (okit_user) : ' LOCAL_DB_PASSWORD; echo

PGPASSWORD="$LOCAL_DB_PASSWORD" pg_dump \
  -h 127.0.0.1 -p 5432 -U okit_user -d okit_reco \
  --data-only \
  --table=reco_user_profiles \
  --table=reco_item_similarities \
  --table=reco_segment_top_products \
  -f /tmp/okit-reco-data.sql

unset LOCAL_DB_PASSWORD
```

Puis remplacer les données du cluster (utiliser le rôle propriétaire créé par
`init-reco.sql`, ici `postgres`) :

```bash
read -rsp 'Mot de passe PostgreSQL cluster : ' CLUSTER_DB_PASSWORD; echo

PGPASSWORD="$CLUSTER_DB_PASSWORD" psql \
  -h 127.0.0.1 -p 15432 -U postgres -d okit_reco \
  -c 'TRUNCATE reco_item_similarities, reco_segment_top_products, reco_user_profiles'

PGPASSWORD="$CLUSTER_DB_PASSWORD" psql \
  -h 127.0.0.1 -p 15432 -U postgres -d okit_reco \
  -f /tmp/okit-reco-data.sql

unset CLUSTER_DB_PASSWORD
```

Aucune valeur de mot de passe n’est affichée ni versionnée.

---

## 6. Configuration

### Arguments du pipeline

| Option | Défaut | Description |
|---|---|---|
| `--events` | `data/raw/events.json` | Événements JSONL |
| `--products` | `data/raw/products.json` | Produits JSONL |
| `--users` | `data/raw/users.json` | Utilisateurs JSONL |
| `--output-dir` | `data` | Parquet et rapport |
| `--jdbc-url` | `jdbc:postgresql://localhost:5432/okit_analytics` | URL JDBC |
| `--db-user` | `okit_user` | Utilisateur PostgreSQL |
| `--db-password` | — | Mot de passe |
| `--top-n` | `10` | Recommandations par produit et segment |
| `--session-cap` | `50` | Produits max par session |
| `--k` | `3` | Clusters KMeans |
| `--seed` | `42` | Graine KMeans |
| `--shuffle-partitions` | `200` | Partitions de shuffle |
| `--help` | — | Aide |

### Variables d’environnement principales

| Variable | Défaut |
|---|---|
| `JAVA_HOME` | `/usr/lib/jvm/java-17-openjdk-amd64` |
| `SPARK_MASTER` | `local[*]` |
| `SBT` | `sbt` |
| `SPARK_SUBMIT` | `spark-submit` |
| `RAW_DIR` | `data/raw` |
| `OUTPUT_DIR` | `data` |
| `NUM_EVENTS` | `300000` |
| `NUM_PRODUCTS` | `200` |
| `SEED` | `42` |
| `TOP_N` | `10` |
| `SESSION_CAP` | `50` |
| `K` | `3` |
| `SHUFFLE_PARTITIONS` | `200` |
| `OKIT_ANALYTICS_JDBC_URL` | `jdbc:postgresql://localhost:5432/okit_analytics` |
| `OKIT_ANALYTICS_DB_USER` | `USER_DB_USERNAME` ou `okit_user` |
| `OKIT_ANALYTICS_DB_PASSWORD` | `USER_DB_PASSWORD` ou vide |
| `POSTGRES_CONTAINER` | `o-kit-postgres-1` |

---

## 7. Optimisations Spark

- Schémas explicites, aucune inférence.
- `broadcast()` explicite sur `products` et `users`, ainsi que sur les
  dimensions de similarité.
- AQE activé, y compris `skewJoin` et la coalescence des partitions.
- Parquet intermédiaire partitionné par `event_date`.
- `persist(MEMORY_AND_DISK)` sur les DataFrames réutilisés, avec `unpersist()`
  en fin de pipeline.
- Jointures de co-occurrence restreintes aux paires ordonnées
  (`source < recommended`) puis symétrisées, pour diviser le volume par deux.
- Aucune UDF : uniquement les fonctions natives de `org.apache.spark.sql.functions`.

---

## 8. Tests

`./run.sh test` exécute `PipelineSpec` sur un Spark local (`local[2]`) :

1. **Nettoyage** : rejets, revenus, parsing des timestamps, déduplication et
   compteurs de qualité.
2. **Cap de session** : 60 produits → 50, priorité aux achats/paniers puis aux
   vues récentes.
3. **Normalisation du score** : une paire spécifique mais rare obtient un
   meilleur score qu’une paire fréquente portée par un produit très populaire.
4. **Profilage** : non-acheteurs strictement en `segment = 0`, acheteurs en
   `1..3`, absence de sentinelle `999`.

---

## 9. Sorties

```text
data/
├── bronze/events/event_date=YYYY-MM-DD/…
├── silver/events/event_date=YYYY-MM-DD/…
└── gold/
    ├── analytics/report.json
    ├── user_profiles/
    ├── item_similarities/
    └── segment_top_products/
```

---

## 10. Dépannage

| Symptôme | Piste |
|---|---|
| `JAVA_HOME invalide` | Exporter `JAVA_HOME` vers un JDK 17 |
| `sbt introuvable` | Installer sbt ou définir `SBT=/chemin/sbt` |
| `spark-submit` absent | Installer Spark ou définir `SPARK_SUBMIT` |
| `Fichier introuvable : data/raw/events.json` | Lancer `./run.sh generate` |
| Connexion PostgreSQL refusée | Vérifier `DB_HOST`, `DB_PORT`, le conteneur et `./run.sh init-db` |
| `password authentication failed` | Renseigner `OKIT_ANALYTICS_DB_PASSWORD` |
| `Aucun événement valide après nettoyage` | Vérifier le format des timestamps et des `event_type` |
| Contrainte `segment` violée | Relancer `./run.sh init-db` puis le pipeline |

---

## 11. Limites connues

- Les identifiants produits sont synthétiques tant qu’aucun export catalogue
  n’est branché ; `--products-source` permet de fournir un catalogue local.
- Le pipeline est prévu pour une exécution locale ou un job Spark unique, pas
  pour un ordonnancement Kubernetes (hors périmètre de cette tâche).
- Les similarités sont recalculées intégralement à chaque exécution ; le
  staging + `TRUNCATE`/`INSERT` garantit une publication atomique mais pas
  incrémentale.
- Le score de recommandation est normalisé par la popularité mais n’intègre
  pas encore de filtre de disponibilité ou de prix.
