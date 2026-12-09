// Les objets 3D des jeux, partagés par la vitrine (manège, chapitres) et le launcher.
// Chaque fabrique rend un objet neuf : { objet, eclats, sol, vivre(t, p) }.
// « avant » = +z, la plus grande largeur au sol vaut 1, « sol » est la hauteur du plancher.

export const melange = (a, b, t) => a + (b - a) * t;
export const doux = (t) => 1 - (1 - t) ** 3;
export const borne = (x) => Math.min(1, Math.max(0, x));

let chargement = null;

// Le module 3D pèse lourd : il n'est téléchargé qu'une fois, à la première demande.
export function chargerModeles() {
  chargement ??= Promise.all([
    import('./models/vehicules.js'),
    fetch('models/chantier.json').then((r) => {
      if (!r.ok) throw new Error(`chantier.json : ${r.status}`);
      return r.json();
    }),
  ]).then(([modules, cubes]) => atelier(modules, cubes));
  return chargement;
}

function atelier({ THREE, RoomEnvironment, driftCar, rallyeCar, motoBike, volleyJoueur, volleyBallon, raceMonoplace }, cubes) {
  // Un canvas WebGL transparent et sa scène éclairée.
  function studio(options = {}) {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, ...options });
    renderer.setClearColor(0x000000, 0);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.5;
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x4a3a30, 1.6));
    const soleil = new THREE.DirectionalLight(0xfff2dd, 2.4);
    soleil.position.set(0.5, 1, 0.8);
    scene.add(soleil);
    return { renderer, scene };
  }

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
    function avancer(dt) {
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
    }
    avancer(0);
    return { groupe, avancer };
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

  // ---- les objets des jeux ----------------------------------------------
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
        objet: new THREE.Group().add(cale, fumee.groupe), eclats: fumee, sol: -hauteur / 2,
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
        objet: new THREE.Group().add(cale, graviers.groupe), eclats: graviers, sol: -hauteur / 2,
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
        objet: new THREE.Group().add(cale, poussiere.groupe), eclats: poussiere, sol: -hauteur / 2,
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
        objet: new THREE.Group().add(cale, flamme.groupe), eclats: flamme, sol: -0.216, flammePropre: true,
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
      return {
        objet: new THREE.Group().add(cale, balle, sable.groupe), eclats: sable, sol: -0.62,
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
    // La monoplace de Race Club, construite par le jeu : sa fonction maj() fait rouler et braquer les roues.
    race() {
      const voiture = raceMonoplace();
      // maj() replace la voiture à l'origine : on la centre par un groupe à part
      const { cale, hauteur } = normaliser(new THREE.Group().add(voiture.groupe));
      const etincelles = eclats({
        nombre: 18, geometrie: new THREE.TetrahedronGeometry(1, 0), couleurs: [0xffd23f, 0xff9a3c, 0xfff2dd], duree: 0.5, gravite: 1.4,
        naissance: (r) => [r(-0.1, 0.1), -hauteur / 2 + 0.01, r(-0.5, -0.42)],
        vitesse: (r) => [r(-0.25, 0.25), r(0.05, 0.35), r(-0.7, -0.3)],
        taille: (t) => 0.014 * (1 - t * 0.6),
      });
      let roule = 0;
      let avant = 0;
      return {
        objet: new THREE.Group().add(cale, etincelles.groupe), eclats: etincelles, sol: -hauteur / 2,
        vivre(t, p) {
          // le chemin parcouru s'additionne : l'allure suit p sans saut
          roule += Math.min(0.1, Math.max(0, t - avant)) * 30 * p;
          avant = t;
          voiture.maj({
            x: 0, z: 0, heading: 0, surface: 'piste', wheelSpin: roule,
            steer: Math.sin(t * 1.3) * 0.25 * p, ay: Math.sin(t * 1.3) * 9 * p, ax: Math.sin(t * 2.1) * 5 * p,
          });
        },
      };
    },
    // Tanks! est dessiné en 2D : le char reprend les mesures et les couleurs
    // de drawTankShape (en pixels du jeu), avec des hauteurs ajoutées ici.
    tanks() {
      const char = new THREE.Group();
      // Une chenille, vue de côté : deux lignes droites et deux demi-cercles autour des roues d'extrémité.
      const AXE = 13.5; // les roues d'extrémité sont à ± AXE
      const RAYON = 4.4;
      const CENTRE = 5.1; // hauteur des essieux
      const DROIT = 2 * AXE;
      const COURBE = Math.PI * RAYON;
      const TOUR_COMPLET = 2 * (DROIT + COURBE);
      const PATINS = 24;
      // place un patin à l'abscisse s de la boucle : dessus vers l'avant, dessous vers l'arrière
      function poser(patin, s) {
        let y;
        let z;
        let angle;
        if (s < DROIT) {
          [y, z, angle] = [CENTRE + RAYON, -AXE + s, 0];
        } else if (s < DROIT + COURBE) {
          angle = (s - DROIT) / RAYON;
          [y, z] = [CENTRE + RAYON * Math.cos(angle), AXE + RAYON * Math.sin(angle)];
        } else if (s < 2 * DROIT + COURBE) {
          [y, z, angle] = [CENTRE - RAYON, AXE - (s - DROIT - COURBE), Math.PI];
        } else {
          angle = Math.PI + (s - 2 * DROIT - COURBE) / RAYON;
          [y, z] = [CENTRE + RAYON * Math.cos(angle), -AXE + RAYON * Math.sin(angle)];
        }
        patin.position.set(patin.position.x, y, z);
        patin.rotation.x = angle;
      }

      const patins = [];
      const roues = [];
      const jante = new THREE.CylinderGeometry(3.7, 3.7, 6.4, 16).rotateZ(Math.PI / 2);
      const gomme = new THREE.MeshLambertMaterial({ color: 0x555d70 });
      for (const x of [-12.5, 12.5]) {
        for (let i = 0; i < PATINS; i++) {
          // un patin sur deux plus clair, pour qu'on lise le défilement
          const patin = bloc(9, 1.4, 2.6, i % 2 ? 0x23262f : 0x484f60, x, 0, 0);
          patins.push({ patin, depart: (i / PATINS) * TOUR_COMPLET });
          char.add(patin);
        }
        for (const z of [-AXE, -AXE / 3, AXE / 3, AXE]) {
          // le rayon en travers rend la rotation visible
          const roue = new THREE.Group().add(new THREE.Mesh(jante, gomme), bloc(7.2, 1.3, 5.6, 0xb8c0d4));
          roue.position.set(x, CENTRE, z);
          roues.push(roue);
          char.add(roue);
        }
      }
      let parcouru = 0;
      let avant = 0;
      function rouler(d) {
        for (const { patin, depart } of patins) poser(patin, (depart + d) % TOUR_COMPLET);
        for (const roue of roues) roue.rotation.x = d / RAYON;
      }
      rouler(0);

      // la caisse passe entre les chenilles, son pont les recouvre
      char.add(bloc(15.4, 6, 30, 0x2f6fd6, 0, 7.8, 0), bloc(21, 3.7, 30, 0x2f6fd6, 0, 12.65, 0));

      const tourelle = new THREE.Group();
      tourelle.position.y = 14.5;
      const dome = new THREE.Mesh(new THREE.CylinderGeometry(8, 9.5, 8, 16), new THREE.MeshLambertMaterial({ color: 0x2f6fd6 }));
      dome.position.y = 4;
      const trappe = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 1.2, 16), new THREE.MeshLambertMaterial({ color: 0xf2f4fa }));
      trappe.position.y = 8.4;
      const fut = (rayon, longueur, z) => {
        const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rayon, rayon, longueur, 12), new THREE.MeshLambertMaterial({ color: 0x173f86 }));
        mesh.rotation.x = Math.PI / 2;
        mesh.position.set(0, 4, z);
        return mesh;
      };
      const canon = new THREE.Group().add(fut(3.4, 18, 14), fut(4.6, 6, 22.5));
      const obus = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), new THREE.MeshLambertMaterial({ color: 0xfff2dd, emissive: 0x7a5a20 }));
      const fumee = eclats({
        nombre: 18, geometrie: new THREE.IcosahedronGeometry(1, 0), couleurs: [0xffd37f, 0xff9a3c, 0xe9e7e0], duree: 0.6,
        naissance: (r) => [r(-2, 2), 4 + r(-2, 2), 27],
        vitesse: (r) => [r(-14, 14), r(-4, 16), r(4, 28)],
        taille: (t) => 0.6 + Math.sin(t * Math.PI) * 2.2,
      });
      tourelle.add(dome, trappe, canon, obus);
      // la fumée suit la tourelle, mais reste à part pour pouvoir être masquée
      const bouche = new THREE.Group().add(fumee.groupe);
      bouche.position.y = tourelle.position.y;
      char.add(tourelle);

      const echelle = 1 / 43.5; // du bout des chenilles au bout du canon
      const interieur = new THREE.Group().add(char, bouche);
      interieur.scale.setScalar(echelle);
      interieur.position.set(0, -0.26, -3.75 * echelle);
      return {
        objet: new THREE.Group().add(interieur), eclats: { groupe: bouche, avancer: fumee.avancer }, sol: -0.26,
        vivre(t, p) {
          const c = (t / 1.6) % 1; // un tir toutes les 1,6 s
          tourelle.rotation.y = Math.sin(t * 0.9) * 0.7 * p;
          bouche.rotation.y = tourelle.rotation.y;
          canon.position.z = -4 * Math.max(0, 1 - c / 0.2) * p; // le recul
          obus.position.set(0, 4, 26 + c * 90);
          obus.visible = p > 0.5 && c < 0.45;
          // on additionne le chemin parcouru : l'allure suit p sans faire sauter les patins
          parcouru += Math.min(0.1, Math.max(0, t - avant)) * 20 * p;
          avant = t;
          rouler(parcouru);
        },
      };
    },
  };

  // ---- le bout de terrain de chaque jeu, sous son objet -------------------
  const SOLS = { drift: 0x2b2d36, rallye: 0x7a5a3c, moto: 0x34353d, chantier: 0x23242c, volley: 0xdcb362, tanks: 0xd9d5cc, race: 0x5a8f3c };
  const bloc = (l, h, p, couleur, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(l, h, p), new THREE.MeshLambertMaterial({ color: couleur }));
    mesh.position.set(x, y, z);
    return mesh;
  };

  // Un plateau hexagonal dont le dessus est à y = 0, cerclé de la couleur du jeu.
  function ile(nom, teinte) {
    const groupe = new THREE.Group();
    const dessus = new THREE.Mesh(
      new THREE.CylinderGeometry(0.74, 0.74, 0.05, 6),
      new THREE.MeshLambertMaterial({ color: SOLS[nom], flatShading: true }),
    );
    dessus.position.y = -0.025;
    const liseré = new THREE.Mesh(
      new THREE.CylinderGeometry(0.76, 0.7, 0.09, 6),
      new THREE.MeshLambertMaterial({ color: teinte, flatShading: true }),
    );
    liseré.position.y = -0.095;
    const socle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.66, 0.34, 0.28, 6),
      new THREE.MeshLambertMaterial({ color: 0x191b22, flatShading: true }),
    );
    socle.position.y = -0.28;
    groupe.add(dessus, liseré, socle);

    if (nom === 'drift') {
      // traces de pneus en arc
      for (const rayon of [0.38, 0.52]) {
        const trace = new THREE.Mesh(new THREE.RingGeometry(rayon, rayon + 0.035, 24, 1, 0.4, 3.6), new THREE.MeshBasicMaterial({ color: 0x0c0d11 }));
        trace.rotation.x = -Math.PI / 2;
        trace.position.y = 0.002;
        groupe.add(trace);
      }
    } else if (nom === 'moto') {
      for (let z = -0.45; z <= 0.45; z += 0.3) groupe.add(bloc(0.04, 0.004, 0.16, 0xf0ede4, 0.24, 0.002, z));
    } else if (nom === 'rallye') {
      for (let i = 0; i < 14; i++) {
        const a = i * 2.4;
        const r = 0.3 + ((i * 7) % 5) * 0.07;
        groupe.add(bloc(0.05, 0.04, 0.05, 0x5e432c, Math.cos(a) * r, 0.015, Math.sin(a) * r));
      }
    } else if (nom === 'volley') {
      // le filet, derrière le joueur
      for (const x of [-0.52, 0.52]) groupe.add(bloc(0.035, 0.62, 0.035, 0xe9e7e0, x, 0.31, -0.3));
      for (const y of [0.4, 0.5, 0.6]) groupe.add(bloc(1.04, 0.012, 0.012, 0xe9e7e0, 0, y, -0.3));
      for (let x = -0.4; x <= 0.41; x += 0.133) groupe.add(bloc(0.008, 0.2, 0.008, 0xe9e7e0, x, 0.5, -0.3));
    } else if (nom === 'race') {
      // un bout de piste : bitume, puis vibreurs rouge et blanc
      groupe.add(bloc(0.7, 0.008, 1, 0x2a2c33, 0, 0.004, 0));
      for (let i = 0; i < 10; i++) {
        for (const s of [-1, 1]) groupe.add(bloc(0.05, 0.012, 0.1, i % 2 ? 0xf2f2f2 : 0xd8282e, s * 0.375, 0.006, -0.45 + i * 0.1));
      }
    }
    return groupe;
  }

  return { THREE, studio, ile, creer: (nom) => FABRIQUES[nom]() };
}
