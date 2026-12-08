// La page : le manège d'ouverture, les chapitres des jeux, puis le launcher.
// Sans script ou sans WebGL, tout reste lisible : captures, textes et liens.
import { createStage } from './scene.js';
import { creerManege, creerChapitres } from './vitrine.js';
import { borne, chargerModeles } from './modeles.js';

const calme = matchMedia('(prefers-reduced-motion: reduce)');
const indisponible = (erreur) => {
  console.warn('3D indisponible :', erreur);
  return null;
};

// Un seul état « pause » pour les deux scènes de la vitrine.
let arrete = false;
const scenes = [];
const arrets = [...document.querySelectorAll('[data-arret]')];
function arreter(valeur) {
  arrete = valeur;
  for (const bouton of arrets) bouton.textContent = arrete ? 'Reprendre' : 'Pause';
  for (const scene of scenes) scene.pauser(arrete);
}
function suivreLaPause(scene) {
  scenes.push(scene);
  scene.pauser(arrete);
}
for (const bouton of arrets) bouton.addEventListener('click', () => arreter(!arrete));

// Appelle une seule fois « faire » quand l'élément approche de l'écran.
function aLApproche(element, faire) {
  const veille = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    veille.disconnect();
    faire();
  }, { rootMargin: '100% 0px' });
  veille.observe(element);
}

// =====================================================================
// 0. L'écran de chargement : six crans qui suivent le vrai chargement,
//    puis un rideau qui se lève sur la page.
// =====================================================================
const AU_MOINS = 1200; // assez pour voir l'animation, depuis l'ouverture de la page (ms)
const AU_PLUS = 6000; // au-delà, on montre la page sans attendre la 3D (ms)
const pause = (ms) => new Promise((suite) => setTimeout(suite, ms));

async function accueillir(manegePret) {
  const page = document.documentElement;
  if (!page.classList.contains('en-chargement')) return;
  clearTimeout(window.filet);

  const crans = [...document.querySelectorAll('.chargement__crans i')];
  let allumes = 0;
  const allumer = (n) => {
    allumes = Math.max(allumes, n);
    crans.forEach((cran, i) => cran.classList.toggle('plein', i < allumes));
  };
  allumer(1);
  document.fonts.ready.then(() => allumer(2));
  chargerModeles().then(() => allumer(4), () => {}); // le module 3D et ses données

  const manege = await Promise.race([manegePret, pause(AU_PLUS)]);
  allumer(crans.length);
  await pause(Math.max(450, AU_MOINS - performance.now())); // le temps de voir le dernier cran

  manege?.entrer();
  page.classList.add('en-sortie', 'en-entree');
  await pause(1100);
  page.classList.remove('en-chargement', 'en-sortie');
  await pause(1100);
  page.classList.remove('en-entree');
}

// =====================================================================
// 1. Le manège d'ouverture
// =====================================================================
const PAS = 4500; // temps passé sur chaque jeu (ms)

async function ouverture() {
  const section = document.getElementById('accueil');
  const choix = [...section.querySelectorAll('[data-choix]')];
  const noms = choix.map((b) => b.dataset.choix);
  let survol = false;
  let focus = false;

  const liste = section.querySelector('.selecteur__jeux');
  const marquer = (nom) => {
    section.dataset.actif = nom;
    for (const b of choix) b.setAttribute('aria-pressed', String(b.dataset.choix === nom));
    // sur écran étroit, la liste suit le jeu choisi, sans faire bouger la page
    const bouton = choix[noms.indexOf(nom)].getBoundingClientRect();
    const boite = liste.getBoundingClientRect();
    const ecart = bouton.left - boite.left - (boite.width - bouton.width) / 2;
    liste.scrollBy({ left: ecart, behavior: calme.matches ? 'auto' : 'smooth' });
  };

  const manege = await creerManege(document.getElementById('manege'), noms, calme, {
    surChoix: marquer,
    surOuverture: (nom) => document.getElementById(`jeu-${nom}`).scrollIntoView({ behavior: calme.matches ? 'auto' : 'smooth' }),
  }).catch(indisponible);
  if (!manege) return;
  section.classList.add('avec-3d');
  suivreLaPause(manege);

  let rendezVous = 0;
  const attendre = () => {
    clearTimeout(rendezVous);
    rendezVous = setTimeout(() => {
      if (!arrete && !survol && !focus && !manege.enPrise() && !document.hidden && !calme.matches) manege.suivant();
      attendre();
    }, PAS);
  };

  choix.forEach((bouton, i) => bouton.addEventListener('click', () => {
    manege.choisir(i);
    attendre();
  }));
  // le manège attend tant qu'on le regarde de près
  for (const zone of section.querySelectorAll('[data-retient]')) {
    zone.addEventListener('pointerenter', () => (survol = true));
    zone.addEventListener('pointerleave', () => (survol = false));
    zone.addEventListener('focusin', (e) => (focus = !e.target.hasAttribute('data-arret') && e.target.matches(':focus-visible')));
    zone.addEventListener('focusout', () => (focus = false));
  }
  attendre();
  return manege;
}

