// Le launcher : choisir un jeu change tout l'écran ; en restant dessus,
// son véhicule sort de l'image en vraie 3D.
// Sans script ou sans WebGL, le rail reste une liste de liens.
import { createStage } from './scene.js';

const DELAI = 450; // temps passé sur un jeu avant la sortie 3D (ms)
const INTENTION = 90; // évite de changer de jeu quand la souris ne fait que passer (ms)
const racine = document.getElementById('console');
const vignettes = [...document.querySelectorAll('.vignette[data-modele]')];
const calme = matchMedia('(prefers-reduced-motion: reduce)');

let stage = null;
let sortie = 0;
let survol = 0;

// Le module 3D pèse lourd : il se charge à part, sans bloquer la page.
const chargement = createStage(racine, document.getElementById('cible'), calme)
  .then((s) => (stage = s))
  .catch((erreur) => {
    console.warn('3D indisponible :', erreur);
    return null;
  });

const actif = () => racine.dataset.actif;

function programmer(delai = DELAI) {
  clearTimeout(sortie);
  sortie = setTimeout(async () => {
    const nom = actif();
    await chargement;
    if (nom === actif()) stage?.sortir(nom);
  }, delai);
}

function choisir(nom) {
  if (nom === actif()) return;
  stage?.rentrer(true);
  racine.dataset.actif = nom;
  for (const v of vignettes) {
    if (v.dataset.modele === nom) {
      v.setAttribute('aria-current', 'true');
      v.scrollIntoView({ block: 'nearest', inline: 'nearest' });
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

// Flèches gauche et droite, comme sur une console.
addEventListener('keydown', (e) => {
  const pas = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
  if (!pas || e.altKey || e.ctrlKey || e.metaKey) return;
  e.preventDefault();
  const i = vignettes.findIndex((v) => v.dataset.modele === actif());
  const suivante = vignettes[(i + pas + vignettes.length) % vignettes.length];
  choisir(suivante.dataset.modele);
  suivante.focus();
});

addEventListener('pointermove', (e) => {
  if (e.pointerType === 'touch') return;
  stage?.suivre((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1);
}, { passive: true });

let retaille = 0;
addEventListener('resize', () => {
  clearTimeout(retaille);
  retaille = setTimeout(() => stage?.recadrer(), 150);
});
addEventListener('pagehide', () => stage?.rentrer(true));
addEventListener('pageshow', (e) => e.persisted && programmer());

const heure = document.getElementById('heure');
function horloge() {
  const maintenant = new Date();
  heure.textContent = maintenant.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  heure.dateTime = maintenant.toISOString();
}
horloge();
setInterval(horloge, 10000);

programmer(900);
