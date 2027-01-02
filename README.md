# Ferme 3D — De la grange à l’avion

Prototype de jeu 3D web dans lequel on commence dans un garage, on commande les pièces d’un tracteur agricole une par une, on les pose une par une, puis on vend la machine pour agrandir son entreprise.

## Fonctionnalités du prototype

- Monde 3D avec garage, porte ouvrable, zone de livraisons extérieure, stations, entrepôt et tracteur en construction.
- Map ouverte de 130 × 130 mètres avec routes, champs, clôture et marqueurs de missions accessibles après être sorti par la porte du garage.
- Trois missions répétables avec tracteur : labourer le champ, transporter la récolte et livrer au village, avec des récompenses de 2 000 à 3 600 €.
- Missions à choisir au tableau MISSIONS dans le garage, puis attelage d’une charrue, d’une remorque ou d’un wagon au marqueur avant validation.
- Roues du tracteur et des outils attelés qui tournent visuellement selon la vitesse de conduite.
- Les missions consomment le tracteur assemblé, affichent une animation du véhicule sur la map et comptent pour faire progresser les entreprises.
- Direction artistique inspirée des tycoons Roblox : avatar blocky animé, atelier avec panneau à outils, PC et écrans néon, câbles, guirlandes, arbres et nuages.
- Couleurs 3D plus vives et saturées pour les pièces, le garage, l’herbe, les sols, les routes et les cultures, sans surcoût dans le mode 3 Go.
- Vues à la première et à la troisième personne, y compris une caméra qui suit le tracteur pendant la conduite.
- Conduite du tracteur dans la map avec le bouton **Conduire** ou la touche F, puis ZQSD/le joystick pour avancer, reculer et tourner.
- Mode graphique économique automatique sur mobile ou appareil avec peu de mémoire : pixel ratio réduit, ombres et lumières simplifiées, géométries et matériaux allégés, rendu limité.
- Réglage manuel de la qualité graphique : Automatique, Économique ou Haute dans le panneau d’affichage.
- Bouton **Mode 3 Go / Mode normal** dans le HUD pour basculer instantanément entre rendu léger et qualité normale.
- Commandes tactiles, joystick et clavier ZQSD/WASD.
- Interface adaptable au portrait et au paysage, avec bouton **Horizontal** bien visible sur le côté droit ou touche L.
- Maillages haute définition pour les cylindres, sphères, cables et anneaux.
- Réglages de tone mapping ACES, Reinhard, Cineon, linéaire ou aucun, avec curseur d’exposition sauvegardé.
- Huit pièces très détaillées à commander et poser individuellement : boulons, cables, engrenages, jantes et carrosserie peignable.
- Bureaux et stations détaillés avec tiroirs, claviers à touches, écrans, caisse enregistreuse et accessoires d’atelier.
- Livraisons animées : colis pour les petites pièces et camion pour les grandes pièces.
- Vente possible après au moins six pièces posées sur huit.
- Argent, ventes, entrepôts de plus en plus grands et capacité de stock.
- Automatisation partielle avec bras robotiques qui attendent les livraisons puis posent les pièces une par une.
- Filières à débloquer : outils agricoles, tracteurs routiers et avions.
- Productions temporisées avec gains.
- Profil local, logo texte ou photo de galerie, autocollants et palette de carrosserie **chaude, sombre, vive et classique**.
- Ambiances de ciel légères : journée, coucher de soleil chaud, nuit sombre et néon vif.
- Option **Ciel HDRI** facultative avec un fichier local de 1,4 Mo, chargement asynchrone et repli automatique sur une ambiance légère si le téléphone ne peut pas le lire.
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
- Monter ou descendre du tracteur : bouton **Conduire** ou touche F. Pendant la conduite, ZQSD/flèches ou joystick pour rouler et tourner ; les roues tournent avec la vitesse.
- Basculer le mode graphique : bouton **Mode 3 Go** ou **Mode normal** dans le HUD.
- Pivoter en mode horizontal ou vertical : bouton **Horizontal** sur le côté droit ou touche L. Cette fonction utilise le plein écran et le verrouillage d’orientation du navigateur ; si elle n’est pas disponible, tourne simplement le téléphone.
- Peindre la carrosserie : bouton **Peinture** en bas, choisir une teinte **chaude, sombre, vive ou classique** puis **Appliquer la peinture**.
- Choisir l’ambiance du ciel : section **Affichage 3D**, menu **Ambiance du ciel**. **Ciel HDRI** charge le ciel réel depuis le fichier local inclus ; les autres ambiances restent plus légères pour les téléphones avec peu de mémoire.
- Régler le tone mapping et la performance : bouton **Peinture** ou 🎨, section **Affichage 3D, tone mapping et performance**, puis **Appliquer l’affichage**.
- Ouvrir ou fermer la porte de garage : bouton 🚪 ou touche G. La porte ouverte permet de sortir explorer la map.
- Choisir une mission : bouton **Missions** ou tableau **MISSIONS** dans le garage. Sors ensuite avec le tracteur jusqu’au marqueur, clique sur **Atteler l’outil**, puis **Terminer la mission**. Le choix et l’annulation sont réservés au garage.
- Ouvrir la marque et la personnalisation : bouton 🎨 ou touche B.
- Interaction près d’une station : touche E, ou utilisation des boutons du bas.
- Fermer un panneau : bouton ✕ ou touche Échap.

## Tests

```bash
npm test
npm run check
```

Les tests couvrent les livraisons par colis et camion, la commande et la pose des pièces, le minimum de vente, le choix des missions, les outils et attelages, leurs récompenses, les agrandissements, l’automatisation, le déblocage des filières, les productions, le profil local, la personnalisation de marque, le tone mapping, les ambiances de ciel dont le HDRI, et les réglages de qualité graphique.

## Installer sur un Samsung

Le prototype est une application web installable, pas un APK natif. Pour l’installer sur le téléphone :

1. Héberge ce dossier sur un service statique en HTTPS, par exemple GitHub Pages.
2. Ouvre l’adresse du jeu dans Chrome sur le Samsung.
3. Dans le menu ⋮ de Chrome, choisis **Installer l’application** ou **Ajouter à l’écran d’accueil**.

## Technique

- HTML, CSS et JavaScript sans framework de build.
- Three.js r128 inclus localement dans `docs/vendor/`, licence MIT dans `docs/vendor/THREE-LICENSE.txt`.
- Chargeur HDRI Three.js `RGBELoader` inclus localement, avec le ciel **Kloofendal Partly Cloudy** de Poly Haven sous licence CC0 ; source et licence dans `docs/assets/SKY-LICENSE.txt`.
- Règles de jeu isolées dans `docs/logic.js` pour permettre les tests Node.
- PWA avec `docs/manifest.webmanifest` et `docs/sw.js`.
