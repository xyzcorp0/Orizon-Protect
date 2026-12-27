// Surveille ce que font les membres du staff : si l'un d'eux (ou un bot) détruit le serveur,
// il perd ses rôles et ce qui a été supprimé est recréé.
const { AuditLogEvent: A, ChannelType, PermissionFlagsBits: P, PermissionsBitField } = require('discord.js');
const db = require('../db');
const { embed, log, estBlanc } = require('../outils');
const antiraid = require('./antiraid');

const NOMS = {
  [A.ChannelDelete]: 'suppression de salon', [A.ChannelCreate]: 'création de salon',
  [A.RoleDelete]: 'suppression de rôle', [A.RoleCreate]: 'création de rôle',
  [A.MemberBanAdd]: 'bannissement', [A.MemberKick]: 'expulsion', [A.MemberPrune]: 'expulsion en masse',
  [A.WebhookCreate]: 'création de webhook', [A.EmojiDelete]: "suppression d'emoji",
};
const DANGER = [P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.BanMembers, P.KickMembers, P.ManageWebhooks, P.MentionEveryone];

const actions = new Map();      // serveur:auteur -> [{ t, type, cible }]
const punis = new Map();        // serveur:auteur -> date
const salonsSupprimes = new Map();
const rolesSupprimes = new Map();
const recrees = new Map();      // ancien id -> promesse du nouvel id
const detaches = new Map();     // salon -> catégorie qu'il vient de perdre
const garder = (map, id, v) => { map.set(id, { ...v, t: Date.now() }); };

// Quand une catégorie est supprimée, Discord détache ses salons : on retient d'où ils viennent
function salonModifie(avant, apres) {
  if (avant.parentId && !apres.parentId && avant.guild) garder(detaches, apres.id, { parent: avant.parentId });
}
function retenirSalon(c) {
  if (!c.guild || c.isThread?.()) return;
  garder(salonsSupprimes, c.id, {
    id: c.id, nom: c.name, type: c.type, parent: c.parentId ?? detaches.get(c.id)?.parent ?? null, position: c.rawPosition, topic: c.topic, nsfw: c.nsfw,
    lenteur: c.rateLimitPerUser, debit: c.bitrate, places: c.userLimit,
    droits: c.permissionOverwrites?.cache.map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield })) ?? [],
    enfants: c.type === ChannelType.GuildCategory ? c.guild.channels.cache.filter((x) => x.parentId === c.id).map((x) => x.id) : [],
  });
}
function retenirRole(r) {
  garder(rolesSupprimes, r.id, {
    id: r.id, nom: r.name, couleurs: r.colors, hoist: r.hoist, mentionable: r.mentionable, permissions: r.permissions.bitfield, position: r.rawPosition, gere: r.managed,
    membres: r.guild.members.cache.filter((m) => m._roles?.includes(r.id)).map((m) => m.id),
  });
}

// Remplace l'ancien id par le nouveau dans les réglages du bot (logs, tickets, rôle staff...)
function suivre(guild, ancien, nouveau) {
  const c = db.lire(guild.id);
  const parcourir = (o) => {
    for (const k of Object.keys(o)) {
      if (o[k] === ancien) o[k] = nouveau;
      else if (o[k] && typeof o[k] === 'object') parcourir(o[k]);
    }
  };
  [c.salons, c.roles, c.verification, c.tickets.types, c.fivem].forEach(parcourir);
  if (c.tickets.categorie === ancien) c.tickets.categorie = nouveau;
  if (c.tickets.ouverts[ancien]) { c.tickets.ouverts[nouveau] = c.tickets.ouverts[ancien]; delete c.tickets.ouverts[ancien]; }
  db.sauver();
}
const actuel = async (id) => (recrees.has(id) ? recrees.get(id) : id);

