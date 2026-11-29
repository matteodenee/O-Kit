#!/usr/bin/env bash
#
# Benchmark avant/après du pipeline O-Kit.
#
# Objectif : mesurer l'effet de trois optimisations uniquement :
#   - broadcast() sur les dimensions products/users
#   - Spark AQE (spark.sql.adaptive.enabled)
#   - persist()/unpersist() des DataFrames
#
# La variante « avant » est générée à la volée dans une copie isolée
# ($BENCH_WORK/src) : aucun fichier source du dépôt n'est modifié.
#
# Usage :
#   ./bench/run_bench.sh          # 3 runs par variante (défaut)
#   ./bench/run_bench.sh 1        # 1 run par variante (smoke test)
#
# Tout est surchargeable par l'environnement :
#   BENCH_WORK=/tmp/opencode/okit-bench
#   BENCH_DB_NAME=okit_analytics_bench
#   SHUFFLE_PARTITIONS=200
#
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PIPELINE="$ROOT/data-pipeline"

WORK="${BENCH_WORK:-/tmp/opencode/okit-bench}"
RUNS="${1:-3}"
SRC="$WORK/src"
JARS_DIR="$WORK/jars"
RESULTS_DIR="$WORK/runs"

EVENTS="${EVENTS:-$PIPELINE/data/raw/events.json}"
PRODUCTS="${PRODUCTS:-$PIPELINE/data/raw/products.json}"
USERS="${USERS:-$PIPELINE/data/raw/users.json}"
OUTPUT_ROOT="$WORK/runs"

TOP_N="${TOP_N:-10}"
SESSION_CAP="${SESSION_CAP:-50}"
K="${K:-3}"
SEED="${SEED:-42}"
SHUFFLE_PARTITIONS="${SHUFFLE_PARTITIONS:-200}"

DB_NAME_BENCH="${BENCH_DB_NAME:-okit_analytics_bench}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-okit_user}"
POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-o-kit-postgres-1}"

export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
SBT="${SBT:-sbt}"
SPARK_SUBMIT="${SPARK_SUBMIT:-spark-submit}"

# ---------------------------------------------------------------------------
# Vérifications
# ---------------------------------------------------------------------------

for tool in "$SBT" "$SPARK_SUBMIT" python3 rsync docker; do
  command -v "$tool" >/dev/null 2>&1 || {
    echo "[bench] outil introuvable : $tool" >&2
    exit 1
  }
done
[[ -x "$JAVA_HOME/bin/java" ]] || {
  echo "[bench] JAVA_HOME invalide : $JAVA_HOME" >&2
  exit 1
}
for file in "$EVENTS" "$PRODUCTS" "$USERS"; do
  [[ -f "$file" ]] || {
    echo "[bench] fichier introuvable : $file" >&2
    echo "[bench] lancer d'abord : cd data-pipeline && ./run.sh generate" >&2
    exit 1
  }
done

# Mot de passe lu depuis .env, jamais affiché.
DB_PASSWORD="${OKIT_ANALYTICS_DB_PASSWORD:-}"
if [[ -z "$DB_PASSWORD" ]]; then
  [[ -f "$ROOT/.env" ]] || {
    echo "[bench] .env introuvable et OKIT_ANALYTICS_DB_PASSWORD vide" >&2
    exit 1
  }
  DB_PASSWORD="$(grep -m1 '^USER_DB_PASSWORD=' "$ROOT/.env" | cut -d= -f2-)"
fi
[[ -n "$DB_PASSWORD" ]] || {
  echo "[bench] mot de passe PostgreSQL introuvable" >&2
  exit 1
}

RAW_EVENTS="$(wc -l < "$EVENTS" | tr -d ' ')"
mkdir -p "$WORK" "$JARS_DIR" "$RESULTS_DIR"

echo "[bench] données : $RAW_EVENTS lignes dans $EVENTS"
echo "[bench] runs    : $RUNS par variante (avant, après, avant, après, ...)"
echo "[bench] travail : $WORK"
echo "[bench] java    : $("$JAVA_HOME/bin/java" -version 2>&1 | head -n 1)"

# ---------------------------------------------------------------------------
# Préparation des deux variantes dans une copie isolée
# ---------------------------------------------------------------------------

echo "[bench] copie des sources vers $SRC"
rsync -a --delete \
  --exclude '.git' \
  --exclude 'data' \
  --exclude 'target' \
  --exclude 'project/target' \
  "$PIPELINE"/ "$SRC"/

build_variant() {
  local name="$1"
  ( cd "$SRC" && "$SBT" -batch -error package )
  local jar
  jar="$(ls "$SRC"/target/scala-2.12/okit-data-pipeline_2.12-*.jar | head -n 1)"
  cp "$jar" "$JARS_DIR/$name.jar"
  echo "[bench] jar $name : $JARS_DIR/$name.jar"
}

