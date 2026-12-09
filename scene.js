// La scène 3D du launcher : un canvas WebGL par-dessus toute la console.
// Repère : 1 unité = 1 pixel dans le plan de l'écran.

// Départ : où se trouve l'objet dans la capture plein écran (u, v, largeur en fraction de l'image).
// Arrivée : sa taille et son décalage vertical par rapport à la zone réservée (.cible) ;
// « haut » (hauteur de l'objet, en largeurs) empêche un objet tout en hauteur d'en déborder.
import { chargerModeles, melange, doux } from './modeles.js';

const POSES = {
  drift: {
    depart: { u: 0.5, v: 0.63, taille: 0.15, lacet: Math.PI, tangage: 0.3 },
    arrivee: { taille: 0.93, dy: 0.02, lacet: 0.75, tangage: 0.2 },
  },
  rallye: {
    depart: { u: 0.5, v: 0.6, taille: 0.18, lacet: Math.PI, tangage: 0.24 },
    arrivee: { taille: 0.97, dy: 0.02, lacet: -0.7, tangage: 0.18 },
  },
  moto: {
    depart: { u: 0.31, v: 0.49, taille: 0.16, lacet: Math.PI / 2, tangage: 0.1 },
    arrivee: { taille: 0.6, dy: 0.04, lacet: 1.05, tangage: 0.12 },
  },
  chantier: {
    depart: { u: 0.478, v: 0.49, taille: 0.14, lacet: Math.PI / 4, tangage: 0.55 },
    arrivee: { taille: 0.46, dy: 0.14, lacet: Math.PI / 4 + 0.25, tangage: 0.36 },
  },
  volley: {
    depart: { u: 0.5, v: 0.59, taille: 0.25, lacet: Math.PI, tangage: 0.3 },
    arrivee: { taille: 0.6, haut: 1.5, dy: 0.08, lacet: -0.95, tangage: 0.12 },
  },
  tanks: {
    // dans la capture vue de dessus, le char bleu regarde vers la droite
    depart: { u: 0.186, v: 0.5, taille: 0.04, lacet: Math.PI / 2, tangage: 1.45 },
    arrivee: { taille: 0.62, dy: 0.04, lacet: 0.8, tangage: 0.3 },
  },
  race: {
    // la caméra hélico du jeu : la monoplace est vue de derrière, un peu de haut
    depart: { u: 0.497, v: 0.62, taille: 0.185, lacet: Math.PI, tangage: 0.52 },
    arrivee: { taille: 0.98, dy: 0.03, lacet: -0.65, tangage: 0.22 },
  },
};
const FORMAT = 1.6; // largeur / hauteur des captures