function recreerRole(guild, id) {
  if (recrees.has(id)) return recrees.get(id);
  const r = rolesSupprimes.get(id);
  if (!r || r.gere) return Promise.resolve(null);
  const p = (async () => {
    const miennes = guild.members.me.permissions;
    const perms = new PermissionsBitField(r.permissions);
    const n = await guild.roles.create({
      name: r.nom, colors: r.couleurs ?? undefined, hoist: r.hoist, mentionable: r.mentionable,
      permissions: miennes.has(P.Administrator) ? perms.bitfield : perms.bitfield & miennes.bitfield, reason: 'Anti-nuke : rôle recréé',
    });
    await n.setPosition(Math.min(r.position, guild.members.me.roles.highest.position - 1)).catch(() => {});
    suivre(guild, id, n.id);
    (async () => { for (const m of r.membres) await guild.members.cache.get(m)?.roles.add(n.id, 'Anti-nuke : rôle rendu').catch(() => {}); })();
    return n.id;
  })().catch((e) => { console.error('[anti-nuke] rôle :', e.message); recrees.delete(id); return null; });
  recrees.set(id, p);
  return p;
}
function recreerSalon(guild, id) {
  if (recrees.has(id)) return recrees.get(id);
  const s = salonsSupprimes.get(id);
  if (!s) return Promise.resolve(null);
  const p = (async () => {
    // Si sa catégorie a sauté aussi, on la recrée d'abord
    let parent = s.parent;
    if (parent && !guild.channels.cache.has(parent)) parent = await recreerSalon(guild, parent);
    const droits = [];
    for (const d of s.droits) {
      const vrai = await actuel(d.id);
      if (d.type === 1 ? guild.members.cache.has(vrai) : guild.roles.cache.has(vrai)) droits.push({ ...d, id: vrai });
    }
    const n = await guild.channels.create({
      name: s.nom, type: s.type, parent, position: s.position, topic: s.topic ?? undefined, nsfw: s.nsfw ?? undefined,
      rateLimitPerUser: s.lenteur || undefined, bitrate: s.debit ? Math.min(s.debit, guild.maximumBitrate) : undefined, userLimit: s.places || undefined,
      permissionOverwrites: droits, reason: 'Anti-nuke : salon recréé',
    });
    const enfants = new Set([...s.enfants, ...[...detaches].filter(([, d]) => d.parent === id).map(([k]) => k)]);
    for (const e of enfants) await guild.channels.cache.get(e)?.setParent(n.id, { lockPermissions: false }).catch(() => {});
    suivre(guild, id, n.id);
    return n.id;
  })().catch((e) => { console.error('[anti-nuke] salon :', e.message); recrees.delete(id); return null; });
  recrees.set(id, p);
  return p;
}

const attendre = (ms) => new Promise((r) => { setTimeout(r, ms); });
async function restaurer(guild, liste) {
  await attendre(1500);          // le temps que Discord envoie toutes les suppressions
  let n = 0;
  for (const a of liste.filter((x) => x.type === A.RoleDelete)) if (await recreerRole(guild, a.cible)) n += 1;
  const salons = liste.filter((x) => x.type === A.ChannelDelete).map((a) => salonsSupprimes.get(a.cible)).filter(Boolean);
  salons.sort((a, b) => (b.type === ChannelType.GuildCategory) - (a.type === ChannelType.GuildCategory) || a.position - b.position);
  for (const s of salons) if (await recreerSalon(guild, s.id)) n += 1;
  // Ce qui a été créé pendant l'attaque est supprimé
  for (const a of liste.filter((x) => x.type === A.ChannelCreate)) if (await guild.channels.cache.get(a.cible)?.delete('Anti-nuke').then(() => 1, () => 0)) n += 1;
  for (const a of liste.filter((x) => x.type === A.RoleCreate)) if (await guild.roles.cache.get(a.cible)?.delete('Anti-nuke').then(() => 1, () => 0)) n += 1;
  for (const a of liste.filter((x) => x.type === A.MemberBanAdd)) if (await guild.bans.remove(a.cible, 'Anti-nuke : ban annulé').then(() => 1, () => 0)) n += 1;
  return n;
}