echo "[bench] build variante après (code actuel)"
build_variant apres

echo "[bench] génération de la variante avant"
python3 - "$SRC/src/main/scala/com/okit/analytics/PipelineJob.scala" <<'PY'
import re
import sys

path = sys.argv[1]
src = open(path, encoding="utf-8").read()


def replace_once(text, old, new, label):
    count = text.count(old)
    if count != 1:
        sys.exit(f"[bench] transformation '{label}' : {count} occurrence(s), attendu 1")
    return text.replace(old, new)


src = replace_once(
    src,
    '.config("spark.sql.adaptive.enabled", "true")',
    '.config("spark.sql.adaptive.enabled", "false")',
    "AQE",
)
src = replace_once(
    src,
    '.json(config.productsPath).cache()',
    '.json(config.productsPath)',
    "cache products",
)
src = replace_once(
    src,
    '.json(config.usersPath).cache()',
    '.json(config.usersPath)',
    "cache users",
)

persist_count = src.count('.persist(StorageLevel.MEMORY_AND_DISK)')
if persist_count != 5:
    sys.exit(f"[bench] persist : {persist_count} occurrence(s), attendu 5")
src = src.replace('.persist(StorageLevel.MEMORY_AND_DISK)', '')

src = replace_once(
    src,
    'broadcast(products.select("product_id", "title", "category").dropDuplicates("product_id"))',
    'products.select("product_id", "title", "category").dropDuplicates("product_id")',
    "broadcast products",
)
src = replace_once(
    src,
    'broadcast(users.select("user_id", "country", "signup_date").dropDuplicates("user_id"))',
    'users.select("user_id", "country", "signup_date").dropDuplicates("user_id")',
    "broadcast users",
)

src, unpersist_count = re.subn(
    r'(?m)^[ \t]*[A-Za-z_][\w.]*\.unpersist\(\)[ \t]*\n', '', src
)
if unpersist_count != 7:
    sys.exit(f"[bench] unpersist : {unpersist_count} ligne(s), attendu 7")

open(path, "w", encoding="utf-8").write(src)
print(
    "[bench] variante avant : AQE=false, 2 broadcast retirés, "
    f"5 persist retirés, {unpersist_count} unpersist retirés",
    file=sys.stderr,
)
PY

echo "[bench] build variante avant"
build_variant avant

echo "[bench] résolution du classpath d'exécution"
SBT_CP="$( cd "$SRC" && "$SBT" -batch -error "export Runtime/fullClasspath" 2>/dev/null | tail -n 1 )"
JARS_CSV="$(printf '%s' "$SBT_CP" \
  | tr ':' '\n' \
  | grep '\.jar$' \
  | grep -v '/scala-library-[^/]*\.jar$' \
  | grep -v 'okit-data-pipeline' \
  | paste -sd, -)"
[[ -n "$JARS_CSV" ]] || {
  echo "[bench] classpath vide" >&2
  exit 1
}

# ---------------------------------------------------------------------------
# Base PostgreSQL dédiée (isolée de okit_reco et okit_analytics)
# ---------------------------------------------------------------------------

echo "[bench] initialisation de la base $DB_NAME_BENCH"
docker exec -i \
  -e PGPASSWORD="$DB_PASSWORD" \
  "$POSTGRES_CONTAINER" \
  psql -v ON_ERROR_STOP=1 \
       -U "$DB_USER" \
       -d postgres \
       -v db_name="$DB_NAME_BENCH" < "$PIPELINE/sql/init.sql" \
  > "$WORK/init-db.log" 2>&1
echo "[bench] base prête"

# ---------------------------------------------------------------------------
# Exécution
# ---------------------------------------------------------------------------

