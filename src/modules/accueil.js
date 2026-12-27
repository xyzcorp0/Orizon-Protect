const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const { randomInt } = require('node:crypto');
const db = require('../db');
const { embed, salon, remplir, repondre } = require('../outils');

const codes = new Map();
const LETTRES = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

module.exports = {
  async bienvenue(m) {
    const c = db.lire(m.guild.id);
    if (c.roles.auto) await m.roles.add(c.roles.auto, 'Rôle automatique').catch((e) => console.error('[accueil] rôle auto :', e.message));
    const s = await salon(m.guild, c.salons.bienvenue);
    await s?.send({ content: `<@${m.id}>`, embeds: [embed(m.guild, null, remplir(c.bienvenue, m)).setThumbnail(m.user.displayAvatarURL({ size: 256 }))], allowedMentions: { users: [m.id] } }).catch(() => {});
  },
  async depart(m) {
    const c = db.lire(m.guild.id);
    const s = await salon(m.guild, c.salons.depart);
    await s?.send({ embeds: [embed(m.guild, null, remplir(c.depart, m))] }).catch(() => {});
  },
  panneauVerification(guild) {
    return {
      embeds: [embed(guild, '✅ Vérification', `Pour accéder à **${guild.name}**, clique sur le bouton et recopie le code affiché.`)],
      components: [new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('verif:demander').setLabel('Me vérifier').setEmoji('✅').setStyle(ButtonStyle.Success))],
    };
  },
  async demander(i) {
    const { role } = db.lire(i.guild.id).verification;
    if (!role) return repondre(i, "La vérification n'est pas réglée.");
    if (i.member.roles.cache.has(role)) return repondre(i, 'Tu es déjà vérifié !');
    const code = Array.from({ length: 5 }, () => LETTRES[randomInt(LETTRES.length)]).join('');
    codes.set(`${i.guild.id}:${i.user.id}`, code);
    setTimeout(() => codes.delete(`${i.guild.id}:${i.user.id}`), 5 * 6e4).unref();
    return i.showModal(new ModalBuilder().setCustomId('verif:code').setTitle('Vérification').addComponents(new ActionRowBuilder().addComponents(
      new TextInputBuilder().setCustomId('code').setLabel(`Recopie ce code : ${code}`).setStyle(TextInputStyle.Short).setMinLength(5).setMaxLength(5).setRequired(true),
    )));
  },
  async verifier(i) {
    const cle = `${i.guild.id}:${i.user.id}`;
    const code = codes.get(cle);
    codes.delete(cle);
    if (!code || i.fields.getTextInputValue('code').trim().toUpperCase() !== code) return repondre(i, 'Mauvais code. Reclique sur le bouton pour en avoir un nouveau.');
    const ok = await i.member.roles.add(db.lire(i.guild.id).verification.role, 'Vérification réussie').then(() => true, () => false);
    return repondre(i, ok ? '✅ Tu es vérifié, bienvenue !' : "Je n'arrive pas à te donner le rôle. Préviens le staff : mon rôle doit être au-dessus de celui des membres.");
  },
};
