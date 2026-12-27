// Sauvegarde des réglages : un seul fichier JSON, écrit proprement (jamais à moitié)
const fs = require('node:fs');
const path = require('node:path');

const DOSSIER = process.env.DOSSIER_DONNEES || path.join(__dirname, '..', 'donnees');
const FICHIER = path.join(DOSSIER, 'serveurs.json');

const defaut = () => ({
  couleur: '#e01226',
  proprios: [],              // personnes qui ont les mêmes droits que le propriétaire sur l'anti-raid
  salons: { logs: null, mod: null, raid: null, tickets: null, bienvenue: null, depart: null },
  roles: { staff: null, auto: null },
  bienvenue: 'Bienvenue {membre} sur **{serveur}** ! Tu es notre membre n°{nombre}.',
  depart: '**{pseudo}** nous a quittés. On est maintenant {nombre}.',
  verification: { role: null },
  raid: {
    whitelist: [],
    modules: { arrivees: true, nuke: true, bots: true, spam: true, liens: true, mentions: true },
    arrivees: { nombre: 8, secondes: 10, action: 'kick', duree: 10 },
    ageCompte: 0,
    nuke: { limite: 3, secondes: 20, sanction: 'derank' },
    spam: { messages: 6, secondes: 5, mute: 10 },
    mentionsMax: 5,
    fin: 0,
  },
  verrou: null,
  avertissements: {},        // { idMembre: [{ id, raison, par, date }] }
  paliers: { mute: 3, kick: 5 },
  tickets: {
    numero: 0, max: 1, categorie: null,
    message: 'Choisis la raison de ta demande dans le menu ci-dessous. Un membre du staff te répondra dès que possible.',
    types: [
      { id: 'support', nom: 'Support', emoji: '🛠️', description: "Une question ou besoin d'aide", role: null },
      { id: 'report', nom: 'Signalement', emoji: '🚨', description: 'Signaler un joueur ou un membre', role: null },
      { id: 'illegal', nom: 'Dossier illégal', emoji: '🔫', description: 'Gang, orga, dossier illégal', role: null },
      { id: 'legal', nom: 'Dossier légal', emoji: '💼', description: 'Entreprise, service public', role: null },
      { id: 'boutique', nom: 'Boutique', emoji: '🛒', description: 'Achat ou problème de paiement', role: null },
    ],
    ouverts: {},             // { idSalon: { membre, type, numero, date, pris, ferme } }
  },
  fivem: { adresse: null, salon: null, message: null },
});

const estObjet = (x) => x && typeof x === 'object' && !Array.isArray(x);
function completer(base, ajout) {
  for (const [k, v] of Object.entries(ajout || {})) {
    if (['__proto__', 'constructor', 'prototype'].includes(k)) continue;
    base[k] = estObjet(base[k]) && estObjet(v) ? completer(base[k], v) : v;
  }
  return base;
}

let donnees = {};
fs.mkdirSync(DOSSIER, { recursive: true });
if (fs.existsSync(FICHIER)) {
  try {
    donnees = JSON.parse(fs.readFileSync(FICHIER, 'utf8'));
  } catch {
    const copie = `${FICHIER}.abime-${Date.now()}`;
    fs.copyFileSync(FICHIER, copie);
    console.error(`[base] Le fichier de réglages était abîmé. Copie gardée ici : ${copie}`);
  }
}

const pret = new Set();
function lire(idServeur) {
  if (!pret.has(idServeur)) {
    donnees[idServeur] = completer(defaut(), donnees[idServeur]);
    pret.add(idServeur);
  }
  return donnees[idServeur];
}

function ecrire() {
  const tmp = `${FICHIER}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(donnees, null, 2));
  fs.renameSync(tmp, FICHIER);
}
let attente = null;
function sauver() {
  if (attente) return;
  attente = setTimeout(() => {
    attente = null;
    try { ecrire(); } catch (e) { console.error('[base] Sauvegarde impossible :', e.message); }
  }, 300);
}
function sauverMaintenant() {
  if (attente) { clearTimeout(attente); attente = null; }
  ecrire();
}

module.exports = { lire, sauver, sauverMaintenant };
