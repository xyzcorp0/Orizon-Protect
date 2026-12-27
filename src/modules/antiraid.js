// Arrivées en masse, comptes trop récents, bots ajoutés, spam
const db = require('../db');
const { embed, log, estBlanc, estStaff, dureeTexte } = require('../outils');

const arrivees = new Map();   // serveur -> [{ id, t }]
const messages = new Map();   // serveur:membre -> [{ t, m, texte }]
const dejaPuni = new Map();
const minuteurs = new Map();

const raidEnCours = (guild) => db.lire(guild.id).raid.fin > Date.now();

async function sanctionner(membre, action, raison) {
  if (action === 'ban') return membre.ban({ reason: raison, deleteMessageSeconds: 3600 }).then(() => true, () => false);
  if (action === 'mute') return membre.timeout(60 * 6e4, raison).then(() => true, () => false);
  return membre.kick(raison).then(() => true, () => false);
}

function programmerFin(guild) {
  clearTimeout(minuteurs.get(guild.id));
  const reste = db.lire(guild.id).raid.fin - Date.now();
  if (reste <= 0) return;
  minuteurs.set(guild.id, setTimeout(() => {
    if (raidEnCours(guild)) return programmerFin(guild);
    log(guild, 'raid', embed(guild, '✅ Mode raid terminé', 'Les nouveaux membres peuvent de nouveau rejoindre.'));
  }, Math.min(reste + 500, 2 ** 31 - 1)));
}

async function lancerRaid(guild, minutes, pourquoi) {
  const c = db.lire(guild.id);
  c.raid.fin = Date.now() + minutes * 6e4;
  db.sauver();
  programmerFin(guild);
  // Discord rouvre les invitations tout seul à la fin, même si le bot s'arrête
  const bloque = await guild.setIncidentActions({ invitesDisabledUntil: new Date(Math.min(c.raid.fin, Date.now() + 23 * 36e5)) }).then(() => true, () => false);
  await log(guild, 'raid', {
    content: `<@${guild.ownerId}>`,
    allowedMentions: { users: [guild.ownerId] },
    embeds: [embed(guild, '🚨 MODE RAID ACTIVÉ', `${pourquoi}\n\nLes nouveaux arrivants sont bloqués pendant **${minutes} min**.\nInvitations : ${bloque ? '**suspendues**' : 'non suspendues (il me manque la permission « Gérer le serveur »)'}\n\nPour arrêter plus tôt : \`/antiraid raid etat:Arrêter\``).setTimestamp()],
  });
}
async function arreterRaid(guild) {
  db.lire(guild.id).raid.fin = 0;
  db.sauver();
  clearTimeout(minuteurs.get(guild.id));
  arrivees.delete(guild.id);
  await guild.setIncidentActions({ invitesDisabledUntil: null }).catch(() => {});
}

// Renvoie true si le membre a été bloqué (dans ce cas : pas de message de bienvenue)
async function arrivee(membre) {
  const { guild } = membre;
  const { raid } = db.lire(guild.id);
  if (membre.user.bot) return false;
  if (estBlanc(guild, membre.id)) return false;

  if (raid.ageCompte > 0) {
    const age = Date.now() - membre.user.createdTimestamp;
    if (age < raid.ageCompte * 864e5) {
      await membre.send(`Ton compte Discord est trop récent pour rejoindre **${guild.name}** (il faut au moins ${raid.ageCompte} jours). Reviens plus tard !`).catch(() => {});
      const ok = await sanctionner(membre, 'kick', 'Anti-raid : compte trop récent');
      await log(guild, 'raid', embed(guild, '🧒 Compte trop récent', `<@${membre.id}> (${membre.user.username}), compte créé il y a ${dureeTexte(age)} : ${ok ? 'expulsé' : "**impossible à expulser** (monte mon rôle plus haut)"}.`));
      return ok;
    }
  }
  if (!raid.modules.arrivees) return false;

  const t = Date.now();
  const liste = (arrivees.get(guild.id) ?? []).filter((a) => t - a.t < raid.arrivees.secondes * 1e3);
  liste.push({ id: membre.id, t });
  arrivees.set(guild.id, liste);

  if (raidEnCours(guild)) return sanctionner(membre, raid.arrivees.action, 'Anti-raid : mode raid actif');
  if (liste.length < raid.arrivees.nombre) return false;

  const vague = liste.splice(0);
  await lancerRaid(guild, raid.arrivees.duree, `**${vague.length} arrivées** en moins de ${raid.arrivees.secondes} secondes.`);
  let ok = 0;
  for (const { id } of vague) {
    const m = guild.members.cache.get(id);
    if (m && await sanctionner(m, raid.arrivees.action, 'Anti-raid : arrivées en masse')) ok += 1;
  }
  await log(guild, 'raid', embed(guild, '🧹 Vague nettoyée', `${ok} compte(s) sur ${vague.length} : **${raid.arrivees.action}**.`));
  return true;
}

