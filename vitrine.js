// Les deux scènes 3D de la page : le manège d'ouverture et les chapitres épinglés.
import { chargerModeles, melange, doux, borne } from './modeles.js';

const TOUR = Math.PI * 2;
// Le trois quarts qui montre le mieux chaque objet.
const LACETS = { drift: 0.75, rallye: -0.7, moto: 1.15, chantier: Math.PI / 4 + 0.25, volley: -0.6, tanks: 0.7, race: -0.65 };

// Les couleurs des jeux restent dans tokens.css : on les relit en RVB pour la 3D.
function teinteDe(THREE, nom) {
  const toile = document.createElement('canvas');
  toile.width = toile.height = 1;
  const g = toile.getContext('2d');
  g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(`--color-${nom}`).trim();
  g.fillRect(0, 0, 1, 1);
  const [r, v, b] = g.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(r / 255, v / 255, b / 255, THREE.SRGBColorSpace);
}

// Boucle d'animation qui ne tourne que lorsqu'on la regarde.
function horloge(canvas, dessiner, calme) {
  let image = 0;
  let avant = 0;
  let temps = 0;
  let vue = false;
  let pause = false;

  const battre = (maintenant) => {
    const dt = Math.min(0.05, (maintenant - avant) / 1000);
    avant = maintenant;
    temps += dt;
    dessiner(temps, dt);
    image = requestAnimationFrame(battre);
  };
  const regler = () => {
    const marche = vue && !pause && !document.hidden && !calme.matches;
    if (marche && !image) {
      avant = performance.now();
      image = requestAnimationFrame(battre);
    } else if (!marche && image) {
      cancelAnimationFrame(image);
      image = 0;
    }
  };
  new IntersectionObserver(([e]) => {
    vue = e.isIntersecting;
    regler();
  }).observe(canvas);
  document.addEventListener('visibilitychange', regler);
  calme.addEventListener('change', () => {
    regler();
    dessiner(temps, 0);
  });
  return {
    pauser(valeur) {
      pause = valeur;
      regler();
    },
    // une image à la demande quand la boucle est à l'arrêt
    rafraichir() {
      if (!image) dessiner(temps, 0);
    },
  };
}

// Ajuste le canvas à sa boîte et recule la caméra pour que largeur × hauteur y tienne.
function cadrer(THREE, renderer, camera, canvas, largeur, hauteur) {
  const l = canvas.clientWidth || 1;
  const h = canvas.clientHeight || 1;
  renderer.setPixelRatio(Math.min(1.75, devicePixelRatio));
  renderer.setSize(l, h, false);
  camera.aspect = l / h;
  const demi = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  return { l, h, distance: Math.max(largeur / 2 / (demi * camera.aspect), hauteur / 2 / demi) };
}

function ombre(THREE) {
  const dessin = document.createElement('canvas');
  dessin.width = dessin.height = 128;
  const g = dessin.getContext('2d');
  const degrade = g.createRadialGradient(64, 64, 6, 64, 64, 62);
  degrade.addColorStop(0, 'rgba(0,0,0,0.55)');
  degrade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = degrade;
  g.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(dessin);
  return () => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 1.9), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2;
    return mesh;
  };
}

// Un objet posé sur son bout de terrain.
function diorama({ THREE, ile, creer }, nom, poserOmbre) {
  const fabrique = creer(nom);
  const plateau = new THREE.Group();
  fabrique.objet.position.y = -fabrique.sol;
  plateau.add(ile(nom, teinteDe(THREE, nom)), fabrique.objet);
  const tache = poserOmbre();
  tache.position.y = -0.62;
  const porteur = new THREE.Group().add(plateau, tache);
  return { nom, fabrique, plateau, porteur };
}

