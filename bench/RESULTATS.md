# Benchmark avant/après — pipeline O-Kit

Mesure de l'exigence 5 du brief (« un court rapport avant/après, mesures à l'appui »)
sur le pipeline `data-pipeline`. Run du **28/11/2026**.

## Cadre de mesure

- **Données** : `data/raw/events.json`, **301 491 lignes** (jeu généré avec
  `NUM_EVENTS=300000`, `SEED=42`), soit 298 771 événements valides après nettoyage.
- **Machine** : portable 8 cœurs (Intel i7-1165G7), 31 Go de RAM, `local[*]`.
- **Versions** : Spark 3.5.1, Scala 2.12.18, Java 21.0.13 (JVM ambiant ;
  `run.sh` vise Java 17 par défaut, mais Spark 3.5.1 accepte les deux).
- **Runs** : 3 par variante, en alternance `avant, après, avant, après, avant, après`.
- **Paramètres identiques** : `spark.sql.shuffle.partitions=200`, `seed=42`,
  `k=3`, `top-n=10`, `session-cap=50`, mêmes fichiers d'entrée.
- **Mesures** : `/usr/bin/time -v` (durée murale, RSS max du driver) et
  event logs Spark (`SparkListenerTaskEnd`) pour le shuffle et les tâches.
- **Base** : `okit_analytics_bench`, dédiée et isolée de `okit_reco` et
  `okit_analytics` ; le mot de passe est lu dans `.env`, jamais affiché.

### Variantes

| Variante | Différences par rapport au code actuel |
|---|---|
| **Avant** | `spark.sql.adaptive.enabled=false`, `broadcast()` retiré sur `products` et `users`, `persist()`/`unpersist()` retirés |
| **Après** | code actuel du dépôt |

La variante « avant » est générée à la volée dans
`/tmp/opencode/okit-bench/src` par substitution ciblée. Le script vérifie la
configuration AQE, les 2 `cache()`, 5 `persist()`, 2 `broadcast()` et
7 `unpersist()` attendus, et échoue si le code source change. Aucun fichier
source du dépôt n'est modifié.

## Résultats (médiane des 3 runs)

| Métrique | Avant | Après | Gain |
|---|---:|---:|---:|
| Durée murale (s) | **760,04** | **215,58** | **+71,6 %** |
| Mémoire pic driver (Mo) | 2 066,5 | 1 922,1 | +7,0 % |
| Shuffle read (Mo) | 3 066,0 | 295,5 | +90,4 % |
| Shuffle write (Mo) | 2 393,4 | 295,5 | +87,7 % |
| Mémoire d'exécution Spark (pic par tâche, Mo) | 12,2 | 12,2 | 0,0 % |
| Tâche la plus longue (s) | 5,903 | 6,832 | −15,7 % (pire) |
| Tâche médiane (s) | 0,074 | 0,055 | +25,7 % |
| Nombre de tâches | 63 552 | 17 100 | +73,1 % |
| Profils produits | 30 158 | 30 158 | identique |
| Similarités produites | 900 | 900 | identique |
| Lignes de tops | 50 | 50 | identique |

Gain = `(avant − après) / avant`. Pour la durée, le shuffle et la mémoire, un
gain positif est une amélioration. Pour la tâche la plus longue, un gain négatif
signifie que l'après est plus lent sur cette métrique.

### Détail des runs

| Run | Durée (s) | RSS (Mo) | Shuffle R/W (Mo) | Tâches | Tâche max (s) | Tâche méd. (s) |
|---|---:|---:|---:|---:|---:|---:|
| avant-1 | 787,00 | 2 077,3 | 3 066,0 / 2 393,4 | 63 552 | 5,870 | 0,079 |
| avant-2 | 760,04 | 2 056,7 | 3 066,0 / 2 393,4 | 63 552 | 7,133 | 0,074 |
| avant-3 | 686,78 | 2 066,5 | 3 066,0 / 2 393,4 | 63 552 | 5,903 | 0,067 |
| après-1 | 230,39 | 1 922,1 | 295,5 / 295,5 | 17 100 | 7,011 | 0,058 |
| après-2 | 215,58 | 1 928,0 | 295,5 / 295,5 | 17 100 | 6,832 | 0,055 |
| après-3 | 206,04 | 1 856,9 | 295,5 / 295,5 | 17 100 | 5,672 | 0,051 |

## Contrôle des sorties

- **Profils** : 30 158 dans les 6 runs.
- **Similarités** : 900 dans les 6 runs.
- **Tops** : 50 lignes dans les 6 runs.
- **Silhouette** : 0,3679 dans les 6 runs.
- **Rapport analytique** (`report.json`, hors `generated_at`) : identique entre
  avant et après. Le rapport de `après-1` est même identique au rapport de
  référence `data/gold/analytics/report.json`, ce qui confirme que le benchmark
  reproduit le run documenté.

