#!/usr/bin/env bash
#
# O-Kit — pipeline analytique.
#
# Commandes :
#   ./run.sh init-db           Crée la base okit_analytics et ses tables
#   ./run.sh generate          Génère le jeu de données synthétique (JSONL)
#   ./run.sh pipeline          Compile puis exécute le pipeline Spark -> PostgreSQL
#   ./run.sh all               generate + pipeline
#   ./run.sh test              Exécute les tests ScalaTest
#
# Tout est surchargeable par variable d'environnement ou par arguments
# supplémentaires transmis à l'étape concernée, par exemple :
#   NUM_EVENTS=50000 ./run.sh generate
#   ./run.sh pipeline --top-n 20 --k 4
#
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

# ---------------------------------------------------------------------------
# Outils
# ---------------------------------------------------------------------------

export JAVA_HOME="${JAVA_HOME:-/usr/lib/jvm/java-17-openjdk-amd64}"
SBT="${SBT:-sbt}"
SPARK_SUBMIT="${SPARK_SUBMIT:-spark-submit}"

if [[ ! -x "$JAVA_HOME/bin/java" ]]; then
  echo "[run.sh] JAVA_HOME invalide : $JAVA_HOME" >&2
  exit 1
fi

command -v "$SBT" >/dev/null 2>&1 || {
  echo "[run.sh] sbt introuvable (définir SBT=/chemin/vers/sbt)" >&2
  exit 1
}

# ---------------------------------------------------------------------------
# Paramètres (surchargables par l'environnement)
# ---------------------------------------------------------------------------

RAW_DIR="${RAW_DIR:-data/raw}"
OUTPUT_DIR="${OUTPUT_DIR:-data}"

EVENTS="${EVENTS:-$RAW_DIR/events.json}"
PRODUCTS="${PRODUCTS:-$RAW_DIR/products.json}"
USERS="${USERS:-$RAW_DIR/users.json}"

NUM_EVENTS="${NUM_EVENTS:-300000}"
NUM_USERS="${NUM_USERS:-}"
NUM_PRODUCTS="${NUM_PRODUCTS:-200}"
SEED="${SEED:-42}"
DAYS="${DAYS:-30}"
END_DATE="${END_DATE:-}"
PRODUCTS_SOURCE="${PRODUCTS_SOURCE:-}"
HERO_PRODUCT_ID="${HERO_PRODUCT_ID:-p0001}"
NON_BUYER_RATIO="${NON_BUYER_RATIO:-0.2}"

TOP_N="${TOP_N:-10}"
SESSION_CAP="${SESSION_CAP:-50}"
K="${K:-3}"
SHUFFLE_PARTITIONS="${SHUFFLE_PARTITIONS:-200}"

SPARK_MASTER="${SPARK_MASTER:-local[*]}"

DB_NAME="${DB_NAME:-okit_analytics}"
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_ADMIN_USER="${DB_ADMIN_USER:-okit_user}"
JDBC_URL="${OKIT_ANALYTICS_JDBC_URL:-jdbc:postgresql://$DB_HOST:$DB_PORT/$DB_NAME}"
DB_USER="${OKIT_ANALYTICS_DB_USER:-${USER_DB_USERNAME:-okit_user}}"
DB_PASSWORD="${OKIT_ANALYTICS_DB_PASSWORD:-${USER_DB_PASSWORD:-}}"

POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-o-kit-postgres-1}"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

usage() {
  sed -n '2,16p' "$0" | sed 's/^# \{0,1\}//'
}

runtime_classpath() {
  "$SBT" -batch -error "export Runtime/fullClasspath" 2>/dev/null | tail -n 1
}

dependency_jars() {
  runtime_classpath \
    | tr ':' '\n' \
    | grep '\.jar$' \
    | grep -v '/scala-library-[^/]*\.jar$' \
    | paste -sd, -
}

require_file() {
  if [[ ! -f "$1" ]]; then
    echo "[run.sh] Fichier introuvable : $1" >&2
    echo "[run.sh] Lancer d'abord : ./run.sh generate" >&2
    exit 1
  fi
}

