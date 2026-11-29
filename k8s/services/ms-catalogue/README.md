# Déploiement du microservice Catalogue

Le service écoute sur le port `8082` et utilise la base logique
`okit_catalogue` sur le service PostgreSQL mutualisé `postgres-db`.

## Configuration et secrets

- **ConfigMap `ms-catalogue-config`** : injecte `SERVER_PORT`,
  `SPRING_DATASOURCE_URL` (`jdbc:postgresql://postgres-db:5432/okit_catalogue`),
  `SPRING_JPA_HIBERNATE_DDL_AUTO` et `MANAGEMENT_ENDPOINT_HEALTH_PROBES_ENABLED`.
- **Secret `catalogue-db-credentials`** (provisionné hors Git dans le namespace
  `polytech-dams5-07`) avec les clés :
  - `username` : compte PostgreSQL propriétaire de `okit_catalogue` ;
  - `password` : mot de passe fourni par le gestionnaire de secrets du cluster.
- **Secret de pull `gitlab-registry`** : requis dans le namespace pour tirer
  l'image depuis le registre GitLab.

Le secret, le kubeconfig et les valeurs réelles ne doivent jamais être ajoutés
au dépôt. La base et son propriétaire doivent exister avant le démarrage du
Deployment. Les manifests ne créent ni instance PostgreSQL, ni PVC, ni secret.

## Validation locale

```bash
kubectl kustomize k8s/services/ms-catalogue/
```

## Retour arrière (rollback)

```bash
kubectl -n polytech-dams5-07 rollout undo deploy/ms-catalogue
```