// =====================================================================
// 2. Les chapitres : le défilement pilote la 3D
// =====================================================================
async function chapitres() {
  const section = document.getElementById('jeux');
  const liste = [...section.querySelectorAll('.chapitre')];
  const scene = await creerChapitres(document.getElementById('piste'), calme).catch(indisponible);
  if (!scene) return;
  section.classList.add('avec-3d');
  suivreLaPause(scene);

  let courant = 0;
  let attente = false;
  function suivre() {
    attente = false;
    const etroit = !matchMedia('(min-width: 60rem)').matches;
    const repere = innerHeight * (etroit ? 0.72 : 0.5);
    const boites = liste.map((c) => c.getBoundingClientRect());
    const ecart = (b) => (b.top > repere ? b.top - repere : b.bottom < repere ? repere - b.bottom : 0);
    let i = 0;
    boites.forEach((b, k) => {
      if (ecart(b) < ecart(boites[i])) i = k;
    });
    const boite = boites[i];
    const avance = borne((innerHeight - boite.top) / (innerHeight + boite.height));
    section.dataset.actif = liste[i].dataset.jeu;
    scene.montrer(liste[i].dataset.jeu, avance, Math.sign(i - courant));
    courant = i;
  }
  const demander = () => {
    if (attente) return;
    attente = true;
    requestAnimationFrame(suivre);
  };
  addEventListener('scroll', demander, { passive: true });
  addEventListener('resize', demander);
  suivre();
}

// =====================================================================
// 3. Le launcher : choisir un jeu change tout l'écran ;
//    en restant dessus, son véhicule sort de l'image en vraie 3D.
// =====================================================================
const DELAI = 450; // temps passé sur un jeu avant la sortie 3D (ms)
const INTENTION = 90; // évite de changer de jeu quand la souris ne fait que passer (ms)

function launcher() {
  const racine = document.getElementById('console');
  const rail = racine.querySelector('.rail');
  const vignettes = [...racine.querySelectorAll('.vignette[data-modele]')];
  let stage = null;
  let chargement = null;
  let sortie = 0;
  let survol = 0;
  let visible = false;

  const charger = () => {
    chargement ??= createStage(racine, document.getElementById('cible'), calme)
      .then((s) => (stage = s))
      .catch(indisponible);
    return chargement;
  };

  const actif = () => racine.dataset.actif;

  function programmer(delai = DELAI) {
    clearTimeout(sortie);
    sortie = setTimeout(async () => {
      const nom = actif();
      await charger();
      if (visible && nom === actif()) stage?.sortir(nom);
    }, delai);
  }

  // fait défiler le rail seul, sans bouger la page
  function montrerVignette(v) {
    const r = rail.getBoundingClientRect();
    const b = v.getBoundingClientRect();
    if (b.left < r.left) rail.scrollBy({ left: b.left - r.left });
    else if (b.right > r.right) rail.scrollBy({ left: b.right - r.right });
  }

  function choisir(nom) {
    if (nom === actif()) return;
    stage?.rentrer(true);
    racine.dataset.actif = nom;
    for (const v of vignettes) {
      if (v.dataset.modele === nom) {
        v.setAttribute('aria-current', 'true');
        montrerVignette(v);
      } else v.removeAttribute('aria-current');
    }
    programmer();
  }

  for (const vignette of vignettes) {
    const nom = vignette.dataset.modele;
    vignette.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      survol = setTimeout(() => choisir(nom), INTENTION);
    });
    vignette.addEventListener('pointerleave', () => clearTimeout(survol));
    vignette.addEventListener('focus', () => vignette.matches(':focus-visible') && choisir(nom));
    // Au doigt : le premier toucher choisit le jeu, le second le lance.
    let auDoigt = false;
    vignette.addEventListener('pointerdown', (e) => (auDoigt = e.pointerType === 'touch'));
    vignette.addEventListener('click', (e) => {
      if (!auDoigt || nom === actif()) return;
      e.preventDefault();
      choisir(nom);
    });
  }

  // Flèches gauche et droite, comme sur une console, quand elle est à l'écran.
  addEventListener('keydown', (e) => {
    const pas = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!visible || !pas || e.altKey || e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    const i = vignettes.findIndex((v) => v.dataset.modele === actif());
    const suivante = vignettes[(i + pas + vignettes.length) % vignettes.length];
    choisir(suivante.dataset.modele);
    suivante.focus({ preventScroll: true });
  });

  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch' || !visible) return;
    stage?.suivre((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
  }, { passive: true });

  let retaille = 0;
  addEventListener('resize', () => {
    clearTimeout(retaille);
    retaille = setTimeout(() => stage?.recadrer(), 150);
  });
  addEventListener('pagehide', () => stage?.rentrer(true));
  addEventListener('pageshow', (e) => e.persisted && visible && programmer());

  const heure = document.getElementById('heure');
  const sonner = () => {
    const maintenant = new Date();
    heure.textContent = maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    heure.dateTime = maintenant.toISOString();
  };
  sonner();
  setInterval(sonner, 10000);

  // L'objet ne sort de l'image que lorsque la console est vraiment devant soi.
  new IntersectionObserver(([e]) => {
    const devant = e.intersectionRatio >= 0.6;
    if (devant === visible) return;
    visible = devant;
    if (visible) programmer(600);
    else {
      clearTimeout(sortie);
      stage?.rentrer(true);
    }
  }, { threshold: [0, 0.6] }).observe(racine);
  aLApproche(racine, charger);
}

// La liste des jeux de la barre s'ouvre en CSS ; ici, on la referme après un choix ou avec Échap.
function menuDesJeux() {
  const menu = document.querySelector('.menu');
  const fermer = () => menu.classList.add('est-ferme');
  const rouvrir = () => menu.classList.remove('est-ferme');
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && menu.matches(':hover, :focus-within')) fermer();
  });
  menu.addEventListener('click', (e) => {
    const lien = e.target.closest('a');
    if (!lien) return;
    fermer();
    lien.blur();
  });
  menu.addEventListener('pointerenter', rouvrir);
  menu.addEventListener('pointerleave', rouvrir);
  menu.addEventListener('focusin', (e) => !menu.contains(e.relatedTarget) && rouvrir());
}

menuDesJeux();
launcher();
accueillir(ouverture());
aLApproche(document.getElementById('jeux'), chapitres);
