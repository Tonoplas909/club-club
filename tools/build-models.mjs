// Extrait les modèles 3D des jeux vers models/. À relancer seulement si un véhicule change.
//   node tools/build-models.mjs
// Les dépôts sont cherchés à côté de club-club ; sinon : DRIFT_DIR, RALLYE_DIR, MOTO_DIR, VOLLEY_DIR, FACTORY_DIR, RACE_DIR.
// esbuild et three viennent des node_modules de Drift Club (npm install là-bas).
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = (env, name) => {
  const dir = resolve(process.env[env] || join(root, '..', name));
  if (!existsSync(dir)) throw new Error(`Dépôt introuvable : ${dir} (définis ${env})`);
  return dir.replaceAll('\\', '/');
};
const drift = repo('DRIFT_DIR', 'drift_club');
const rallye = repo('RALLYE_DIR', 'rallye-club');
const moto = repo('MOTO_DIR', 'moto-club');
const volley = repo('VOLLEY_DIR', 'volley-club');
const factory = repo('FACTORY_DIR', 'factory-club');
const race = repo('RACE_DIR', 'race-club');
const esbuild = createRequire(join(drift, 'package.json'))('esbuild');
mkdirSync(join(root, 'models'), { recursive: true });

// 1. Véhicules : un seul module, avec une seule copie de Three.js.
await esbuild.build({
  stdin: {
    resolveDir: root,
    loader: 'ts',
    contents: `
      import * as THREE from 'three';
      import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
      import { CarView } from '${drift}/src/render/carView.ts';
      import { buildJdmCar, CAR_SHAPES } from '${drift}/src/render/jdmCars.ts';
      import { buildCar } from '${rallye}/js/carModel.js';
      import { CARS, defaultConfig } from '${rallye}/js/data.js';
      import { Bike } from '${moto}/src/bike.js';
      import { createPlayers } from '${volley}/src/render/players.ts';
      import { createBall } from '${volley}/src/render/ball.ts';
      import { creerVoiture3D } from '${race}/src/game/voiture3d.ts';
      import { CARS as RACE_CARS } from '${race}/src/core/physics/cars.ts';
      export { THREE, RoomEnvironment };
      export const driftCar = () => new CarView(buildJdmCar(CAR_SHAPES.equilibree), '#e03426', false, null).root;
      export const rallyeCar = () => {
        const model = buildCar(CARS[0], defaultConfig(CARS[0]));
        return model.root ?? model.group ?? model;
      };
      export const motoBike = () => new Bike(new THREE.Scene());
      // Le jeu construit ses joueurs à partir de l'état d'un match : on lui en donne un, à l'arrêt.
      export const volleyJoueur = () => {
        const vue = createPlayers();
        const zero = { x: 0, y: 0, z: 0 };
        const joueur = { id: 0, team: 0, pos: zero, vel: zero, facing: 0, jumpStartTick: null, dive: null, pending: null };
        const etat = { tick: 0, players: [joueur] };
        vue.update(etat, etat, 1, { x: 0, y: 0, z: 1 }, null, 0, 0);
        const corps = vue.group.children[0];
        return { corps, bras: corps.children.filter((c) => c.isGroup) };
      };
      export const volleyBallon = () => createBall().group.children[0];
      // la monoplace de Race Club, avec sa fonction maj() qui braque et fait rouler les roues
      export const raceMonoplace = () => creerVoiture3D(RACE_CARS.formule);
    `,
  },
  bundle: true,
  format: 'esm',
  minify: true,
  nodePaths: [`${drift}/node_modules`],
  // Volley Club a sa propre copie de Three.js : tout passe par celle de Drift Club.
  plugins: [{
    name: 'une-seule-copie-de-three',
    setup(b) {
      b.onResolve({ filter: /^three(\/|$)/ }, (a) => (a.pluginData === 'drift' ? undefined
        : b.resolve(a.path, { kind: a.kind, resolveDir: drift, pluginData: 'drift' })));
    },
  }],
  outfile: join(root, 'models', 'vehicules.js'),
  banner: { js: '/* Modèles de Drift Club, Rallye Club, Moto Club, Volley Club et Race Club. Three.js, licence MIT. Généré par tools/build-models.mjs. */' },
  logLevel: 'warning',
});

// 2. Chantier Orbital : les voxels du pas de tir et de la fusée, tels que le jeu les définit.
const context = { window: {}, console };
context.window.window = context.window;
vm.createContext(context);
const load = (file, patch = (s) => s) => vm.runInContext(patch(readFileSync(join(factory, 'js', file), 'utf8')), context, { filename: file });
vm.runInContext('var CO = window.CO = {};', context);
load('util.js');
load('config.js');
// Le jeu dessine ses voxels en 2D ; ici on garde la liste des cubes au lieu de la dessiner.
load('voxel.js', (source) => {
  const marker = 'function raster(m, opts) {';
  if (!source.includes(marker)) throw new Error('voxel.js a changé : raster() introuvable');
  return source.replace(marker, `${marker} return { m: m };`);
});

const cubes = ({ m }) => {
  const list = [];
  m.m.forEach((color, k) => {
    const x = (k % 1024) - 8, y = (Math.floor(k / 1024) % 1024) - 8, z = Math.floor(k / 1048576) - 8;
    const hidden = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]
      .every(([dx, dy, dz]) => m.m.has(((z + dz + 8) * 1024 + (y + dy + 8)) * 1024 + (x + dx + 8)));
    if (!hidden) list.push([x, y, z, color]);
  });
  return list;
};
const V = context.window.CO.voxel;
const data = { pad: cubes(V.building('launch_pad', 0, 1)), rocket: cubes(V.rocket(8, 8)) };
writeFileSync(join(root, 'models', 'chantier.json'), JSON.stringify(data));
console.log(`models/vehicules.js et models/chantier.json écrits (pas de tir ${data.pad.length} cubes, fusée ${data.rocket.length} cubes)`);