// Bot ajouté par quelqu'un qui n'est pas dans la whitelist
async function botAjoute(guild, entree) {
  const { raid } = db.lire(guild.id);
  if (!raid.modules.bots || estBlanc(guild, entree.executorId)) return false;
  const bot = await guild.members.fetch(entree.targetId).catch(() => null);
  const ok = bot ? await sanctionner(bot, 'kick', 'Anti-raid : bot non autorisé') : false;
  await log(guild, 'raid', embed(guild, '🤖 Bot non autorisé', `<@${entree.executorId}> a ajouté le bot <@${entree.targetId}> sans être dans la whitelist : ${ok ? 'bot expulsé' : '**bot impossible à expulser**'}.`));
  return true;
}

const INVITE = /(?:discord\.gg|discord(?:app)?\.com\/invite|dsc\.gg)\/[\w-]+/i;

async function message(m) {
  if (!m.guild || m.author.bot || !m.member) return;
  const { guild, member } = m;
  const { raid } = db.lire(guild.id);
  if (estBlanc(guild, member.id) || estStaff(member)) return;

  const retirer = async (raison) => {
    await m.delete().catch(() => {});
    const a = await m.channel.send(`<@${member.id}> ${raison}`).catch(() => null);
    if (a) setTimeout(() => a.delete().catch(() => {}), 6000);
  };
  const muter = async (raison, lot = []) => {
    const cle = `${guild.id}:${member.id}`;
    if (Date.now() - (dejaPuni.get(cle) ?? 0) < 15e3) return;
    dejaPuni.set(cle, Date.now());
    const ok = await member.timeout(raid.spam.mute * 6e4, `Anti-raid : ${raison}`).then(() => true, () => false);
    for (const salon of new Set(lot.map((x) => x.m.channel))) {
      const ids = lot.filter((x) => x.m.channel === salon).map((x) => x.m.id);
      await salon.bulkDelete(ids, true).catch(() => {});
    }
    await log(guild, 'raid', embed(guild, '🔇 Spam bloqué', `<@${member.id}> dans <#${m.channel.id}> : **${raison}**. ${ok ? `Réduit au silence ${raid.spam.mute} min.` : 'Impossible de le réduire au silence (monte mon rôle plus haut).'}`));
  };

  const nbMentions = m.mentions.users.size + m.mentions.roles.size;
  if (raid.modules.mentions && nbMentions >= raid.mentionsMax) {
    await m.delete().catch(() => {});
    return muter(`${nbMentions} mentions dans un message`);
  }
  if (raid.modules.liens && INVITE.test(m.content)) {
    await log(guild, 'raid', embed(guild, '🔗 Invitation supprimée', `<@${member.id}> dans <#${m.channel.id}>.`));
    return retirer("les invitations Discord sont interdites ici.");
  }
  if (!raid.modules.spam) return;

  const cle = `${guild.id}:${member.id}`;
  const t = Date.now();
  const liste = (messages.get(cle) ?? []).filter((x) => t - x.t < 30e3);
  liste.push({ t, m, texte: m.content.trim().toLowerCase() });
  messages.set(cle, liste);
  const recents = liste.filter((x) => t - x.t < raid.spam.secondes * 1e3);
  const texte = m.content.trim().toLowerCase();
  const pareils = texte.length > 3 ? liste.filter((x) => x.texte === texte) : [];
  if (recents.length >= raid.spam.messages) { messages.delete(cle); return muter(`${recents.length} messages en ${raid.spam.secondes} s`, liste); }
  if (pareils.length >= 4) { messages.delete(cle); return muter('même message répété', pareils); }
}

setInterval(() => {
  const t = Date.now();
  for (const [k, l] of messages) if (!l.length || t - l.at(-1).t > 6e4) messages.delete(k);
  for (const [k, d] of dejaPuni) if (t - d > 6e4) dejaPuni.delete(k);
}, 6e4).unref();

module.exports = { arrivee, message, botAjoute, lancerRaid, arreterRaid, raidEnCours, programmerFin };
