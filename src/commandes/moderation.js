const { AuditLogEvent: A, PermissionFlagsBits: P, SlashCommandBuilder } = require('discord.js');
const { randomBytes } = require('node:crypto');
const db = require('../db');
const { couper, embed, prive, repondre, log, duree, dureeTexte } = require('../outils');
const nuke = require('../modules/antinuke');

const membreOpt = (o) => o.setName('membre').setDescription('Qui ?').setRequired(true);
const raisonOpt = (o) => o.setName('raison').setDescription('Pourquoi ?').setMaxLength(400);

// Pourquoi l'action est interdite, ou null si c'est bon
function interdit(i, m) {
  if (m.id === i.user.id) return 'Tu ne peux pas te sanctionner toi-même.';
  if (m.id === i.client.user.id) return 'Bien essayé.';
  if (m.id === i.guild.ownerId) return 'Impossible de sanctionner le propriétaire du serveur.';
  if (i.user.id !== i.guild.ownerId && m.roles.highest.position >= i.member.roles.highest.position) return 'Cette personne a un rôle égal ou supérieur au tien.';
  return null;
}
async function prevenir(m, i, quoi, raison) {
  await m.send({ embeds: [embed(i.guild, `${quoi} sur ${i.guild.name}`, `Raison : ${raison}`)] }).catch(() => {});
}
const noter = (i, titre, u, raison, plus = '') => log(i.guild, 'mod', embed(i.guild, titre, `**Membre :** <@${u.id}> (${u.username ?? u.user?.username})\n**Par :** <@${i.user.id}>\n**Raison :** ${raison}${plus}`));

