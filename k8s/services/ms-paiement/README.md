# Déploiement Kubernetes — ms-paiement

Manifests du microservice Paiement (namespace `polytech-dams5-07`), même structure
que ms-commande : ConfigMap pour le non-sensible, Secret pour les valeurs sensibles,
image taggée par SHA de commit (le tag `latest` est interdit).

```bash
kubectl apply -k k8s/services/ms-paiement/
```

## Secret à créer dans le cluster (jamais versionné)

Le déploiement référence les **5 clés** du Secret `ms-paiement-secrets` (toutes
obligatoires, sinon le pod ne démarre pas) :

```bash
kubectl -n polytech-dams5-07 create secret generic ms-paiement-secrets \
  --from-literal=database-password=<mot_de_passe_db> \
  --from-literal=rabbitmq-password=<mot_de_passe_rabbitmq> \
  --from-literal=stripe-api-key=<sk_test_...> \
  --from-literal=stripe-publishable-key=<pk_test_...> \
  --from-literal=stripe-webhook-secret=<whsec_...>
```

## Dépendances dans le cluster

- base logique `okit_paiement` sur l'instance `postgres-db`
- broker `rabbitmq` (service `rabbitmq`, port 5672) — déployé via `infra/kubernetes/rabbitmq/`
- Keycloak (service `keycloak`) pour la validation des JWT
- Secret `gitlab-registry` (imagePullSecret) pour tirer l'image du registry GitLab

## Observabilité

Métriques exposées sur `/actuator/prometheus`, collectées par le `ServiceMonitor`.
