#!/bin/sh

set -eu

NAMESPACE=${NAMESPACE:-polytech-dams5-07}
SECRET_NAME=${SECRET_NAME:-keycloak-secrets}
SECRET_KEY=${SECRET_KEY:-ms-commande-client-secret}

encoded_secret=$(kubectl -n "$NAMESPACE" get secret "$SECRET_NAME" \
  -o "go-template={{ index .data \"$SECRET_KEY\" }}")
if [ -z "$encoded_secret" ]; then
  echo "Secret $SECRET_NAME is missing key $SECRET_KEY." >&2
  exit 1
fi

# Le secret est transmis au pod par stdin et n'apparaît ni dans les arguments de
# processus ni dans les logs. kcadm effectue un vrai grant client_credentials ;
# le JWT reste dans le pod et seul le résultat du contrôle est affiché.
printf '%s\n' "$encoded_secret" | kubectl -n "$NAMESPACE" exec -i deployment/keycloak -- sh -c '
  set -eu

  IFS= read -r encoded_secret
  client_secret=$(printf "%s" "$encoded_secret" | base64 -d)
  kcadm=/opt/keycloak/bin/kcadm.sh
  config=$(mktemp /tmp/okit-service-auth.XXXXXX)

  cleanup() {
    rm -f "$config"
  }
  trap cleanup EXIT

  "$kcadm" config credentials \
    --server http://127.0.0.1:8080 \
    --realm okit \
    --client ms-commande \
    --secret "$client_secret" \
    --config "$config" >/dev/null

  token=$(sed -n '\''s/^[[:space:]]*"token"[[:space:]]*:[[:space:]]*"\([^"]*\)".*/\1/p'\'' "$config")
  if [ -z "$token" ]; then
    echo "OAuth2 access token is missing from the temporary kcadm configuration." >&2
    exit 1
  fi
  payload=$(printf "%s" "$token" | cut -d. -f2 | tr "_-" "/+")
  case $((${#payload} % 4)) in
    2) payload="${payload}==" ;;
    3) payload="${payload}=" ;;
  esac

  if ! printf "%s" "$payload" | base64 -d 2>/dev/null | \
    grep -Eq '"realm_access"[^}]*"roles"[^]]*"SVC_COMMANDE"'; then
    echo "OAuth2 token is missing realm role SVC_COMMANDE." >&2
    exit 1
  fi
'

echo "ms-commande OAuth2 service authentication is valid."