# ---------------------------------------------------------------------------
# Commandes
# ---------------------------------------------------------------------------

cmd_init_db() {
  command -v docker >/dev/null 2>&1 || {
    echo "[run.sh] docker introuvable" >&2
    exit 1
  }

  echo "[run.sh] Initialisation de la base '$DB_NAME' via $POSTGRES_CONTAINER"
  docker exec -i \
    -e PGPASSWORD="$DB_PASSWORD" \
    "$POSTGRES_CONTAINER" \
    psql -v ON_ERROR_STOP=1 \
         -U "$DB_ADMIN_USER" \
         -d postgres \
         -v db_name="$DB_NAME" < sql/init.sql
  echo "[run.sh] Base prête : $DB_NAME"
}

cmd_generate() {
  local args=(
    --output-dir "$RAW_DIR"
    --num-events "$NUM_EVENTS"
    --num-products "$NUM_PRODUCTS"
    --seed "$SEED"
    --days "$DAYS"
    --hero-product-id "$HERO_PRODUCT_ID"
    --non-buyer-ratio "$NON_BUYER_RATIO"
  )
  [[ -n "$NUM_USERS" ]] && args+=(--num-users "$NUM_USERS")
  [[ -n "$END_DATE" ]] && args+=(--end-date "$END_DATE")
  [[ -n "$PRODUCTS_SOURCE" ]] && args+=(--products-source "$PRODUCTS_SOURCE")

  echo "[run.sh] Génération : $NUM_EVENTS événements -> $RAW_DIR"
  "$SBT" -batch -error compile
  java -cp "$(runtime_classpath)" com.okit.analytics.DataGenerator "${args[@]}" "$@"
  echo "[run.sh] Données générées : $EVENTS"
}

cmd_pipeline() {
  require_file "$EVENTS"
  require_file "$PRODUCTS"
  require_file "$USERS"

  echo "[run.sh] Compilation + packaging"
  "$SBT" -batch -error package

  local jar
  jar="$(ls target/scala-2.12/okit-data-pipeline_2.12-*.jar 2>/dev/null | head -n 1 || true)"
  if [[ -z "$jar" ]]; then
    echo "[run.sh] Jar applicatif introuvable après sbt package" >&2
    exit 1
  fi

  local jars
  jars="$(dependency_jars)"

  echo "[run.sh] Exécution Spark ($SPARK_MASTER) -> $JDBC_URL"
  "$SPARK_SUBMIT" \
    --master "$SPARK_MASTER" \
    --class com.okit.analytics.PipelineJob \
    --jars "$jars" \
    --conf spark.sql.shuffle.partitions="$SHUFFLE_PARTITIONS" \
    "$jar" \
    --events "$EVENTS" \
    --products "$PRODUCTS" \
    --users "$USERS" \
    --output-dir "$OUTPUT_DIR" \
    --jdbc-url "$JDBC_URL" \
    --db-user "$DB_USER" \
    --db-password "$DB_PASSWORD" \
    --top-n "$TOP_N" \
    --session-cap "$SESSION_CAP" \
    --k "$K" \
    --seed "$SEED" \
    "$@"
}

cmd_test() {
  echo "[run.sh] Tests ScalaTest"
  "$SBT" -batch test
}

cmd_all() {
  cmd_generate
  cmd_pipeline "$@"
}

# ---------------------------------------------------------------------------
# Dispatch
# ---------------------------------------------------------------------------

command="${1:-help}"
shift || true

case "$command" in
  init-db)  cmd_init_db "$@" ;;
  generate) cmd_generate "$@" ;;
  pipeline) cmd_pipeline "$@" ;;
  all)      cmd_all "$@" ;;
  test)     cmd_test "$@" ;;
  help|-h|--help) usage ;;
  *)
    echo "[run.sh] Commande inconnue : $command" >&2
    usage >&2
    exit 1
    ;;
esac
