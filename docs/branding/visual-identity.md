# Identité visuelle O'kit

## Source de vérité

Le logo officiel source est `branding/okit-logo.png`. Il ne doit pas être
redessiné, déformé ou remplacé par un simple texte lorsque l'espace disponible
permet d'afficher la marque complète.

Les adaptations techniques suivantes sont autorisées sans modifier le fichier
source :

- copie à l'identique dans les ressources propres à chaque application ;
- redimensionnement proportionnel sur une toile carrée transparente ;
- ajout d'un fond marine uni pour l'icône principale de l'application.

Aucun filtre global ne doit recolorer le logo. Une variante « maillot seul » ne
doit pas être reconstruite à partir de cette version : l'inscription chevauche
le maillot et masquerait des zones qu'il faudrait alors redessiner.

## Palette de marque

| Usage | Couleur |
| --- | --- |
| Marine principal | `#071B2E` |
| Rouge principal | `#E30613` |
| Rouge sportif des zones de marque | `#C8102E` |
| Blanc | `#FFFFFF` |
| Fond clair | `#F4F6F8` |

Le carré du logo sur l'accueil acheteur et la navigation principale du
back-office vendeur utilisent le rouge sportif `#C8102E`. Leurs dimensions et
leur structure restent inchangées. Le logo officiel conserve ses couleurs et
n'utilise aucun filtre ni aucune recolorisation. L'en-tête du catalogue mobile
conserve également cette couleur.

La navigation vendeur regroupe le logo, les sections fonctionnelles, les
notifications et un menu Paramètres compact. Ce menu porte les préférences
d'apparence (clair, sombre ou système) et la déconnexion Keycloak afin de ne pas
ajouter de barre utilisateur personnalisée au-dessus du contenu administratif.

## Couleurs sémantiques

Les états fonctionnels restent indépendants de la palette de marque :

- succès et disponibilité : vert ;
- erreur ou danger : rouge sémantique ;
- avertissement : ambre ;
- information : bleu ;
- état neutre ou désactivé : gris.

Un changement d'identité visuelle ne doit pas modifier la signification de ces
états, des statuts de commande ou des graphiques fonctionnels.

## Variantes livrées

- `apps/mobile-client/assets/okit-logo.png` : copie exacte du logo officiel
  utilisée par l'application acheteur ;
- `apps/seller-backoffice/public/okit-logo.png` : copie exacte utilisée dans
  la connexion et la navigation vendeur ;
- `apps/mobile-client/assets/favicon.png` et
  `apps/seller-backoffice/public/favicon.png` : logo officiel complet,
  redimensionné proportionnellement sur une toile transparente ;
- `apps/mobile-client/assets/icon.png` : logo officiel complet sur fond marine ;
- `apps/mobile-client/assets/android-icon-foreground.png` : premier plan de
  l'icône adaptative Android, avec marges de sécurité transparentes.

## Rafraîchissement des caches

- Expo / React Native : `npx expo start --clear` puis reconstruire le
  development build si l'icône native reste en cache ;
- Android : désinstaller l'ancienne application du terminal ou de l'émulateur
  avant de réinstaller l'APK lorsque le launcher conserve l'ancienne icône ;
- navigateur : effectuer un rechargement forcé après le déploiement pour
  renouveler le favicon.