export async function createStage(racine, zone, calme) {
  const { THREE, studio, creer } = await chargerModeles();
  const { renderer, scene } = studio();
  const canvas = renderer.domElement;
  canvas.className = 'scene';
  canvas.setAttribute('aria-hidden', 'true');
  racine.append(canvas);

  const camera = new THREE.PerspectiveCamera(24, 1, 1, 20000);

  const objets = new Map();
  const porteur = new THREE.Group(); // position et taille à l'écran
  const orientation = new THREE.Group(); // lacet et tangage
  porteur.add(orientation);
  scene.add(porteur);

  // Ombre portée sous l'objet, pour le décoller de l'image.
  const dessin = document.createElement('canvas');
  dessin.width = dessin.height = 128;
  const g = dessin.getContext('2d');
  const degrade = g.createRadialGradient(64, 64, 8, 64, 64, 62);
  degrade.addColorStop(0, 'rgba(0,0,0,0.6)');
  degrade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = degrade;
  g.fillRect(0, 0, 128, 128);
  const ombre = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(dessin), transparent: true, depthWrite: false }),
  );
  scene.add(ombre);

  let courant = null; // { nom, fabrique, cadre }
  let p = 0; // 0 = dans l'image, 1 = sorti
  let cible = 0;
  let image = 0;
  let avant = 0;
  let temps = 0;
  const souris = { x: 0, y: 0, vx: 0, vy: 0 };

  // Mesure l'écran : d'où part l'objet dans la capture, et où il vient se poser.
  function cadrer() {
    const base = racine.getBoundingClientRect();
    const largeur = base.width;
    const hauteur = base.height;
    const fond = racine.querySelector('.fond[data-pour="' + racine.dataset.actif + '"] img').getBoundingClientRect();
    // la capture est en object-fit: cover, centrée
    const l = Math.max(fond.width, fond.height * FORMAT);
    const h = l / FORMAT;
    const z = zone.getBoundingClientRect();
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(largeur, hauteur, false);
    canvas.style.width = largeur + 'px';
    canvas.style.height = hauteur + 'px';
    camera.aspect = largeur / hauteur;
    camera.position.set(0, 0, hauteur / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.updateProjectionMatrix();
    return {
      largeur,
      hauteur,
      image: { x: fond.left - base.left + (fond.width - l) / 2, y: fond.top - base.top + (fond.height - h) / 2, l, h },
      zone: { x: z.left - base.left + z.width / 2, y: z.top - base.top + z.height / 2, l: Math.min(z.width, z.height * 1.45), h: z.height },
    };
  }

  function dessiner(dt) {
    const { nom, fabrique, cadre } = courant;
    const { depart, arrivee } = POSES[nom];
    const t = doux(p);
    const { largeur, hauteur } = cadre;
    const monde = (x, y) => [x - largeur / 2, hauteur / 2 - y];
    const [x0, y0] = monde(cadre.image.x + cadre.image.l * depart.u, cadre.image.y + cadre.image.h * depart.v);
    const [x1, y1] = monde(cadre.zone.x, cadre.zone.y + cadre.zone.h * arrivee.dy);
    const pose = Math.min(cadre.zone.l * arrivee.taille, arrivee.haut ? cadre.zone.h / arrivee.haut : Infinity);
    const taille = melange(cadre.image.l * depart.taille, pose, t);
    // un petit arc : l'objet saute hors de l'image
    porteur.position.set(melange(x0, x1, t), melange(y0, y1, t) + Math.sin(t * Math.PI) * cadre.zone.h * 0.12, 0);
    porteur.scale.setScalar(taille);

    souris.x += (souris.vx - souris.x) * Math.min(1, dt * 6 || 1);
    souris.y += (souris.vy - souris.y) * Math.min(1, dt * 6 || 1);
    // le lacet prend toujours le chemin le plus court
    const tour = Math.atan2(Math.sin(arrivee.lacet - depart.lacet), Math.cos(arrivee.lacet - depart.lacet));
    orientation.rotation.set(
      melange(depart.tangage, arrivee.tangage, t) + souris.y * 0.22 * t,
      depart.lacet + tour * t + souris.x * 0.8 * t,
      0,
    );

    fabrique.vivre(temps, t);
    if (!fabrique.flammePropre) fabrique.eclats.groupe.visible = p > 0.5; // la fusée gère sa flamme
    fabrique.eclats.avancer(dt);

    ombre.position.set(porteur.position.x, porteur.position.y - taille * 0.3, -taille);
    ombre.scale.set(taille * 1.4, taille * 0.45, 1);
    ombre.material.opacity = t;

    canvas.style.opacity = String(Math.min(1, p * 5));
    renderer.render(scene, camera);
  }

  function boucle(maintenant) {
    const dt = Math.min(0.05, (maintenant - avant) / 1000);
    avant = maintenant;
    temps += dt;
    p = cible > p ? Math.min(cible, p + dt / 0.9) : Math.max(cible, p - dt / 0.35);
    if (p === 0 && cible === 0) return vider();
    dessiner(dt);
    image = requestAnimationFrame(boucle);
  }

  function vider() {
    cancelAnimationFrame(image);
    image = 0;
    p = 0;
    cible = 0;
    canvas.style.opacity = '0';
    racine.classList.remove('est-sorti');
    orientation.clear();
    courant = null;
  }

  function lancer() {
    if (calme.matches) {
      // mouvement réduit : la pose finale, immobile
      p = 1;
      temps = 0.5;
      dessiner(0);
    } else if (!image) {
      avant = performance.now();
      image = requestAnimationFrame(boucle);
    }
  }

  return {
    sortir(nom) {
      if (courant?.nom !== nom) {
        vider();
        if (!objets.has(nom)) objets.set(nom, creer(nom));
        const fabrique = objets.get(nom);
        orientation.add(fabrique.objet);
        courant = { nom, fabrique, cadre: cadrer() };
        temps = 0;
      }
      racine.classList.add('est-sorti');
      cible = 1;
      lancer();
    },
    rentrer(net = false) {
      cible = 0;
      racine.classList.remove('est-sorti');
      // l'objet repartirait vers la capture du nouveau jeu : il s'efface aussitôt
      if (net || calme.matches) vider();
    },
    recadrer() {
      if (!courant) return;
      courant.cadre = cadrer();
      if (calme.matches) dessiner(0);
    },
    suivre(x, y) {
      if (calme.matches) return;
      souris.vx = Math.max(-1, Math.min(1, x));
      souris.vy = Math.max(-1, Math.min(1, y));
    },
  };
}
