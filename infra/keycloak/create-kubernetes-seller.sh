#!/bin/sh
# Crée un compte vendeur (rôle SELLER direct, sans BUYER) dans le Keycloak du
# cluster Kubernetes. Pendant de create-local-seller.sh, qui ne touche que le
# Keycloak de docker compose.
#
# Prérequis : kubectl configuré sur le cluster (kubeconfig dams5-07.yaml).
# Les identifiants admin sont ceux du pod (KC_BOOTSTRAP_ADMIN_*), lus dans le
# conteneur : ils ne transitent jamais par ce poste. Le mot de passe du vendeur
# est envoyé par l'entrée standard, jamais en argument de commande.

set -eu

: "${SELLER_EMAIL:?Define SELLER_EMAIL in the environment}"
: "${SELLER_TEMPORARY_PASSWORD:?Define SELLER_TEMPORARY_PASSWORD in the environment}"

NAMESPACE=${NAMESPACE:-polytech-dams5-07}
SELLER_FIRST_NAME=${SELLER_FIRST_NAME:-}
SELLER_LAST_NAME=${SELLER_LAST_NAME:-}
SELLER_PASSWORD_TEMPORARY=${SELLER_PASSWORD_TEMPORARY:-true}

case "$SELLER_EMAIL" in
  *@*) ;;
  *)
    echo 'SELLER_EMAIL must be an email address.' >&2
    exit 1
    ;;
esac

case "$SELLER_PASSWORD_TEMPORARY" in
  true|false) ;;
  *)
    echo 'SELLER_PASSWORD_TEMPORARY must be true or false.' >&2
    exit 1
    ;;
esac

for value in "$SELLER_EMAIL" "$SELLER_TEMPORARY_PASSWORD" "$SELLER_FIRST_NAME" "$SELLER_LAST_NAME"; do
  case "$value" in
    *'
'*)
      echo 'Values must not contain line breaks.' >&2
      exit 1
      ;;
  esac
done

# Script exécuté dans le pod Keycloak. Les valeurs arrivent ligne par ligne sur stdin.
REMOTE_SCRIPT=$(cat <<'KEYCLOAK_SCRIPT'
set -eu
IFS= read -r OKIT_SELLER_EMAIL
IFS= read -r OKIT_SELLER_PASSWORD
IFS= read -r OKIT_SELLER_FIRST_NAME
IFS= read -r OKIT_SELLER_LAST_NAME
IFS= read -r OKIT_SELLER_PASSWORD_TEMPORARY

KCADM=/opt/keycloak/bin/kcadm.sh
CONFIG=$(mktemp /tmp/kcadm-config.XXXXXX)
REALM=okit
CREATED_USER_ID=

cleanup() {
  status=$?
  if [ "$status" -ne 0 ] && [ -n "$CREATED_USER_ID" ]; then
    "$KCADM" delete "users/$CREATED_USER_ID" --config "$CONFIG" -r "$REALM" >/dev/null 2>&1 || true
  fi
  rm -f "$CONFIG"
  exit "$status"
}
trap cleanup EXIT

"$KCADM" config credentials \
  --config "$CONFIG" \
  --server http://127.0.0.1:8080 \
  --realm master \
  --user "$KC_BOOTSTRAP_ADMIN_USERNAME" \
  --password "$KC_BOOTSTRAP_ADMIN_PASSWORD" >/dev/null

existing_user_id=$("$KCADM" get users --config "$CONFIG" -r "$REALM" \
  -q "username=$OKIT_SELLER_EMAIL" -q exact=true --fields id --format csv --noquotes)
if [ -n "$existing_user_id" ]; then
  echo "A Keycloak account already exists for $OKIT_SELLER_EMAIL." >&2
  exit 1
fi

CREATED_USER_ID=$("$KCADM" create users --config "$CONFIG" -r "$REALM" \
  -s "username=$OKIT_SELLER_EMAIL" \
  -s "email=$OKIT_SELLER_EMAIL" \
  -s "firstName=$OKIT_SELLER_FIRST_NAME" \
  -s "lastName=$OKIT_SELLER_LAST_NAME" \
  -s enabled=true \
  -s emailVerified=false \
  -i)

if [ "$OKIT_SELLER_PASSWORD_TEMPORARY" = true ]; then
  "$KCADM" set-password --config "$CONFIG" -r "$REALM" \
    --userid "$CREATED_USER_ID" \
    --new-password "$OKIT_SELLER_PASSWORD" \
    --temporary >/dev/null
else
  "$KCADM" set-password --config "$CONFIG" -r "$REALM" \
    --userid "$CREATED_USER_ID" \
    --new-password "$OKIT_SELLER_PASSWORD" >/dev/null
fi

if "$KCADM" get-roles --config "$CONFIG" -r "$REALM" --uid "$CREATED_USER_ID" \
  --fields name --format csv --noquotes | grep -Fx BUYER >/dev/null; then
  "$KCADM" remove-roles --config "$CONFIG" -r "$REALM" \
    --uid "$CREATED_USER_ID" --rolename BUYER >/dev/null
fi

"$KCADM" add-roles --config "$CONFIG" -r "$REALM" \
  --uid "$CREATED_USER_ID" --rolename SELLER >/dev/null

direct_roles=$("$KCADM" get-roles --config "$CONFIG" -r "$REALM" --uid "$CREATED_USER_ID" \
  --fields name --format csv --noquotes)
printf '%s\n' "$direct_roles" | grep -Fx SELLER >/dev/null
if printf '%s\n' "$direct_roles" | grep -Fx BUYER >/dev/null; then
  echo 'The seller account still has BUYER directly assigned after provisioning.' >&2
  exit 1
fi

CREATED_USER_ID=
echo "Seller account created in the cluster for $OKIT_SELLER_EMAIL with SELLER directly assigned."
KEYCLOAK_SCRIPT
)

printf '%s\n%s\n%s\n%s\n%s\n' \
  "$SELLER_EMAIL" \
  "$SELLER_TEMPORARY_PASSWORD" \
  "$SELLER_FIRST_NAME" \
  "$SELLER_LAST_NAME" \
  "$SELLER_PASSWORD_TEMPORARY" | \
  kubectl -n "$NAMESPACE" exec -i deployment/keycloak -c keycloak -- sh -c "$REMOTE_SCRIPT"