async function punir(guild, id, raison) {
  const m = await guild.members.fetch(id).catch(() => null);
  if (!m) return "la personne n'est plus sur le serveur";
  const { sanction } = db.lire(guild.id).raid.nuke;
  const motif = `Anti-nuke : ${raison}`;
  if (sanction === 'ban') return m.ban({ reason: motif }).then(() => 'banni', () => '**impossible à bannir** (monte mon rôle tout en haut)');
  if (sanction === 'kick' || m.user.bot) return m.kick(motif).then(() => 'expulsé', () => '**impossible à expulser** (monte mon rôle tout en haut)');
  const restants = m.roles.cache.filter((r) => r.id !== guild.id && (r.managed || !r.editable));
  await m.roles.set(restants, motif).catch(() => {});
  await m.timeout(24 * 36e5, motif).catch(() => {});
  return restants.some((r) => r.permissions.any(DANGER)) ? "**je n'ai pas pu lui retirer tous ses rôles** (monte mon rôle tout en haut)" : 'tous ses rôles retirés et réduit au silence 24 h';
}

async function journal(entree, guild) {
  const { raid } = db.lire(guild.id);
  const id = entree.executorId;
  if (!id || id === guild.client.user.id) return;
  if (entree.action === A.BotAdd) { await antiraid.botAjoute(guild, entree); return; }
  if (!raid.modules.nuke || estBlanc(guild, id)) return;

  // Quelqu'un donne une permission dangereuse à un rôle : annulé tout de suite
  if (entree.action === A.RoleUpdate) {
    const ch = entree.changes.find((c) => c.key === 'permissions');
    if (!ch) return;
    const ajout = new PermissionsBitField(BigInt(ch.new ?? 0)).remove(BigInt(ch.old ?? 0));
    if (!ajout.any(DANGER, false)) return;
    const role = guild.roles.cache.get(entree.targetId);
    const ok = role ? await role.setPermissions(BigInt(ch.old ?? 0), 'Anti-nuke : permission dangereuse').then(() => true, () => false) : false;
    await log(guild, 'raid', embed(guild, '⚠️ Permission dangereuse', `<@${id}> a donné **${ajout.toArray().join(', ')}** au rôle <@&${entree.targetId}> : ${ok ? 'annulé' : "**je n'ai pas pu annuler**"}.`));
    return;
  }
  await enregistrer(guild, id, entree.action, entree.targetId);
}

// Compte une action ; au-delà de la limite, la personne est sanctionnée.
// Les /ban et /kick faits avec le bot passent aussi par ici.
async function enregistrer(guild, id, type, cible) {
  const { raid } = db.lire(guild.id);
  if (!NOMS[type] || !raid.modules.nuke || estBlanc(guild, id)) return;
  const cle = `${guild.id}:${id}`;
  const t = Date.now();
  const liste = (actions.get(cle) ?? []).filter((a) => t - a.t < Math.max(raid.nuke.secondes * 1e3, 60e3));
  const ligne = { t, type, cible };
  liste.push(ligne);
  actions.set(cle, liste);

  if (t - (punis.get(cle) ?? 0) < 60e3) { await restaurer(guild, [ligne]); return; }
  const recents = liste.filter((a) => t - a.t < raid.nuke.secondes * 1e3);
  if (type !== A.MemberPrune && recents.length < raid.nuke.limite) return;

  punis.set(cle, t);
  const quoi = [...new Set(recents.map((a) => NOMS[a.type]))].join(', ');
  const effet = await punir(guild, id, quoi);
  const n = await restaurer(guild, recents);
  await log(guild, 'raid', {
    content: `<@${guild.ownerId}>`, allowedMentions: { users: [guild.ownerId] },
    embeds: [embed(guild, '☢️ ATTAQUE BLOQUÉE', `<@${id}> : **${recents.length} actions** en ${raid.nuke.secondes} s (${quoi}).\n\nSanction : ${effet}.\nRéparé : **${n}** élément(s).\n\nLes messages des salons supprimés ne peuvent pas être récupérés.`).setTimestamp()],
  });
}

setInterval(() => {
  const t = Date.now();
  for (const m of [salonsSupprimes, rolesSupprimes, detaches]) for (const [k, v] of m) if (t - v.t > 10 * 6e4) { m.delete(k); recrees.delete(k); }
  for (const [k, l] of actions) if (t - l.at(-1).t > 5 * 6e4) actions.delete(k);
  for (const [k, d] of punis) if (t - d > 5 * 6e4) punis.delete(k);
}, 6e4).unref();

module.exports = { journal, enregistrer, retenirSalon, retenirRole, salonModifie };