run_one() {
  local variant="$1"
  local index="$2"
  local id="${variant}-${index}"
  local run_dir="$RESULTS_DIR/$id"
  local out_dir="$run_dir/out"
  local event_dir="$run_dir/eventlog"
  local log="$run_dir/pipeline.log"
  local time_file="$run_dir/time.txt"

  rm -rf "$run_dir"
  mkdir -p "$out_dir" "$event_dir"

  echo "[bench] === run $id ==="
  /usr/bin/time -v -o "$time_file" \
    "$SPARK_SUBMIT" \
      --master 'local[*]' \
      --class com.okit.analytics.PipelineJob \
      --jars "$JARS_CSV" \
      --conf spark.sql.shuffle.partitions="$SHUFFLE_PARTITIONS" \
      --conf spark.eventLog.enabled=true \
      --conf spark.eventLog.dir="file://$event_dir" \
      --conf spark.eventLog.compress=false \
      "$JARS_DIR/$variant.jar" \
      --events "$EVENTS" \
      --products "$PRODUCTS" \
      --users "$USERS" \
      --output-dir "$out_dir" \
      --jdbc-url "jdbc:postgresql://$DB_HOST:$DB_PORT/$DB_NAME_BENCH" \
      --db-user "$DB_USER" \
      --db-password "$DB_PASSWORD" \
      --top-n "$TOP_N" \
      --session-cap "$SESSION_CAP" \
      --k "$K" \
      --seed "$SEED" \
      --shuffle-partitions "$SHUFFLE_PARTITIONS" \
    > "$log" 2>&1

  python3 - "$run_dir" "$variant" "$index" > "$run_dir/metrics.json" <<'PY'
import glob
import json
import os
import re
import statistics
import sys

run_dir, variant, index = sys.argv[1], sys.argv[2], int(sys.argv[3])

time_file = os.path.join(run_dir, "time.txt")
log_file = os.path.join(run_dir, "pipeline.log")
event_dir = os.path.join(run_dir, "eventlog")

timing = open(time_file, encoding="utf-8", errors="replace").read()
match = re.search(r"Elapsed \(wall clock\) time \([^)]*\):\s*([0-9:.]+)", timing)
if not match:
    sys.exit(f"[bench] durée introuvable dans {time_file}")
parts = match.group(1).split(":")
if len(parts) == 3:
    hours, minutes, seconds = parts
elif len(parts) == 2:
    hours, minutes, seconds = "0", parts[0], parts[1]
else:
    hours, minutes, seconds = "0", "0", parts[0]
wall_s = int(hours) * 3600 + int(minutes) * 60 + float(seconds)

match = re.search(r"Maximum resident set size \(kbytes\):\s*(\d+)", timing)
max_rss_mb = int(match.group(1)) / 1024 if match else None

read_bytes = 0
write_bytes = 0
peak_exec = 0
durations = []

for path in glob.glob(os.path.join(event_dir, "*")):
    if not os.path.isfile(path):
        continue
    with open(path, encoding="utf-8", errors="replace") as handle:
        for line in handle:
            line = line.strip()
            if not line:
                continue
            try:
                event = json.loads(line)
            except json.JSONDecodeError:
                continue
            if event.get("Event") != "SparkListenerTaskEnd":
                continue
            info = event.get("Task Info") or {}
            reason = (event.get("Task End Reason") or {}).get("Reason")
            if info.get("Failed") or reason != "Success":
                continue
            metrics = event.get("Task Metrics") or {}
            shuffle_read = metrics.get("Shuffle Read Metrics") or {}
            shuffle_write = metrics.get("Shuffle Write Metrics") or {}
            read_bytes += shuffle_read.get("Remote Bytes Read", 0) + shuffle_read.get(
                "Local Bytes Read", 0
            )
            write_bytes += shuffle_write.get("Shuffle Bytes Written", 0)
            peak_exec = max(peak_exec, metrics.get("Peak Execution Memory", 0))
            launch = info.get("Launch Time", 0)
            finish = info.get("Finish Time", 0)
            if finish >= launch:
                durations.append((finish - launch) / 1000.0)

log = open(log_file, encoding="utf-8", errors="replace").read()
match = re.search(
    r"Profils:\s*(\d+)\s+utilisateurs,\s*silhouette=([0-9.]+|n/a)", log
)
profiles = int(match.group(1)) if match else None
silhouette = match.group(2) if match else None
match = re.search(
    r"Recommandations:\s*(\d+)\s+similarités,\s*(\d+)\s+produits populaires", log
)
similarities = int(match.group(1)) if match else None
top_products = int(match.group(2)) if match else None

result = {
    "id": f"{variant}-{index}",
    "variant": variant,
    "run": index,
    "wall_s": round(wall_s, 3),
    "max_rss_mb": round(max_rss_mb, 1) if max_rss_mb is not None else None,
    "shuffle_read_mb": round(read_bytes / 1048576, 1),
    "shuffle_write_mb": round(write_bytes / 1048576, 1),
    "peak_exec_mb": round(peak_exec / 1048576, 1),
    "task_max_s": round(max(durations), 3) if durations else None,
    "task_median_s": round(statistics.median(durations), 3) if durations else None,
    "tasks": len(durations),
    "profiles": profiles,
    "similarities": similarities,
    "top_products": top_products,
    "silhouette": silhouette,
}
print(json.dumps(result, ensure_ascii=False))
PY

  echo "[bench] === fin $id ==="
}

# Repartir d'un répertoire propre : sinon un ancien run -2/-3 d'une exécution
# précédente polluerait la synthèse.
rm -rf "$RESULTS_DIR"
mkdir -p "$RESULTS_DIR"

