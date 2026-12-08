# Club Club

Le launcher des jeux « club » jouables dans le navigateur, façon console : le jeu choisi occupe tout l’écran, et en restant dessus son véhicule sort de l’image en 3D.

Souris : survoler une vignette. Clavier : flèches gauche et droite. Tactile : un toucher choisit, un second lance.

## Lancer en local

Le site est statique, mais les modules JavaScript demandent un serveur (un double-clic sur `index.html` n’anime rien).

```powershell
python -m http.server 8000
```

Puis ouvrir http://localhost:8000.

## Ajouter un jeu

Pour un identifiant `tennis` par exemple :

1. `index.html` : un `.fond`, une `.fiche` et une `.vignette` (`data-pour` et `data-modele` à l’identifiant), avec une capture 16:10 sans interface dans `images/`.
2. `styles.css` : ajouter l’identifiant aux sélecteurs `[data-actif="…"]` ; `tokens.css` : sa couleur.
3. `scene.js` : une fabrique dans `FABRIQUES` et une pose dans `POSES` (obligatoire pour tout jeu ayant une vignette avec `data-modele`).

## Régénérer les modèles 3D

Les modèles viennent du code des jeux. À relancer seulement si un véhicule change :

```powershell
node tools/build-models.mjs
```

Il faut `drift_club` (avec `npm install`), `rallye-club`, `moto-club`, `volley-club` (avec `npm install`) et `factory-club` clonés à côté de ce dossier, ou indiqués par `DRIFT_DIR`, `RALLYE_DIR`, `MOTO_DIR`, `VOLLEY_DIR` et `FACTORY_DIR`.

Le fichier `models/vehicules.js` embarque [Three.js](https://threejs.org) (licence MIT).
