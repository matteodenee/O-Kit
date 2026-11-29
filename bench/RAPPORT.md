# Rapport: brique data + IA O-Kit (DAMS5)

## 1. Choix techniques et découpage

La brique data + IA est découpée en deux composants, ce qui permet de rejouer
le batch sans redéployer l'API. `data-pipeline` (Scala 2.12, Spark 3.5.1)
assure l'ingestion, le nettoyage, l'analytique et l'entraînement. Spark est
retenu pour le volume (plusieurs centaines de milliers d'événements),
les fonctions de fenêtre et MLlib pour KMeans. Les données sont écrites en
Parquet partitionné par `event_date` : le format colonnaire compressé ramène
`events.json` de 55 Mo à 8,1 Mo et permet de ne lire que les dates utiles.
Les résultats métier sont publiés dans PostgreSQL `okit_reco`.
`ms-recommandation` (Spring Boot) les expose en lecture seule via
`GET /api/v1/recommendations?productId=…&limit=…`, derrière l'API Gateway,
avec un rôle `okit_reco_ro` limité à SELECT.

## 2. Résultats de l'ingestion et de l'analytique

Sur le run de référence, 301 491 événements bruts donnent 298 771 événements
valides (99,1 %) : 1 489 doublons supprimés, ainsi que les lignes avec
`user_id` ou `event_type` nul, prix négatif ou timestamp invalide. Les
46 242 sessions suivent l'entonnoir view → add_to_cart → purchase avec un
taux de conversion global de 39,82 %.

## 3. Modèle de profilage

Cinq features par utilisateur : `frequency` (nombre d'achats), `monetary`
(chiffre d'affaires), `n_views`, `n_carts` et `recency_days` (jours entre une date de référence fixe et le dernier achat,
à défaut le dernier événement). Les non-acheteurs sont isolés dans le
segment 0 (15 407 utilisateurs). Les acheteurs sont standardisés
(`StandardScaler`, moyenne 0, écart-type 1), puis regroupés par KMeans (k=3,
seed=42). Les quatre segments couvrent 30 158 utilisateurs.
KMeans (k=3, seed=42) produit les segments 1 à 3 ;
avec le segment 0 des non-acheteurs, on obtient quatre segments couvrant 30 158 utilisateurs (15 407 /5 955 /2 878 /5 918).
Qualité mesurée par la silhouette : **0,3679**, identique sur les six runs du benchmark.

Les recommandations reposent sur la co-occurrence de produits par session
(cap 50 produits), avec un score normalisé et un top 10 par produit et par
segment. Le run de référence produit **900 similarités** et **50 lignes de
tops**.

## 4. Mesures avant/après

Protocole : 301 491 événements, 3 runs par variante en alternance, `local[*]`,
200 partitions de shuffle, seed 42. La variante « avant » désactive AQE, le
broadcast de `products`/`users` et les `persist()`. Médianes :

| Métrique | Avant | Après | Amélioration |
|---|---:|---:|---:|
| Durée murale (s) | 760,04 | 215,58 | −71,6 % |
| Shuffle read (Mo) | 3 066,0 | 295,5 | −90,4 % |
| Shuffle write (Mo) | 2 393,4 | 295,5 | −87,7 % |
| Tâches | 63 552 | 17 100 | −73,1 % |
| Mémoire pic driver (Mo) | 2 066,5 | 1 922,1 | −7,0 % |

La durée passe de 760 s à 216 s (×3,5) et le temps CPU cumulé de 4 371 s à
1 219 s : le gain vient de travail évité, pas d'un meilleur parallélisme.
Sans `broadcast()`, les jointures redistribuent les données entre tâches
(shuffle) ; sans AQE, les 200 partitions fixes produisent de nombreuses
micro-tâches. Les sorties métier restent équivalentes : 30 158 profils,
900 similarités, 50 tops, silhouette 0,3679.


## 5. Limites

- **Optimisations non isolées** : AQE, broadcast et persist sont mesurés
  ensemble ; le gain ne peut pas être attribué à l'un des trois séparément.
- **Une seule machine** : 8 threads (4 cœurs), `local[*]`, 3 runs. Les durées absolues ne
  sont pas transposables à un cluster, et les écarts inférieurs à ~10 % sont
  bruités.
- **300 000 événements** : le passage à 2 M n'a pas été mesuré ; le gain peut
  évoluer avec le volume.
- **Stabilité des segments** : les labels 1 et 3 sont permutés et 2 utilisateurs
  sur 30 158 changent de segment. KMeans dépend de l'ordre des partitions,
  modifié par AQE ; aligner les labels (trier les centroïdes) serait nécessaire.