**Réserve importante — labels de clusters.** Les effectifs par segment sont
`0=15407, 1=5916, 2=2880, 3=5955` en avant et `0=15407, 1=5955, 2=2878, 3=5918`
en après. Les labels 1 et 3 sont **permutés** (les moyennes par segment sont
identiques à l'arrondi), et **2 utilisateurs sur 30 158** changent de segment
après alignement des labels. Vérifié par jointure des deux Parquet :
`joint=30158`, `diff=2`, mouvement `segment 2 -> segment 3`. C'est KMeans qui
dépend de l'ordre physique des partitions, différent quand AQE est désactivé.
Pour un rapport de production, il faudrait fixer la correspondance des labels
(trier les centroïdes) ou comparer à plan physique identique.

## Interprétation

1. **Le gain principal est le temps** : 760 s → 216 s, soit **×3,5** et
   **−71,6 %**. Le temps CPU cumulé (user+sys) passe de 4 371 s à 1 219 s
   (−72,1 %) : le gain vient d'un travail réellement évité, pas d'un meilleur
   parallélisme (CPU moyen ~570 % dans les deux cas). La version « avant »
   recalcule `cleaned`, les profils et les recommandations à chaque action (pas
   de `persist`) et shuffle les dimensions `products`/`users` (pas de
   `broadcast`), avec AQE coupé. C'est le coût cumulé de ces trois
   optimisations.
2. **Le shuffle s'effondre** : −90,4 % en lecture et −87,7 % en écriture, avec
   73,1 % de tâches en moins. C'est l'effet mécanique du `broadcast` et de la
   coalescence AQE.
3. **La mémoire pic ne baisse que de 7 %** (2 066 → 1 922 Mo) et la mémoire
   d'exécution Spark par tâche est inchangée. L'optimisation est donc surtout un
   gain de temps et de shuffle, pas de mémoire.
4. **La queue de distribution se dégrade légèrement, mais le signal est
   bruité** : la tâche médiane est 25,7 % plus courte (0,051–0,058 s contre
   0,067–0,079 s, plages disjointes), alors que la tâche la plus longue est
   15,7 % plus longue en médiane — mais les plages se chevauchent (5,7–7,1 s des
   deux côtés). AQE regroupe les petites partitions : moins de tâches, quelques-
   unes plus grosses. Le −15,7 % sur la tâche max est donc à prendre avec
   prudence ; le total reste très favorable.
5. **Les sorties métier sont stables** (profils, similarités, tops, silhouette,
   rapport), à la réserve près des labels de clusters.

## Limites

- **Pas d'ablation par optimisation** : les trois changements sont mesurés
  ensemble. Pour attribuer le gain, il faudrait trois variantes supplémentaires
  (`broadcast` seul, AQE seul, `persist` seul).
- **Une seule machine, `local[*]`, 3 runs** : les durées absolues ne sont pas
  transposables à un cluster. L'ordre alterné limite la dérive thermique et
  l'effet du cache OS, mais ne les élimine pas. La fréquence CPU et le cache
  disque ne sont pas contrôlés. Avec 3 runs, les écarts inférieurs à ~10 %
  (par exemple la mémoire pic ou la tâche max) doivent être considérés comme
  bruités.
- **Java 21** : `JAVA_HOME` ambiant valait Java 21.0.13 ; `run.sh` vise Java 17
  par défaut. La comparaison avant/après reste valide (même JVM des deux côtés),
  mais les temps absolus peuvent différer avec Java 17.
- **Mesure globale** : la durée inclut le démarrage JVM, les écritures Parquet et
  la publication PostgreSQL, identiques dans les deux variantes. Les métriques de
  tâches sont agrégées sur tous les stages, pas par stage.
- **Volume** : 301 491 événements. Le gain peut évoluer à 2 M d'événements ; ce
  n'est pas mesuré ici.
- **Mot de passe** : le pipeline reçoit `--db-password` en argument, donc il
  apparaît dans `ps` pendant le run. C'est le placeholder local de `.env` ; à ne
  pas utiliser en production.

## Reproduction

```bash
# depuis la racine du dépôt, sur la branche bench/avant-apres
./bench/run_bench.sh 3
```

Le script :

1. copie `data-pipeline` dans `/tmp/opencode/okit-bench/src` (sans `data/` ni
   `target/`) ;
2. compile la variante « après », puis applique les transformations et compile
   la variante « avant » ;
3. crée la base `okit_analytics_bench` ;
4. lance les 6 runs en alternance et écrit `time.txt`, `pipeline.log`,
   `eventlog/` et `metrics.json` par run ;
5. écrit la synthèse dans `/tmp/opencode/okit-bench/resultats.md`.

Les sorties ne sont pas versionnées : les event logs pèsent jusqu'à 441 Mo par
run pour la variante « avant » (104 Mo pour l'après).
