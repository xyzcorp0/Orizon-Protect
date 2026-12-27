const { EmbedBuilder, MessageFlags, PermissionFlagsBits: P } = require('discord.js');
const db = require('./db');

const couper = (t, n) => { t = String(t ?? ''); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
const embed = (guild, titre, texte) => {
  const e = new EmbedBuilder().setColor(db.lire(guild.id).couleur);
  if (titre) e.setTitle(couper(titre, 256));
  if (texte) e.setDescription(couper(texte, 4000));
  return e;
};
const prive = (contenu) => (typeof contenu === 'string' ? { content: contenu, flags: MessageFlags.Ephemeral } : { ...contenu, flags: MessageFlags.Ephemeral });

// Répond même si l'interaction a déjà été différée ou répondue
async function repondre(i, contenu) {
  const c = typeof contenu === 'string' ? { content: contenu } : contenu;
  if (i.deferred && !i.replied) return i.editReply(c);
  if (i.replied) return i.followUp(prive(c));
  return i.reply(prive(c));
}

// Propriétaire du serveur, ou personne ajoutée avec /config proprio
const estProprio = (guild, id) => guild.ownerId === id || db.lire(guild.id).proprios.includes(id);
const estBlanc = (guild, id) => id === guild.client.user.id || estProprio(guild, id) || db.lire(guild.id).raid.whitelist.includes(id);
function estStaff(membre) {
  const s = db.lire(membre.guild.id).roles.staff;
  return membre.permissions.has(P.ManageMessages) || estProprio(membre.guild, membre.id) || Boolean(s && membre.roles.cache.has(s));
}

async function salon(guild, id) {
  if (!id) return null;
  const s = guild.channels.cache.get(id) ?? await guild.channels.fetch(id).catch(() => null);
  return s?.isTextBased() ? s : null;
}

// type : 'logs' | 'mod' | 'raid' | 'tickets' (si le salon n'est pas réglé, ça part dans les logs généraux)
async function log(guild, type, message) {
  const c = db.lire(guild.id).salons;
  const s = await salon(guild, c[type]) ?? await salon(guild, c.logs);
  if (!s) return null;
  const corps = message instanceof EmbedBuilder ? { embeds: [message.setTimestamp()] } : message;
  return s.send({ allowedMentions: { parse: [] }, ...corps }).catch((e) => console.error(`[logs] ${guild.name} : ${e.message}`));
}

function duree(texte) {
  const m = /^\s*(\d{1,4})\s*(s|sec|m|min|h|j|d)\s*$/i.exec(texte || '');
  if (!m) return null;
  const u = m[2].toLowerCase();
  return Number(m[1]) * { s: 1e3, sec: 1e3, m: 6e4, min: 6e4, h: 36e5, j: 864e5, d: 864e5 }[u];
}
function dureeTexte(ms) {
  const s = Math.round(ms / 1e3);
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.round(s / 360) / 10} h`.replace('.', ',');
  return `${Math.round(s / 8640) / 10} j`.replace('.', ',');
}

const remplir = (texte, membre) => texte
  .replaceAll('{membre}', `<@${membre.id}>`)
  .replaceAll('{pseudo}', membre.user.username)
  .replaceAll('{serveur}', membre.guild.name)
  .replaceAll('{nombre}', String(membre.guild.memberCount));

module.exports = { couper, embed, prive, repondre, estProprio, estBlanc, estStaff, salon, log, duree, dureeTexte, remplir };
