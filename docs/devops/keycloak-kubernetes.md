# Déploiement Kubernetes de Keycloak

## Périmètre

Le socle `infra/keycloak` déploie :

- Keycloak 26.8.2 en mode serveur (stratégie `Recreate`, voir plus bas) ;
- PostgreSQL comme stockage dédié et persistant ;
- le realm `okit` depuis la configuration versionnée ;
- le profil utilisateur Keycloak qui réserve le prénom et le nom aux usages
  administratifs et les retire de l'inscription acheteur ;
- les Services internes, probes et métriques ;
- un Service interne consommé par la gateway d'entrée ;
- une NetworkPolicy protégeant PostgreSQL.

L'image est construite depuis `infra/keycloak/Dockerfile`. Elle prépare
Keycloak pendant le build afin que le conteneur puisse démarrer avec
`--optimized` et un système de fichiers racine en lecture seule. Elle embarque
également le thème `okit-seller`, qui masque l'inscription publique sur le
client vendeur sans la retirer du client acheteur. Sa référence
dans l'overlay `infra/kubernetes/overlays/user-staging` utilise le registre
GitLab du projet avec un tag volontairement invalide jusqu'à ce qu'un SHA Git
immuable soit publié. Le Deployment référence le Secret `gitlab-registry`.

Le namespace cible est `polytech-dams5-07`.

## Exposition et issuer

Keycloak produit des tokens dont l'issuer est :

```text
https://dams5-07.students.polytech.lange.xyz/realms/okit
```

La gateway située dans `infra/kubernetes/gateway` publie `/realms` et
`/resources`. La console `/admin` reste interne et peut être ouverte
temporairement par `port-forward`. Le `user-service` utilise le même issuer
public, mais récupère les clés de signature sur le Service interne
`http://keycloak:8080`.

## Secrets

Le Secret `keycloak-secrets` doit fournir :

- `database-password` ;
- `bootstrap-admin-username` ;
- `bootstrap-admin-password` ;
- `ms-commande-client-secret`.

La clé `ms-commande-client-secret` est la source unique du client confidentiel
`ms-commande` : le script de réconciliation l'enregistre dans le realm et le
Deployment `ms-commande` la consomme directement. Elle ne doit pas être copiée
dans `ms-commande-secrets`.

Aucune valeur réelle n'est conservée dans Git. Le compte bootstrap sert
uniquement à la première administration ; son mot de passe doit être fort et
conservé dans le gestionnaire de secrets retenu par l'équipe.

Le reset de mot de passe est désactivé sur Kubernetes tant qu'aucun SMTP de
production n'est disponible. Le realm versionné ne contient plus la
configuration Mailpit locale. Sa réactivation nécessitera un fournisseur SMTP
et des identifiants injectés via Secret ; aucun identifiant SMTP ne doit être
ajouté au realm JSON versionné.

## Persistance et import du realm

PostgreSQL demande un volume de 2 Gio. Le realm est importé au démarrage
uniquement s'il n'existe pas encore dans la base. Modifier
`infra/keycloak/import/okit-realm.json` ne migre donc pas automatiquement un
realm existant. Après chaque rollout, le script embarqué
`/opt/keycloak/bin/reconcile-kubernetes-realm.sh` synchronise de manière
idempotente les paramètres, rôles, clients, scopes et mappers attendus.

Le PVC utilise la classe `nfs-tower` observée sur le namespace. Il est distinct
du PVC historique `pgdata-pvc`, qui ne doit pas être modifié ou supprimé.

La suppression du PVC Keycloak détruit les comptes et les sessions. Elle ne
doit jamais être utilisée comme mécanisme normal de mise à jour.

Après la réconciliation, le déploiement exécute
`infra/kubernetes/scripts/verify-ms-commande-service-auth.sh`. Ce contrôle
utilise la clé Kubernetes pour effectuer un vrai grant `client_credentials` et
vérifie la présence du rôle `SVC_COMMANDE`, sans afficher le secret ni le JWT.
Le déploiement autonome de `ms-commande` exécute le même contrôle avant son
rollout. Le déploiement Keycloak compare ensuite, sans afficher la valeur, le
secret chargé dans le pod `ms-commande` avec cette source. Il redémarre
`ms-commande` uniquement si la valeur en mémoire est devenue obsolète.

## Ressources

| Composant | CPU demandé | Mémoire demandée | CPU maximum | Mémoire maximum |
| --- | ---: | ---: | ---: | ---: |
| Keycloak | 300m | 768Mi | 1000m | 1536Mi |
| PostgreSQL Keycloak | 100m | 256Mi | 500m | 512Mi |

Avec le service utilisateur et sa base, les demandes restent sous le quota
actuel de 4 CPU et 8 Gio de mémoire demandée du namespace.

## Montée de version de Keycloak

Au premier démarrage d'une nouvelle version, Keycloak migre le schéma de sa
base PostgreSQL ; un retour à la version précédente sur cette base n'est pas
possible. Le Deployment utilise donc la stratégie `Recreate` (et non
`RollingUpdate`) : l'ancien pod s'arrête avant que le nouveau démarre, pour
qu'aucune ancienne version ne tourne sur une base en cours de migration. Une
mise à jour de Keycloak coupe ainsi la connexion pendant environ une minute.

Avant de déployer une nouvelle version, sauvegarder la base :

```bash
kubectl exec statefulset/keycloak-postgres -- pg_dump -U keycloak -Fc keycloak > keycloak-$(date +%F).dump
```

Le passage de 26.0.5 à 26.8.2 (2026-11-28) a été validé sur un banc isolé
reproduisant le déploiement (PostgreSQL 18.6, `start --optimized
--import-realm`, `reconcile-kubernetes-realm.sh`) : base créée en 26.0.5 avec
un vendeur, migrée en 26.8.2, puis connexion réelle Authorization Code + PKCE
sur `okit-seller-web`, thème `okit-seller` et claim `okit_direct_realm_roles`
vérifiés avant et après migration.
