#!/usr/bin/env bash
#
# Exporte les produits ACTIF de ms-catalogue au format CSV attendu par
# DataGenerator --products-source.
#
# Colonnes : product_id,title,category,price
#
# Variables d'environnement :
#   POSTGRES_CONTAINER        conteneur PostgreSQL (défaut: o-kit-postgres-1)
#   CATALOGUE_DB_NAME         base catalogue (défaut: okit_catalogue)
#   CATALOGUE_DB_USERNAME     rôle catalogue (défaut: okit_catalogue)
#   CATALOGUE_DB_PASSWORD     mot de passe catalogue (obligatoire, aucun défaut)
#   OUTPUT                    fichier de sortie (défaut: data/raw/catalogue.csv)
#
# Exemple :
#   read -rsp 'Mot de passe okit_catalogue : ' CATALOGUE_DB_PASSWORD; echo
#   export CATALOGUE_DB_PASSWORD
#   ./export-catalogue.sh
#   unset CATALOGUE_DB_PASSWORD
#
set -euo pipefail

POSTGRES_CONTAINER="${POSTGRES_CONTAINER:-o-kit-postgres-1}"
CATALOGUE_DB_NAME="${CATALOGUE_DB_NAME:-okit_catalogue}"
CATALOGUE_DB_USERNAME="${CATALOGUE_DB_USERNAME:-okit_catalogue}"
OUTPUT="${1:-${OUTPUT:-data/raw/catalogue.csv}}"

if [[ -z "${CATALOGUE_DB_PASSWORD:-}" ]]; then
  echo "[export-catalogue] CATALOGUE_DB_PASSWORD manquant." >&2
  echo "[export-catalogue] Utiliser read -s puis exporter la variable." >&2
  exit 1
fi

command -v docker >/dev/null 2>&1 || {
  echo "[export-catalogue] docker introuvable." >&2
  exit 1
}

if [[ "$(docker inspect -f '{{.State.Running}}' "$POSTGRES_CONTAINER" 2>/dev/null || true)" != "true" ]]; then
  echo "[export-catalogue] Conteneur $POSTGRES_CONTAINER non démarré." >&2
  exit 1
fi

output_dir="$(dirname "$OUTPUT")"
mkdir -p "$output_dir"
tmp="$(mktemp "${output_dir}/.catalogue.XXXXXX.csv")"
trap 'rm -f "$tmp"' EXIT

echo "[export-catalogue] Export des produits ACTIF depuis $CATALOGUE_DB_NAME"

docker exec -i \
  -e PGPASSWORD="$CATALOGUE_DB_PASSWORD" \
  "$POSTGRES_CONTAINER" \
  psql -v ON_ERROR_STOP=1 \
       -U "$CATALOGUE_DB_USERNAME" \
       -d "$CATALOGUE_DB_NAME" \
       -c "COPY (
             SELECT p.id_produit AS product_id,
                    p.titre      AS title,
                    COALESCE(m.nom_marque, 'Divers') AS category,
                    p.prix_de_base AS price
             FROM produit p
             LEFT JOIN marque m ON m.id_marque = p.id_marque
             WHERE p.statut = 'ACTIF'
               AND p.prix_de_base > 0
             ORDER BY p.id_produit
           ) TO STDOUT WITH (FORMAT csv, HEADER true)" > "$tmp"

header="$(head -n 1 "$tmp")"
expected="product_id,title,category,price"
if [[ "$header" != "$expected" ]]; then
  echo "[export-catalogue] En-tête inattendu : $header" >&2
  exit 1
fi

rows=$(( $(wc -l < "$tmp") - 1 ))
if (( rows <= 0 )); then
  echo "[export-catalogue] Aucun produit ACTIF exporté." >&2
  exit 1
fi

mv "$tmp" "$OUTPUT"
trap - EXIT

echo "[export-catalogue] $rows produits exportés vers $OUTPUT"
echo "[export-catalogue] Régénérer avec :"
echo "  PRODUCTS_SOURCE=$OUTPUT HERO_PRODUCT_ID=<id> DB_NAME=okit_reco ./run.sh generate"
echo "  DB_NAME=okit_reco ./run.sh pipeline"
