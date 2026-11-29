# ms-recommandation sur Kubernetes

Recommandations produits en lecture seule sur la base `okit_reco`. Le service
est interne (ClusterIP) et exposé par l'API Gateway via
`RECOMMANDATION_SERVICE_URL=http://ms-recommandation:8086`.

| Ressource | Nom | Détail |
| :--- | :--- | :--- |
| Deployment | `ms-recommandation` | 1 réplica, non-root (uid 10001), FS en lecture seule |
| Service | `ms-recommandation` | ClusterIP, port `8086` nommé `http` |
| ConfigMap | `ms-recommandation-config` | port, URL et rôle de la base |
| Secret (hors Git) | `ms-recommandation-secrets` | `database-password` |
| ServiceMonitor | `ms-recommandation` | `/actuator/prometheus` toutes les 30 s |

Ressources : 100m / 256Mi demandés, 500m / 512Mi max.

## Sécurité

- Service `ClusterIP` uniquement : aucun accès public direct.
- Aucune authentification propre : la règle existante `/api/** →
  authenticated` de l'API Gateway protège toutes les requêtes.
- Aucun accès Keycloak nécessaire.
- Le rôle PostgreSQL `okit_reco_ro` ne dispose que de `SELECT` sur les tables
  finales ; le service ne crée ni table ni index.

## Dépendances

- **PostgreSQL mutualisé `postgres-db`** : base `okit_reco`, rôle
  `okit_reco_ro`.
- **Pipeline Spark** : remplit `reco_user_profiles`, `reco_item_similarities`
  et `reco_segment_top_products`. Le schéma est créé par
  `data-pipeline/sql/init-reco.sql`, jamais par le service.

## Prérequis à faire une seule fois

Commandes à exécuter dans le namespace `polytech-dams5-07` (adapter
`deploy/postgres-db` et l'utilisateur admin à l'instance réelle).

### 1. Rôle et base de données

Le script est rejouable et crée la base, le rôle, les tables finales, les
tables de staging, les index et les droits `SELECT`. Le mot de passe est saisi
sans écho et passé comme variable psql ; aucune valeur n'est affichée.

```bash
export NS=polytech-dams5-07
read -rsp 'Mot de passe okit_reco_ro (cluster) : ' RECO_DB_PASSWORD; echo

kubectl -n "$NS" exec -i deploy/postgres-db -- \
  psql -U postgres -v ON_ERROR_STOP=1 \
  -v reco_password="$RECO_DB_PASSWORD" -f - \
  < data-pipeline/sql/init-reco.sql

unset RECO_DB_PASSWORD
```

### 2. Secret Kubernetes

```bash
export NS=polytech-dams5-07
read -rsp 'Mot de passe okit_reco_ro (cluster) : ' RECO_DB_PASSWORD; echo

kubectl -n "$NS" create secret generic ms-recommandation-secrets \
  --from-literal=database-password="$RECO_DB_PASSWORD"

unset RECO_DB_PASSWORD
```

Le Secret n'est jamais versionné. Pour une rotation, relancer la commande avec
`--dry-run=client -o yaml | kubectl apply -f -` et mettre à jour le rôle avec
le script SQL.

### 3. Secret de pull

`gitlab-registry` doit déjà exister dans le namespace (utilisé par les autres
services).

## Charger les tables `reco_*` dans le cluster

Le pipeline tourne hors du cluster. Après avoir rempli `okit_reco` en local,
copier uniquement les données par port-forward, sans recréer le schéma.

**Terminal 1** :

```bash
export NS=polytech-dams5-07
kubectl -n "$NS" port-forward deploy/postgres-db 15432:5432
```

**Terminal 2**, export des données locales :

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

Puis remplacement des données du cluster (utilisateur propriétaire du
schéma, ici `postgres`). Les mots de passe sont saisis sans écho :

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

Contrôle rapide :

```bash
read -rsp 'Mot de passe okit_reco_ro (cluster) : ' RECO_DB_PASSWORD; echo

PGPASSWORD="$RECO_DB_PASSWORD" psql \
  -h 127.0.0.1 -p 15432 -U okit_reco_ro -d okit_reco \
  -c 'SELECT count(*) FROM reco_item_similarities;'

unset RECO_DB_PASSWORD
```

Aucune valeur de mot de passe n'est affichée ni versionnée.

## Construire et publier l'image

Tag immuable = SHA court du commit (le tag `latest` est interdit) :

```bash
TAG="$(git rev-parse --short HEAD)"
docker build --pull -t registry.gitlab.com/iwa-group2/o-kit/ms-recommandation:$TAG backend/ms-recommandation
docker push registry.gitlab.com/iwa-group2/o-kit/ms-recommandation:$TAG
```

