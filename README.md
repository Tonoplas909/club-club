# Club Hub

La vitrine et le launcher des jeux « club », de petits jeux jouables dans le navigateur.

À l’ouverture, un écran de chargement suit l’arrivée de la 3D, puis un rideau se lève. Il est absent quand le système demande moins d’animations, et ne dure jamais plus de quelques secondes.

La page enchaîne :

1. un manège 3D où tournent les jeux (glisser, toucher un objet ou les boutons) ;
2. un chapitre par jeu, où le défilement fait tourner et agir son objet ;
3. les façons de se mesurer entre amis ;
4. le launcher, façon console : le jeu choisi occupe tout l’écran, et en restant dessus son véhicule sort de l’image en 3D ;
5. les dépôts de code.

Dans le launcher : survoler une vignette à la souris, flèches gauche et droite au clavier ; au tactile, un toucher choisit, un second lance.

Sans script ou sans WebGL, les textes, les captures et les liens restent là.

## Lancer en local

Le site est statique, mais les modules JavaScript demandent un serveur (un double-clic sur `index.html` n’anime rien).

```powershell
python -m http.server 8000
```

Puis ouvrir http://localhost:8000.

## Ajouter un jeu

Pour un identifiant `tennis` par exemple :

1. `index.html`, avec une capture 16:10 sans interface dans `images/` :
   - barre : une ligne dans la liste `.menu` ;
   - ouverture : un bouton `data-choix`, et un `<i>` dans les deux rangées de l’écran de chargement ;
   - chapitres : une image dans `.decors` et un `article.chapitre` (`id="jeu-tennis"`, `data-jeu`) ;
   - launcher : un `.fond`, une `.fiche` et une `.vignette` (`data-pour` et `data-modele`) ;
   - code : une ligne du tableau.
2. `styles.css` : ajouter l’identifiant aux sélecteurs `[data-actif="…"]` et `[data-jeu="…"]`, plus une règle `.chargement i:nth-child(…)` ; `tokens.css` : sa couleur (`--color-tennis`).
3. `modeles.js` : une fabrique dans `FABRIQUES` et une couleur de sol dans `SOLS`.
4. `vitrine.js` : son angle dans `LACETS` ; `scene.js` : sa pose dans `POSES`.

## Régénérer les modèles 3D

Les modèles viennent du code des jeux. À relancer seulement si un véhicule change :

```powershell
node tools/build-models.mjs
```

Le char de Tanks! (jeu en 2D) n’est pas extrait : il est modélisé dans `modeles.js` d’après son dessin.

Il faut `drift_club` (avec `npm install`), `rallye-club`, `moto-club`, `volley-club` (avec `npm install`), `factory-club` et `race-club` clonés à côté de ce dossier, ou indiqués par `DRIFT_DIR`, `RALLYE_DIR`, `MOTO_DIR`, `VOLLEY_DIR`, `FACTORY_DIR` et `RACE_DIR`.

Le fichier `models/vehicules.js` embarque [Three.js](https://threejs.org) (licence MIT).
