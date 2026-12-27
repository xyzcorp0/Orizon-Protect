const { AuditLogEvent: A } = require('discord.js');
const { couper, embed, log, dureeTexte } = require('../outils');

const cite = (t) => (t ? `>>> ${couper(t, 1000)}` : '*(pas de texte)*');

module.exports = {
  messageSupprime(m) {
    if (!m.guild || m.author?.bot || m.partial) return;
    log(m.guild, 'logs', embed(m.guild, '🗑️ Message supprimé', `De <@${m.author.id}> dans <#${m.channelId}>\n${cite(m.content)}${m.attachments.size ? `\n\n${m.attachments.size} fichier(s) joint(s)` : ''}`));
  },
  messagesSupprimes(lot, salon) {
    log(salon.guild, 'logs', embed(salon.guild, '🧹 Messages supprimés', `${lot.size} messages dans <#${salon.id}>`));
  },
  messageModifie(a, b) {
    if (!b.guild || b.author?.bot || a.partial || a.content === b.content) return;
    const e = embed(b.guild, '✏️ Message modifié', `De <@${b.author.id}> dans <#${b.channelId}> · [voir](${b.url})`)
      .addFields({ name: 'Avant', value: couper(a.content, 1000) || '*(vide)*' }, { name: 'Après', value: couper(b.content, 1000) || '*(vide)*' });
    log(b.guild, 'logs', e);
  },
  membreModifie(a, b) {
    if (a.partial) return;
    const plus = b.roles.cache.filter((r) => !a.roles.cache.has(r.id));
    const moins = a.roles.cache.filter((r) => !b.roles.cache.has(r.id));
    const l = [];
    if (plus.size) l.push(`Ajouté : ${plus.map((r) => `<@&${r.id}>`).join(' ')}`);
    if (moins.size) l.push(`Retiré : ${moins.map((r) => `<@&${r.id}>`).join(' ')}`);
    if (a.nickname !== b.nickname) l.push(`Pseudo : **${a.nickname ?? 'aucun'}** → **${b.nickname ?? 'aucun'}**`);
    if (l.length) log(b.guild, 'logs', embed(b.guild, '👤 Membre modifié', `<@${b.id}>\n${l.join('\n')}`));
  },
  vocal(a, b) {
    if (a.channelId === b.channelId) return;
    const qui = `<@${b.id}>`;
    const t = !a.channelId ? `${qui} rejoint <#${b.channelId}>` : !b.channelId ? `${qui} quitte <#${a.channelId}>` : `${qui} passe de <#${a.channelId}> à <#${b.channelId}>`;
    log(b.guild, 'logs', embed(b.guild, '🔊 Vocal', t));
  },
  arrivee(m) {
    log(m.guild, 'logs', embed(m.guild, '📥 Arrivée', `<@${m.id}> (${m.user.username}) · compte créé il y a ${dureeTexte(Date.now() - m.user.createdTimestamp)}`));
  },
  depart(m) {
    log(m.guild, 'logs', embed(m.guild, '📤 Départ', `<@${m.id}> (${m.user.username})`));
  },
  journal(e, guild) {
    const noms = {
      [A.ChannelCreate]: '📁 Salon créé', [A.ChannelDelete]: '📁 Salon supprimé', [A.RoleCreate]: '🏷️ Rôle créé', [A.RoleDelete]: '🏷️ Rôle supprimé',
      [A.MemberBanAdd]: '🔨 Bannissement', [A.MemberBanRemove]: '🔓 Débannissement', [A.MemberKick]: '👢 Expulsion', [A.WebhookCreate]: '🪝 Webhook créé',
    };
    if (!noms[e.action] || e.executorId === guild.client.user.id) return;
    const membre = [A.MemberBanAdd, A.MemberBanRemove, A.MemberKick].includes(e.action);
    const nom = e.changes?.find((c) => c.key === 'name');
    log(guild, membre ? 'mod' : 'logs', embed(guild, noms[e.action], `Par <@${e.executorId}>\nCible : ${membre ? `<@${e.targetId}>` : `**${nom?.new ?? nom?.old ?? e.targetId}**`}${e.reason ? `\nRaison : ${couper(e.reason, 500)}` : ''}`));
  },
};