// =====================================================================
// Le manège : les jeux tournent en rond, celui de devant est choisi.
// =====================================================================
export async function creerManege(canvas, noms, calme, { surChoix, surOuverture }) {
  const modeles = await chargerModeles();
  const { THREE, studio } = modeles;
  const { renderer, scene } = studio({ canvas });
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const poserOmbre = ombre(THREE);
  const RAYON = 2.05;
  const PART = TOUR / noms.length;

  const manege = new THREE.Group();
  scene.add(manege);
  const pistes = noms.map((nom) => {
    const d = diorama(modeles, nom, poserOmbre);
    manege.add(d.porteur);
    return d;
  });

  // le rail rond sur lequel voyagent les plateaux
  const rail = new THREE.Mesh(
    new THREE.TorusGeometry(RAYON, 0.012, 6, 120),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16 }),
  );
  rail.rotation.x = Math.PI / 2;
  rail.position.y = -0.36;
  manege.add(rail);

  let choix = 0;
  let angle = 0;
  let vise = 0;
  let prise = null; // glisser en cours
  let entree = calme.matches ? 10 : 0;
  let cadre = null;

  function mesurer() {
    cadre = cadrer(THREE, renderer, camera, canvas, 5.9, 3.9);
    camera.position.set(0, cadre.distance * 0.3, cadre.distance);
    camera.lookAt(0, 0.12, 0.2);
    camera.updateProjectionMatrix();
  }

  function dessiner(t, dt) {
    entree += dt;
    // à l'arrêt (pause, mouvement réduit), on va droit à la pose demandée
    const suivi = calme.matches || dt === 0 ? 1 : Math.min(1, dt * 5);
    angle += (vise - angle) * (prise ? 1 : suivi);
    pistes.forEach((piste, i) => {
      const a = i * PART + angle;
      const devant = ((Math.cos(a) + 1) / 2) ** 4;
      const arrive = doux(borne((entree - i * 0.09) / 0.7));
      const flotte = calme.matches ? 0 : Math.sin(t * 1.3 + i * 1.7) * 0.045;
      piste.porteur.position.set(Math.sin(a) * RAYON, flotte + devant * 0.14 - (1 - arrive) * 2.2, Math.cos(a) * RAYON);
      piste.porteur.scale.setScalar(melange(0.74, 1.14, devant) * melange(0.4, 1, arrive));
      piste.plateau.rotation.y = LACETS[piste.nom] + (calme.matches ? 0 : Math.sin(t * 0.55 + i) * 0.22);

      const moment = calme.matches ? 0.5 : t + i * 0.37;
      // la fusée décolle, redescend, recommence
      const action = piste.nom === 'chantier' ? 0.35 + 0.65 * borne(Math.sin(moment * 0.75) * 0.9 + 0.45) : 1;
      piste.fabrique.vivre(moment, action);
      piste.fabrique.eclats.avancer(dt);
    });
    renderer.render(scene, camera);
  }

  mesurer();
  const marche = horloge(canvas, dessiner, calme);

  function choisir(i, annoncer = true) {
    choix = ((i % noms.length) + noms.length) % noms.length;
    // on prend toujours le chemin le plus court
    const but = -choix * PART;
    vise = angle + Math.atan2(Math.sin(but - angle), Math.cos(but - angle));
    if (annoncer) surChoix(noms[choix]);
    marche.rafraichir();
  }

  // ---- glisser pour faire tourner, toucher un objet pour le choisir -------
  const rayon = new THREE.Raycaster();
  const point = new THREE.Vector2();
  function viseObjet(e) {
    const boite = canvas.getBoundingClientRect();
    point.set(((e.clientX - boite.left) / boite.width) * 2 - 1, -((e.clientY - boite.top) / boite.height) * 2 + 1);
    rayon.setFromCamera(point, camera);
    const touche = rayon.intersectObjects(pistes.map((p) => p.plateau), true)[0];
    if (!touche) return -1;
    return pistes.findIndex((p) => {
      let o = touche.object;
      while (o && o !== p.plateau) o = o.parent;
      return o === p.plateau;
    });
  }

  canvas.addEventListener('pointerdown', (e) => {
    prise = { x: e.clientX, angle, parcouru: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!prise) return;
    const dx = e.clientX - prise.x;
    prise.parcouru = Math.max(prise.parcouru, Math.abs(dx));
    vise = prise.angle + (dx / canvas.clientWidth) * Math.PI * 1.6;
    marche.rafraichir();
  });
  const lacher = (e) => {
    if (!prise) return;
    const { parcouru } = prise;
    prise = null;
    if (e.type === 'pointerup' && parcouru < 6) {
      const i = viseObjet(e);
      if (i === choix) surOuverture(noms[i]);
      else if (i >= 0) choisir(i);
      return;
    }
    choisir(Math.round(-vise / PART));
  };
  canvas.addEventListener('pointerup', lacher);
  canvas.addEventListener('pointercancel', lacher);

  new ResizeObserver(() => {
    mesurer();
    marche.rafraichir();
  }).observe(canvas);

  return {
    choisir,
    suivant: () => choisir(choix + 1),
    // rejoue l'arrivée des plateaux, avec le temps que le rideau se lève
    entrer: () => {
      if (!calme.matches) entree = -0.45;
    },
    pauser: marche.pauser,
    enPrise: () => prise !== null,
  };
}

