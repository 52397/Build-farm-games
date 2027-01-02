# Ferme 3D — De la grange à l’avion

Prototype de jeu 3D web dans lequel on commence dans un garage, on commande les pièces d’un tracteur agricole une par une, on les pose une par une, puis on vend la machine pour agrandir son entreprise.

## Fonctionnalités du prototype

- Monde 3D avec garage, porte ouvrable, zone de livraisons extérieure, stations, entrepôt et tracteur en construction.
- Direction artistique inspirée des tycoons Roblox : avatar blocky animé, atelier avec panneau à outils, PC et écrans néon, câbles, guirlandes, arbres et nuages.
- Vues à la première et à la troisième personne.
- Commandes tactiles, joystick et clavier ZQSD/WASD.
- Interface adaptable au portrait et au paysage, avec bouton 🔄 ou touche L pour pivoter le jeu en mode horizontal.
- Maillages haute définition pour les cylindres, sphères, cables et anneaux.
- Huit pièces très détaillées à commander et poser individuellement : boulons, cables, engrenages, jantes et carrosserie customisable.
- Bureaux et stations détaillés avec tiroirs, claviers à touches, écrans, caisse enregistreuse et accessoires d’atelier.
- Livraisons animées : colis pour les petites pièces et camion pour les grandes pièces.
- Vente possible après au moins six pièces posées sur huit.
- Argent, ventes, entrepôts de plus en plus grands et capacité de stock.
- Automatisation partielle avec bras robotiques qui attendent les livraisons puis posent les pièces une par une.
- Filières à débloquer : outils agricoles, tracteurs routiers et avions.
- Productions temporisées avec gains.
- Profil local, logo texte ou photo de galerie, couleurs de peinture et autocollants.
- Sauvegarde locale dans le navigateur.
- Installation possible sur Android via Chrome lorsque le jeu est hébergé en HTTPS.

Le profil et la sauvegarde sont locaux à cet appareil. Une connexion en ligne avec compte et sauvegarde cloud nécessiterait un serveur.

## Lancer en local

Aucun build n’est nécessaire. Depuis la racine du dépôt :

```bash
cd docs
python3 -m http.server 8000
```

Ouvre ensuite `http://localhost:8000` dans un navigateur.

Tu peux aussi ouvrir `docs/index.html` directement, mais le service worker et l’installation PWA nécessitent un serveur HTTP/HTTPS.

## Contrôles

- Déplacement : joystick tactile ou ZQSD/WASD/flèches.
- Regarder autour de soi : glisser sur la scène 3D.
- Changer de caméra : bouton 🎥 ou touche C.
- Pivoter en mode horizontal ou vertical : bouton 🔄 ou touche L. Cette fonction utilise le plein écran et le verrouillage d’orientation du navigateur ; si elle n’est pas disponible, tourne simplement le téléphone.
- Ouvrir ou fermer la porte de garage : bouton 🚪 ou touche G.
- Ouvrir la marque et la personnalisation : bouton 🎨 ou touche B.
- Interaction près d’une station : touche E, ou utilisation des boutons du bas.
- Fermer un panneau : bouton ✕ ou touche Échap.

## Tests

```bash
npm test
npm run check
```

Les tests couvrent les livraisons par colis et camion, la commande et la pose des pièces, le minimum de vente, les agrandissements, l’automatisation, le déblocage des filières, les productions, le profil local et la personnalisation de marque.

## Installer sur un Samsung

Le prototype est une application web installable, pas un APK natif. Pour l’installer sur le téléphone :

1. Héberge ce dossier sur un service statique en HTTPS, par exemple GitHub Pages.
2. Ouvre l’adresse du jeu dans Chrome sur le Samsung.
3. Dans le menu ⋮ de Chrome, choisis **Installer l’application** ou **Ajouter à l’écran d’accueil**.

## Technique

- HTML, CSS et JavaScript sans framework de build.
- Three.js r128 inclus localement dans `docs/vendor/`, licence MIT dans `docs/vendor/THREE-LICENSE.txt`.
- Règles de jeu isolées dans `docs/logic.js` pour permettre les tests Node.
- PWA avec `docs/manifest.webmanifest` et `docs/sw.js`.