module.exports = [
  {
    data: new SlashCommandBuilder().setName('ban').setDescription('Bannit quelqu\'un').setDefaultMemberPermissions(P.BanMembers).addUserOption(membreOpt).addStringOption(raisonOpt)
      .addIntegerOption((o) => o.setName('supprimer').setDescription('Supprimer ses messages des derniers jours (0 à 7)').setMinValue(0).setMaxValue(7)),
    async run(i) {
      const u = i.options.getUser('membre');
      const m = await i.guild.members.fetch(u.id).catch(() => null);
      const raison = i.options.getString('raison') ?? 'Aucune raison donnée';
      const non = m ? interdit(i, m) ?? (m.bannable ? null : 'Mon rôle doit être au-dessus du sien.') : null;
      if (non) return repondre(i, non);
      await i.deferReply();
      if (m) await prevenir(m, i, '🔨 Tu es banni', raison);
      const ok = await i.guild.bans.create(u.id, { reason: couper(`${raison} (par ${i.user.username})`, 500), deleteMessageSeconds: (i.options.getInteger('supprimer') ?? 0) * 86400 }).then(() => true, () => false);
      if (!ok) return i.editReply("Je n'ai pas réussi à le bannir.");
      noter(i, '🔨 Bannissement', u, raison);
      nuke.enregistrer(i.guild, i.user.id, A.MemberBanAdd, u.id);
      return i.editReply({ embeds: [embed(i.guild, null, `🔨 **${u.username}** a été banni.\nRaison : ${raison}`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('unban').setDescription('Débannit quelqu\'un').setDefaultMemberPermissions(P.BanMembers).addStringOption((o) => o.setName('id').setDescription('Son identifiant Discord').setRequired(true)).addStringOption(raisonOpt),
    async run(i) {
      const id = i.options.getString('id').trim();
      if (!/^\d{17,20}$/.test(id)) return repondre(i, 'Donne son identifiant Discord (une suite de 17 à 20 chiffres).');
      const raison = i.options.getString('raison') ?? 'Aucune raison donnée';
      const u = await i.guild.bans.remove(id, couper(`${raison} (par ${i.user.username})`, 500)).then(() => i.client.users.fetch(id), () => null);
      if (!u) return repondre(i, "Cette personne n'est pas bannie.");
      noter(i, '🔓 Débannissement', u, raison);
      return repondre(i, `✅ **${u.username}** est débanni.`);
    },
  },
  {
    data: new SlashCommandBuilder().setName('kick').setDescription('Expulse quelqu\'un').setDefaultMemberPermissions(P.KickMembers).addUserOption(membreOpt).addStringOption(raisonOpt),
    async run(i) {
      const m = i.options.getMember('membre');
      if (!m) return repondre(i, "Cette personne n'est pas sur le serveur.");
      const non = interdit(i, m) ?? (m.kickable ? null : 'Mon rôle doit être au-dessus du sien.');
      if (non) return repondre(i, non);
      const raison = i.options.getString('raison') ?? 'Aucune raison donnée';
      await i.deferReply();
      await prevenir(m, i, '👢 Tu es expulsé', raison);
      if (!await m.kick(couper(`${raison} (par ${i.user.username})`, 500)).then(() => true, () => false)) return i.editReply("Je n'ai pas réussi à l'expulser.");
      noter(i, '👢 Expulsion', m.user, raison);
      nuke.enregistrer(i.guild, i.user.id, A.MemberKick, m.id);
      return i.editReply({ embeds: [embed(i.guild, null, `👢 **${m.user.username}** a été expulsé.\nRaison : ${raison}`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('mute').setDescription('Rend quelqu\'un muet pour un moment').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(membreOpt)
      .addStringOption((o) => o.setName('duree').setDescription('Par exemple 10m, 2h, 1j (28j max)').setRequired(true)).addStringOption(raisonOpt),
    async run(i) {
      const m = i.options.getMember('membre');
      if (!m) return repondre(i, "Cette personne n'est pas sur le serveur.");
      const non = interdit(i, m) ?? (m.moderatable ? null : 'Mon rôle doit être au-dessus du sien, et on ne peut pas rendre muet un administrateur.');
      if (non) return repondre(i, non);
      const d = duree(i.options.getString('duree'));
      if (!d || d > 28 * 864e5) return repondre(i, 'Donne une durée comme `10m`, `2h` ou `1j` (28 jours maximum).');
      const raison = i.options.getString('raison') ?? 'Aucune raison donnée';
      if (!await m.timeout(d, couper(`${raison} (par ${i.user.username})`, 500)).then(() => true, () => false)) return repondre(i, "Je n'ai pas réussi.");
      prevenir(m, i, `🔇 Tu es muet pendant ${dureeTexte(d)}`, raison);
      noter(i, '🔇 Muet', m.user, raison, `\n**Durée :** ${dureeTexte(d)}`);
      return i.reply({ embeds: [embed(i.guild, null, `🔇 **${m.user.username}** est muet pendant ${dureeTexte(d)}.\nRaison : ${raison}`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('unmute').setDescription('Rend la parole à quelqu\'un').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(membreOpt),
    async run(i) {
      const m = i.options.getMember('membre');
      if (!m?.isCommunicationDisabled()) return repondre(i, "Cette personne n'est pas muette.");
      const non = interdit(i, m);
      if (non) return repondre(i, non);
      if (!await m.timeout(null, `Par ${i.user.username}`).then(() => true, () => false)) return repondre(i, "Je n'ai pas réussi.");
      noter(i, '🔊 Parole rendue', m.user, 'Fin de la sanction');
      return i.reply({ embeds: [embed(i.guild, null, `🔊 **${m.user.username}** peut de nouveau parler.`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('warn').setDescription('Avertit quelqu\'un').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(membreOpt).addStringOption((o) => raisonOpt(o).setRequired(true)),
    async run(i) {
      const m = i.options.getMember('membre');
      if (!m) return repondre(i, "Cette personne n'est pas sur le serveur.");
      if (m.user.bot) return repondre(i, 'On ne peut pas avertir un bot.');
      const non = interdit(i, m);
      if (non) return repondre(i, non);
      const c = db.lire(i.guild.id);
      const raison = i.options.getString('raison');
      const l = (c.avertissements[m.id] ??= []);
      l.push({ id: randomBytes(3).toString('hex'), raison, par: i.user.id, date: Date.now() });
      db.sauver();
      await i.deferReply();
      await prevenir(m, i, `⚠️ Avertissement n°${l.length}`, raison);
      let suite = '';
      if (c.paliers.kick && l.length >= c.paliers.kick) suite = await m.kick(`${l.length} avertissements`).then(() => '\n👢 Expulsé automatiquement.', () => '');
      else if (c.paliers.mute && l.length >= c.paliers.mute) suite = await m.timeout(36e5, `${l.length} avertissements`).then(() => '\n🔇 Muet 1 h automatiquement.', () => '');
      noter(i, '⚠️ Avertissement', m.user, raison, `\n**Total :** ${l.length}${suite}`);
      return i.editReply({ embeds: [embed(i.guild, null, `⚠️ **${m.user.username}** a été averti (${l.length} au total).\nRaison : ${raison}${suite}`)] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('warns').setDescription('Avertissements de quelqu\'un').setDefaultMemberPermissions(P.ModerateMembers).addUserOption(membreOpt)
      .addStringOption((o) => o.setName('retirer').setDescription('Code de l\'avertissement à retirer, ou « tout »')),
    async run(i) {
      const c = db.lire(i.guild.id);
      const u = i.options.getUser('membre');
      const l = c.avertissements[u.id] ?? [];
      const x = i.options.getString('retirer')?.trim().toLowerCase();
      if (x) {
        if (u.id === i.user.id && i.user.id !== i.guild.ownerId) return repondre(i, 'Tu ne peux pas retirer tes propres avertissements.');
        const reste = x === 'tout' ? [] : l.filter((w) => w.id !== x);
        if (reste.length === l.length) return repondre(i, 'Je ne trouve pas cet avertissement.');
        if (reste.length) c.avertissements[u.id] = reste; else delete c.avertissements[u.id];
        db.sauver();
        noter(i, '🧽 Avertissement retiré', u, x === 'tout' ? 'Tous retirés' : `Code ${x}`);
        return repondre(i, `✅ Fait. Il lui en reste ${reste.length}.`);
      }
      return repondre(i, { embeds: [embed(i.guild, `Avertissements de ${u.username} (${l.length})`, l.slice(-20).reverse().map((w) => `\`${w.id}\` <t:${Math.round(w.date / 1e3)}:d> par <@${w.par}> : ${couper(w.raison, 150)}`).join('\n') || 'Aucun, tranquille.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('clear').setDescription('Supprime des messages').setDefaultMemberPermissions(P.ManageMessages)
      .addIntegerOption((o) => o.setName('nombre').setDescription('Combien ? (1 à 100)').setMinValue(1).setMaxValue(100).setRequired(true)).addUserOption((o) => o.setName('membre').setDescription('Seulement les messages de cette personne')),
    async run(i) {
      await i.deferReply(prive({}));
      const u = i.options.getUser('membre');
      const n = i.options.getInteger('nombre');
      const lot = await i.channel.messages.fetch({ limit: 100 }).catch(() => null);
      if (!lot) return i.editReply('Je ne peux pas lire ce salon.');
      const choix = [...lot.values()].filter((m) => !m.pinned && (!u || m.author.id === u.id)).slice(0, n);
      const faits = await i.channel.bulkDelete(choix, true).catch(() => null);
      if (!faits) return i.editReply('Il me manque la permission « Gérer les messages ».');
      log(i.guild, 'mod', embed(i.guild, '🧹 Salon nettoyé', `${faits.size} messages dans <#${i.channelId}> par <@${i.user.id}>`));
      return i.editReply(`✅ ${faits.size} messages supprimés.${faits.size < choix.length ? ' Discord interdit de supprimer ceux de plus de 14 jours.' : ''}`);
    },
  },
  ...['lock', 'unlock'].map((nom) => ({
    data: new SlashCommandBuilder().setName(nom).setDescription(nom === 'lock' ? 'Ferme ce salon' : 'Rouvre ce salon').setDefaultMemberPermissions(P.ManageChannels),
    async run(i) {
      const ok = await i.channel.permissionOverwrites?.edit(i.guild.id, { SendMessages: nom === 'lock' ? false : null }, { reason: `Par ${i.user.username}` }).then(() => true, () => false);
      if (!ok) return repondre(i, 'Il me manque la permission « Gérer les salons ».');
      return i.reply({ embeds: [embed(i.guild, null, nom === 'lock' ? '🔒 Salon fermé.' : '🔓 Salon rouvert.')] });
    },
  })),
  {
    data: new SlashCommandBuilder().setName('slowmode').setDescription('Mode lent dans ce salon').setDefaultMemberPermissions(P.ManageChannels)
      .addIntegerOption((o) => o.setName('secondes').setDescription('0 pour enlever').setMinValue(0).setMaxValue(21600).setRequired(true)),
    async run(i) {
      const s = i.options.getInteger('secondes');
      if (!await i.channel.setRateLimitPerUser(s, `Par ${i.user.username}`).then(() => true, () => false)) return repondre(i, 'Je ne peux pas régler ce salon.');
      return i.reply({ embeds: [embed(i.guild, null, s ? `🐢 Un message toutes les ${dureeTexte(s * 1e3)}.` : '🐇 Mode lent enlevé.')] });
    },
  },
];