for index in $(seq 1 "$RUNS"); do
  run_one avant "$index"
  run_one apres "$index"
done

# ---------------------------------------------------------------------------
# Synthèse : médianes, gains, contrôle d'identité des sorties
# ---------------------------------------------------------------------------

python3 - "$RESULTS_DIR" "$WORK" "$RAW_EVENTS" "$RUNS" <<'PY'
import glob
import json
import os
import statistics
import sys

results_dir, work, raw_events, runs = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
rows = [
    json.load(open(path, encoding="utf-8"))
    for path in sorted(glob.glob(os.path.join(results_dir, "*", "metrics.json")))
]
if not rows:
    sys.exit("[bench] aucun résultat")

metrics = [
    ("wall_s", "Durée murale (s)"),
    ("max_rss_mb", "Mémoire pic driver (Mo)"),
    ("shuffle_read_mb", "Shuffle read (Mo)"),
    ("shuffle_write_mb", "Shuffle write (Mo)"),
    ("peak_exec_mb", "Mémoire d'exécution pic (Mo)"),
    ("task_max_s", "Tâche la plus longue (s)"),
    ("task_median_s", "Tâche médiane (s)"),
    ("tasks", "Nombre de tâches"),
    ("profiles", "Profils produits"),
    ("similarities", "Similarités produites"),
    ("top_products", "Lignes de tops"),
]

def median(rows, key):
    values = [row[key] for row in rows if row.get(key) is not None]
    return statistics.median(values) if values else None

summary = {}
for variant in ("avant", "apres"):
    subset = [row for row in rows if row["variant"] == variant]
    summary[variant] = {key: median(subset, key) for key, _ in metrics}

lines = []
lines.append(f"Données : {raw_events} lignes, {runs} run(s) par variante.")
lines.append("")
lines.append("| Métrique | Avant (médiane) | Après (médiane) | Gain |")
lines.append("|---|---:|---:|---:|")
for key, label in metrics:
    before = summary["avant"][key]
    after = summary["apres"][key]
    if before is None or after is None:
        gain = "n/a"
    elif key in ("profiles", "similarities", "top_products"):
        gain = "identique" if before == after else "DIFFÉRENT"
    elif before == 0:
        gain = "n/a"
    else:
        gain = f"{(before - after) / before * 100:+.1f} %"
    lines.append(
        f"| {label} | {before if before is not None else 'n/a'} "
        f"| {after if after is not None else 'n/a'} | {gain} |"
    )

lines.append("")
lines.append("Silhouette par run :")
for row in rows:
    lines.append(
        f"- {row['id']} : {row['silhouette']} "
        f"(profils={row['profiles']}, similarités={row['similarities']})"
    )

# Contrôle d'identité du rapport analytique (hors generated_at).
reports = {
    variant: os.path.join(results_dir, f"{variant}-1", "out", "gold", "analytics", "report.json")
    for variant in ("avant", "apres")
}
if all(os.path.isfile(path) for path in reports.values()):
    payloads = {}
    for variant, path in reports.items():
        payload = json.load(open(path, encoding="utf-8"))
        payload.pop("generated_at", None)
        payloads[variant] = payload
    identical = payloads["avant"] == payloads["apres"]
    lines.append("")
    lines.append(
        "Rapport analytique (hors `generated_at`) : "
        + ("IDENTIQUE" if identical else "DIFFÉRENT")
    )
    if not identical:
        def flatten(value, prefix=""):
            if isinstance(value, dict):
                out = {}
                for key, item in value.items():
                    out.update(flatten(item, f"{prefix}.{key}" if prefix else key))
                return out
            if isinstance(value, list):
                return {prefix: json.dumps(value, sort_keys=True)}
            return {prefix: value}

        flat_before = flatten(payloads["avant"])
        flat_after = flatten(payloads["apres"])
        for key in sorted(set(flat_before) | set(flat_after)):
            if flat_before.get(key) != flat_after.get(key):
                lines.append(
                    f"- écart {key} : avant={flat_before.get(key)} "
                    f"après={flat_after.get(key)}"
                )
else:
    lines.append("")
    lines.append("Rapport analytique : fichiers introuvables")

report = "\n".join(lines) + "\n"
open(os.path.join(work, "resultats.md"), "w", encoding="utf-8").write(report)
open(os.path.join(work, "metrics.json"), "w", encoding="utf-8").write(
    json.dumps(rows, indent=2, ensure_ascii=False) + "\n"
)
print(report)
PY

echo "[bench] résultats bruts : $RESULTS_DIR"
echo "[bench] synthèse        : $WORK/resultats.md"
