// La scène 3D : un canvas WebGL sur tout le launcher.
// Repère : 1 unité = 1 pixel dans le plan de l'écran.

// Départ : où se trouve l'objet dans la capture plein écran (u, v, largeur en fraction de l'image).
// Arrivée : sa taille et son décalage vertical par rapport à la zone réservée (.cible) ;
// « haut » (hauteur de l'objet, en largeurs) empêche un objet tout en hauteur d'en déborder.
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
};
const FORMAT = 1.6; // largeur / hauteur des captures

const melange = (a, b, t) => a + (b - a) * t;
const doux = (t) => 1 - (1 - t) ** 3;

export async function createStage(racine, zone, calme) {
  const [{ THREE, RoomEnvironment, driftCar, rallyeCar, motoBike, volleyJoueur, volleyBallon }, cubes] = await Promise.all([
    import('./models/vehicules.js'),
    fetch('models/chantier.json').then((r) => {
      if (!r.ok) throw new Error(`chantier.json : ${r.status}`);
      return r.json();
    }),
  ]);

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.className = 'scene';
  canvas.setAttribute('aria-hidden', 'true');
  racine.append(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3a30, 1.6));
  const soleil = new THREE.DirectionalLight(0xfff2dd, 2.4);
  soleil.position.set(0.5, 1, 0.8);
  scene.add(soleil);
  const camera = new THREE.PerspectiveCamera(24, 1, 1, 20000);

  // ---- petits éclats qui volent autour de l'objet ------------------------
  const alea = (a, b) => a + Math.random() * (b - a);
  function eclats({ nombre, geometrie, couleurs, naissance, vitesse, gravite = 0, duree, taille }) {
    const groupe = new THREE.Group();
    const grains = Array.from({ length: nombre }, (_, i) => {
      const mesh = new THREE.Mesh(geometrie, new THREE.MeshLambertMaterial({ color: couleurs[i % couleurs.length], flatShading: true, transparent: true }));
      groupe.add(mesh);
      return { mesh, age: (i / nombre) * duree, p: new THREE.Vector3(), v: new THREE.Vector3() };
    });
    const naitre = (g) => {
      g.p.set(...naissance(alea));
      g.v.set(...vitesse(alea));
    };
    grains.forEach(naitre);
    return {
      groupe,
      avancer(dt) {
        for (const g of grains) {
          g.age += dt;
          if (g.age > duree) {
            g.age -= duree;
            naitre(g);
          }
          const t = g.age / duree;
          g.mesh.position.copy(g.p).addScaledVector(g.v, g.age);
          g.mesh.position.y -= 0.5 * gravite * g.age * g.age;
          g.mesh.rotation.set(g.age * 5, g.age * 3, 0);
          g.mesh.scale.setScalar(taille(t));
          g.mesh.material.opacity = Math.min(1, (1 - t) * 2.5);
        }
      },
    };
  }

  // Centre l'objet et ramène sa plus grande largeur au sol à 1.
  function normaliser(objet) {
    const boite = new THREE.Box3().setFromObject(objet);
    const centre = boite.getCenter(new THREE.Vector3());
    const dim = boite.getSize(new THREE.Vector3());
    const cale = new THREE.Group();
    cale.add(objet);
    objet.position.sub(centre);
    cale.scale.setScalar(1 / Math.max(dim.x, dim.z));
    return { cale, hauteur: dim.y / Math.max(dim.x, dim.z) };
  }

  function voxels(liste, decalage) {
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), liste.length);
    const m = new THREE.Matrix4();
    const couleur = new THREE.Color();
    liste.forEach(([x, y, z, c], i) => {
      m.makeTranslation(x + decalage, z, y + decalage);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, couleur.set(c));
    });
    return mesh;
  }

  // ---- les cinq objets : avant = +z ------------------------------------
  const FABRIQUES = {
    drift() {
      const { cale, hauteur } = normaliser(driftCar());
      const fumee = eclats({
        nombre: 26, geometrie: new THREE.IcosahedronGeometry(1, 0), couleurs: [0xf4f1ea, 0xd9d5cc], duree: 1.1,
        naissance: (r) => [r(-0.24, 0.24), -hauteur / 2 + r(0, 0.05), r(-0.42, -0.3)],
        vitesse: (r) => [r(-0.3, 0.3), r(0.05, 0.35), r(-0.55, -0.2)],
        taille: (t) => 0.012 + Math.sin(t * Math.PI) * 0.045,
      });
      return {
        objet: new THREE.Group().add(cale, fumee.groupe), eclats: fumee,
        vivre(t, p) {
          cale.rotation.y = Math.sin(t * 2.2) * 0.14 * p;
          cale.rotation.z = Math.sin(t * 2.2 + 1) * 0.03 * p;
        },
      };
    },
    rallye() {
      const voiture = rallyeCar();
      voiture.rotation.y = -Math.PI / 2; // le jeu avance vers +x
      const { cale, hauteur } = normaliser(voiture);
      const graviers = eclats({
        nombre: 34, geometrie: new THREE.DodecahedronGeometry(1, 0), couleurs: [0xb4946a, 0x8a6f4e, 0xd2b58a], duree: 0.9, gravite: 1.8,
        naissance: (r) => [r(-0.25, 0.25), -hauteur / 2, r(-0.45, -0.25)],
        vitesse: (r) => [r(-0.55, 0.55), r(0.35, 1), r(-0.8, -0.2)],
        taille: (t) => 0.028 * (1 - t * 0.5),
      });
      return {
        objet: new THREE.Group().add(cale, graviers.groupe), eclats: graviers,
        vivre(t, p) {
          // un saut toutes les deux secondes
          const saut = Math.max(0, Math.sin(t * Math.PI)) ** 2;
          cale.position.y = saut * 0.11 * p;
          cale.rotation.x = -Math.sin(t * Math.PI * 2) * 0.06 * saut * p;
        },
      };
    },
    moto() {
      const moto = motoBike();
      const cadre = new THREE.Group().add(moto.root);
      moto.root.position.set(0, 0, 0);
      moto.root.rotation.set(0, 0, 0);
      cadre.rotation.y = -Math.PI / 2; // le jeu avance vers +x
      const { cale, hauteur } = normaliser(cadre);
      const poussiere = eclats({
        nombre: 22, geometrie: new THREE.TetrahedronGeometry(1, 0), couleurs: [0xd7b98c, 0xa98d66], duree: 0.8, gravite: 0.5,
        naissance: (r) => [r(-0.05, 0.05), -hauteur / 2, r(-0.45, -0.35)],
        vitesse: (r) => [r(-0.2, 0.2), r(0.05, 0.5), r(-0.9, -0.3)],
        taille: (t) => 0.035 * (1 - t * 0.6),
      });
      return {
        objet: new THREE.Group().add(cale, poussiere.groupe), eclats: poussiere,
        vivre(t, p) {
          // le wheelie : rotation autour de l'axe arrière, comme dans le jeu
          moto.pitch.rotation.z = (0.62 + Math.sin(t * 3) * 0.08) * p;
          moto.frontWheel.rotation.z = -t * 6;
          moto.rearWheel.rotation.z = -t * 14;
        },
      };
    },
    chantier() {
      const pas = voxels(cubes.pad, -15.5);
      const fusee = voxels(cubes.rocket, -3.5);
      fusee.position.y = 3;
      const ensemble = new THREE.Group().add(pas, fusee);
      ensemble.scale.setScalar(1 / 32);
      // La normalisation se fait sur le pas de tir : la fusée peut ensuite décoller librement.
      const cale = new THREE.Group().add(ensemble);
      ensemble.position.y = -0.2;
      const flamme = eclats({
        nombre: 40, geometrie: new THREE.BoxGeometry(1, 1, 1), couleurs: [0xff7a3a, 0xffbd7a, 0xffd37f, 0xdcdde4], duree: 0.55,
        naissance: (r) => [r(-0.04, 0.04), 0, r(-0.04, 0.04)],
        vitesse: (r) => [r(-0.28, 0.28), r(-0.9, -0.4), r(-0.28, 0.28)],
        taille: (t) => 0.045 * (1 - t * 0.7),
      });
      return {
        objet: new THREE.Group().add(cale, flamme.groupe), eclats: flamme,
        vivre(t, p) {
          const vol = doux(Math.max(0, p - 0.35) / 0.65);
          const hauteurVol = vol * (13 + Math.sin(t * 2.4) * 1.2);
          fusee.position.y = 3 + hauteurVol;
          flamme.groupe.position.y = -0.2 + (3 + hauteurVol) / 32;
          flamme.groupe.visible = vol > 0.02;
        },
      };
    },
    volley() {
      const { corps, bras } = volleyJoueur();
      const ballon = volleyBallon();
      // le joueur du jeu mesure 1,9 m : ici une unité en vaut deux
      const joueur = new THREE.Group().add(corps);
      joueur.scale.setScalar(0.5);
      const cale = new THREE.Group().add(joueur);
      ballon.scale.setScalar(1.1); // grossi, pour qu'on le voie
      const balle = new THREE.Group().add(ballon);
      const sable = eclats({
        nombre: 24, geometrie: new THREE.TetrahedronGeometry(1, 0), couleurs: [0xf0cf7a, 0xe8b95a, 0xf7dfa0], duree: 0.7, gravite: 1.6,
        naissance: (r) => [r(-0.16, 0.16), -0.62, r(-0.12, 0.12)],
        vitesse: (r) => [r(-0.55, 0.55), r(0.2, 0.7), r(-0.55, 0.55)],
        taille: (t) => 0.028 * (1 - t * 0.6),
      });
      // les poses de bras du jeu : armé puis frappe (bras gauche, bras droit)
      const ARME = [[-Math.PI + 0.05, 0.1], [-Math.PI - 0.5, 0]];
      const FRAPPE = [[-0.5, -0.1], [-0.7, 0]];
      const FRAPPE_A = 0.55; // instant de la frappe dans le cycle
      const borne = (x) => Math.min(1, Math.max(0, x));
      return {
        objet: new THREE.Group().add(cale, balle, sable.groupe), eclats: sable,
        vivre(t, p) {
          const c = (t / 1.8) % 1; // un smash toutes les 1,8 s
          const saut = Math.sin(borne((c - 0.2) / 0.7) * Math.PI) * 0.22 * p;
          // le bras frappe d'un coup sec, puis se réarme
          const f = doux(borne((c - FRAPPE_A + 0.04) / 0.12)) * (1 - borne((c - 0.82) / 0.18));
          bras.forEach((noeud, i) => {
            noeud.rotation.x = melange(ARME[i][0], FRAPPE[i][0], f) * p;
            noeud.rotation.z = (i === 0 ? -1 : 1) * melange(ARME[i][1], FRAPPE[i][1], f);
          });
          cale.position.y = -0.62 + saut;
          cale.rotation.x = melange(-0.2, 0.25, f) * p;
          // le ballon descend sur la main qui frappe (x négatif), puis part vers l'avant
          if (c < FRAPPE_A) {
            const a = c / FRAPPE_A;
            balle.position.set(-0.2, 0.54 + (1 - a) ** 2 * 0.24, 0.08);
          } else {
            const v = (c - FRAPPE_A) / (1 - FRAPPE_A);
            balle.position.set(-0.2 + v * 0.2, 0.54 - v * 1.05, 0.08 + v * 1.1);
          }
          balle.rotation.set(t * 5, t * 2, 0);
          balle.visible = p > 0.5;
        },
      };
    },
  };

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
    if (nom !== 'chantier') fabrique.eclats.groupe.visible = p > 0.5; // la fusée gère sa flamme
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
        if (!objets.has(nom)) objets.set(nom, FABRIQUES[nom]());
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
