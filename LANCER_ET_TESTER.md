# Lancer le projet et tester le paiement

Salut, voilà comment lancer O'kit en local et tester le paiement de bout en bout.
Je vous ai envoyé le fichier `.env` sur Messenger, il faut juste le mettre au bon endroit.

## 1. Le fichier .env

Mettez le `.env` que je vous ai envoyé **à la racine du projet**, à côté de `compose.yaml`.
C'est lui qui contient les clés Stripe, sans ça le paiement marche pas.

## 2. Lancer le back

Depuis la racine du projet :

```bash
docker compose up -d --build
```

Laissez tourner 1-2 min le temps que tout démarre. Pour voir où ça en est :

```bash
docker compose ps
```

Quand tout est "healthy" ou "running", c'est bon.

## 3. Le truc important pour le paiement : stripe listen

En local, Stripe peut pas prévenir votre PC quand un paiement passe, donc il faut lancer
un petit relais, sinon la commande reste bloquée sur "en attente de paiement".

Installez la Stripe CLI (https://stripe.com/docs/stripe-cli#install), puis :

```bash
stripe login
stripe listen --forward-to localhost:8086/api/v1/payments/webhooks/stripe
```

Pour le `stripe login`, il faut être sur le **compte Stripe du projet** (demandez-moi si
vous l'avez pas).

La commande `stripe listen` affiche une ligne avec `whsec_...`. Copiez cette valeur dans le
`.env` (la ligne `STRIPE_WEBHOOK_SECRET=`), puis relancez juste le service paiement :

```bash
docker compose up -d paiement-service
```

**Laissez le terminal du `stripe listen` ouvert** pendant tous vos tests.

## 4. Lancer l'app

L'appli acheteur (dans le navigateur) :

```bash
cd apps/mobile-client
npm install
npm run web
```

Ça s'ouvre sur http://localhost:19006.

Si vous voulez aussi le site vendeur :

```bash
cd apps/seller-backoffice
npm install
npm run dev
```

Sur http://localhost:5173.

## 5. Tester le paiement

- Connectez-vous (compte acheteur), ajoutez un article, validez la commande.
- La commande passe en "en attente de paiement".
- Sur l'écran de paiement, mettez la carte de test Stripe :
  - numéro : **4242 4242 4242 4242**
  - date : n'importe quelle date dans le futur
  - CVC : 3 chiffres au hasard
- Vous payez, et la commande passe en "Confirmée". Dans le terminal du stripe listen vous
  verrez une ligne `payment_intent.succeeded ... [200]`.

## Si ça marche pas

- **La commande reste bloquée en "en attente de paiement"** : c'est presque toujours que le
  `stripe listen` tourne pas, ou que le `whsec` du `.env` est pas le bon. Relancez
  `stripe listen`, recopiez le `whsec_...` qu'il affiche dans le `.env`, et refaites
  `docker compose up -d paiement-service`.
- **L'écran de paiement est vide / erreur au moment de payer** : vérifiez que le `.env` est
  bien à la racine et que vous avez relancé le back après l'avoir mis.
- Pour voir les logs : `docker compose logs -f paiement-service`.

Si vous êtes bloqués, pingez-moi.