La CI le fait automatiquement sur `main` ; le tag n'est jamais commité
(`newTag: replace-me` dans Git).

## Déployer

```bash
TAG="$(git rev-parse --short HEAD)"
kubectl kustomize k8s/services/ms-recommandation | sed "s/replace-me/$TAG/" > /tmp/ms-recommandation.yaml
kubectl apply --dry-run=server -f /tmp/ms-recommandation.yaml
kubectl diff -f /tmp/ms-recommandation.yaml
kubectl apply -f /tmp/ms-recommandation.yaml
kubectl -n polytech-dams5-07 rollout status deploy/ms-recommandation --timeout=5m
```

Puis redéployer la gateway pour qu'elle prenne
`RECOMMANDATION_SERVICE_URL` :

```bash
kubectl apply -k infra/kubernetes/gateway
kubectl -n polytech-dams5-07 rollout restart deploy/api-gateway
```

## Vérifications

```bash
export NS=polytech-dams5-07
kubectl -n "$NS" logs deploy/ms-recommandation | grep -i started
kubectl -n "$NS" get pods -l app.kubernetes.io/name=ms-recommandation
```

Requête interne, sans exposer le service :

```bash
kubectl -n "$NS" port-forward deploy/ms-recommandation 18086:8086
curl -s 'http://localhost:18086/api/v1/recommendations?productId=1&limit=3'
```

La cible `ms-recommandation` doit être `UP` dans Prometheus. Via la gateway,
un JWT valide renvoie `200` ; sans JWT, `401`.

## Retour arrière

```bash
kubectl -n polytech-dams5-07 rollout undo deploy/ms-recommandation
```

Ou `kubectl delete -k k8s/services/ms-recommandation` pour retirer le service.
Ne jamais supprimer la base `okit_reco`.

## Comment les produits recommandés sont choisis

Les recommandations sont calculées en amont par le pipeline Spark, puis
simplement lues par l'API au moment où l'utilisateur ouvre une fiche produit.
`ms-recommandation` ne lance jamais de calcul.

### Calcul (Spark, en batch)

1. **Co-occurrence par session** : deux produits sont liés lorsqu'ils
   apparaissent dans la même session (vus, ajoutés au panier ou achetés).
2. **Pondération par l'action** : un achat compte 5, un ajout au panier 3 et
   une vue 1. Deux produits achetés ensemble sont donc plus fortement liés que
   deux produits simplement consultés.
3. **Classement** : pour chaque produit source, les 10 produits les mieux
   classés sont conservés (`rank` de 1 à 10), le produit source étant exclu.
4. **Segments** : les utilisateurs sont répartis en 4 segments par KMeans sur
   leur récence, leur fréquence et leur montant d'achats (RFM). Les
   similarités sont calculées par segment, plus une version générique
   (`segment = -1`) tous segments confondus.
5. **Produits populaires** : une table distincte garde les 10 produits les
   plus populaires par segment et au global. Elle sert de repli.

Résultat dans PostgreSQL (`okit_reco`) : `reco_item_similarities`,
`reco_segment_top_products` et `reco_user_profiles`.

### Sélection au clic (API)

`GET /api/v1/recommendations?productId={id}&limit={n}` :

1. lit les similarités du produit pour `segment = -1`, triées par rang ;
2. si la liste est plus courte que `limit`, la complète avec les produits
   populaires globaux, sans doublon et sans le produit consulté ;
3. renumérote les rangs de 1 à N ;
4. renvoie `strategy = generic_item` dès qu'une similarité existe, et
   `segment_fallback` lorsque le produit n'en a aucune (par exemple un
   produit inconnu).

L'API renvoie au plus 10 résultats (10 voisins par produit, 10 populaires par
segment). Elle ne renvoie que des identifiants, des scores et des rangs : le
front récupère ensuite les fiches produit auprès du catalogue.

### Limites actuelles

- **Pas de personnalisation** : seuls les résultats génériques sont servis.
  Les identifiants utilisateur du pipeline sont pseudonymisés et ne
  correspondent pas aux comptes Keycloak.
- **Données synthétiques** : les événements viennent d'un générateur, pas
  d'usages réels. L'application n'émet pas encore de clickstream.
- **Aucun critère de contenu** : la catégorie, la marque et le prix ne sont
  pas utilisés, uniquement la co-occurrence.
- **Disponibilité non filtrée** : un produit retiré peut être recommandé ; le
  front ignore les produits introuvables.
- **Score indicatif** : il sert à ordonner les résultats, ce n'est pas une
  probabilité et il peut dépasser 1.