// =====================================================================
// Les chapitres : un seul grand objet, que le défilement fait tourner et agir.
// =====================================================================
export async function creerChapitres(canvas, calme) {
  const modeles = await chargerModeles();
  const { THREE, studio } = modeles;
  const { renderer, scene } = studio({ canvas });
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 100);
  const poserOmbre = ombre(THREE);
  const connus = new Map();
  const porteur = new THREE.Group();
  scene.add(porteur);

  let courant = null;
  let passage = 1; // 0 → 1 quand un nouvel objet arrive
  let sens = 1;
  let vise = 0.5; // avancée du chapitre à l'écran
  let q = 0.5;
  let cadre = null;

  function mesurer() {
    const large = matchMedia('(min-width: 60rem)').matches;
    cadre = cadrer(THREE, renderer, camera, canvas, large ? 3.7 : 2.1, large ? 2.5 : 2);
    // sur grand écran, le texte occupe la gauche : l'objet se décale à droite
    if (large) camera.setViewOffset(cadre.l, cadre.h, -cadre.l * 0.21, 0, cadre.l, cadre.h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  function dessiner(t, dt) {
    if (!courant) return;
    if (calme.matches) {
      passage = 1;
      q = 0.5;
    } else if (dt === 0) {
      passage = 1;
      q = vise;
    } else {
      passage = Math.min(1, passage + dt / 0.6);
      q += (vise - q) * Math.min(1, dt * 9);
    }
    const arrive = doux(passage);
    const moment = calme.matches ? 0.5 : t;
    const { nom, fabrique, plateau, porteur: bloc } = courant;

    plateau.rotation.y = LACETS[nom] + (q - 0.5) * 3.2 + (1 - arrive) * 2.4 * sens;
    bloc.position.set((1 - arrive) * 1.6 * sens, 0, 0);
    bloc.scale.setScalar(melange(0.35, 1, arrive));

    // c'est le défilement qui lève la roue, fait décoller la fusée, arme le smash
    const action = calme.matches ? 1 : borne((q - 0.16) / 0.34);
    fabrique.vivre(moment, action);
    if (!fabrique.flammePropre) fabrique.eclats.groupe.visible = action > 0.3;
    fabrique.eclats.avancer(dt);

    const hauteur = melange(0.46, 0.24, borne(q));
    camera.position.set(0, Math.sin(hauteur) * cadre.distance, Math.cos(hauteur) * cadre.distance);
    camera.lookAt(0, 0.22, 0);
    renderer.render(scene, camera);
  }

  mesurer();
  const marche = horloge(canvas, dessiner, calme);
  new ResizeObserver(() => {
    mesurer();
    marche.rafraichir();
  }).observe(canvas);

  return {
    pauser: marche.pauser,
    montrer(nom, avance, direction) {
      vise = avance;
      if (courant?.nom !== nom) {
        if (!connus.has(nom)) connus.set(nom, diorama(modeles, nom, poserOmbre));
        porteur.clear();
        courant = connus.get(nom);
        porteur.add(courant.porteur);
        sens = direction || 1;
        passage = 0;
        q = avance;
      }
      marche.rafraichir();
    },
  };
}
