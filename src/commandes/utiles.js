const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits: P, SlashCommandBuilder } = require('discord.js');
const { embed, repondre, couper } = require('../outils');
const db = require('../db');
const fivem = require('../modules/fivem');

const TEXTE = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const pouvoir = (r) => r.permissions.any([P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageMessages, P.ManageWebhooks, P.BanMembers, P.KickMembers, P.ModerateMembers, P.MentionEveryone]);

module.exports = [
  {
    data: (() => {
      const b = new SlashCommandBuilder().setName('roles').setDescription('Envoie un message avec des boutons pour prendre des rôles').setDefaultMemberPermissions(P.Administrator)
        .addStringOption((o) => o.setName('titre').setDescription('Titre du message').setRequired(true).setMaxLength(200)).addRoleOption((o) => o.setName('role1').setDescription('Rôle 1').setRequired(true));
      for (let n = 2; n <= 10; n += 1) b.addRoleOption((o) => o.setName(`role${n}`).setDescription(`Rôle ${n}`));
      return b;
    })(),
    async run(i) {
      const roles = [...new Map(Array.from({ length: 10 }, (_, n) => i.options.getRole(`role${n + 1}`)).filter(Boolean).map((r) => [r.id, r])).values()];
      const non = roles.find((r) => r.id === i.guild.id || r.managed || pouvoir(r) || !r.editable);
      if (non) return repondre(i, pouvoir(non) ? `**${non.name}** a des permissions de staff, je refuse de le mettre en libre-service.` : `Je ne peux pas donner **${non.name}** : mon rôle doit être au-dessus.`);
      const lignes = [];
      for (let k = 0; k < roles.length; k += 5) lignes.push(new ActionRowBuilder().addComponents(roles.slice(k, k + 5).map((r) => new ButtonBuilder().setCustomId(`role:${r.id}`).setLabel(couper(r.name, 80)).setStyle(ButtonStyle.Secondary))));
      const ok = await i.channel.send({ embeds: [embed(i.guild, i.options.getString('titre'), 'Clique sur un bouton pour prendre le rôle, reclique pour l\'enlever.')], components: lignes }).catch(() => null);
      return repondre(i, ok ? '✅ Envoyé.' : "Je n'ai pas le droit d'écrire ici.");
    },
    async bouton(i, id) {
      const r = i.guild.roles.cache.get(id);
      if (!r || pouvoir(r) || !r.editable) return repondre(i, "Ce rôle n'est plus disponible.");
      const a = i.member.roles.cache.has(id);
      const ok = await (a ? i.member.roles.remove(id) : i.member.roles.add(id)).then(() => true, () => false);
      return repondre(i, ok ? `${a ? '➖ Rôle retiré' : '➕ Rôle ajouté'} : **${r.name}**` : "Je n'ai pas réussi.");
    },
  },
  {
    data: new SlashCommandBuilder().setName('annonce').setDescription('Envoie une belle annonce').setDefaultMemberPermissions(P.ManageGuild)
      .addStringOption((o) => o.setName('titre').setDescription('Le titre').setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName('texte').setDescription('Le texte (écris \\n pour aller à la ligne)').setRequired(true).setMaxLength(3500))
      .addChannelOption((o) => o.setName('salon').setDescription('Où ? (ici par défaut)').addChannelTypes(...TEXTE)).addRoleOption((o) => o.setName('mention').setDescription('Rôle à prévenir (choisis @everyone pour tout le monde)'))
      .addAttachmentOption((o) => o.setName('image').setDescription('Une image ou une bannière')),
    async run(i) {
      const ou = i.options.getChannel('salon') ?? i.channel;
      const role = i.options.getRole('mention');
      const img = i.options.getAttachment('image');
      if (!ou.permissionsFor(i.member)?.has([P.ViewChannel, P.SendMessages])) return repondre(i, "Tu n'as pas le droit d'écrire dans ce salon.");
      if (role && !role.mentionable && !ou.permissionsFor(i.member).has(P.MentionEveryone)) return repondre(i, "Tu n'as pas le droit de mentionner ce rôle.");
      const e = embed(i.guild, i.options.getString('titre'), i.options.getString('texte').replaceAll('\\n', '\n'));
      const m = { embeds: [e], allowedMentions: role ? (role.id === i.guild.id ? { parse: ['everyone'] } : { roles: [role.id] }) : { parse: [] } };
      if (role) m.content = role.id === i.guild.id ? '@everyone' : `<@&${role.id}>`;
      if (img?.contentType?.startsWith('image/')) { e.setImage(`attachment://${img.name}`); m.files = [{ attachment: img.url, name: img.name }]; }
      const ok = await ou.send(m).catch(() => null);
      return repondre(i, ok ? `✅ Annonce envoyée dans ${ou}.` : "Je n'ai pas pu envoyer l'annonce dans ce salon.");
    },
  },
  {
    data: new SlashCommandBuilder().setName('serveur').setDescription('Combien de joueurs sont connectés en jeu ?'),
    async run(i) {
      const { adresse } = db.lire(i.guild.id).fivem;
      if (!adresse) return repondre(i, "Le serveur FiveM n'est pas encore réglé.");
      await i.deferReply();
      const e = await fivem.etat(adresse).catch(() => null);
      return i.editReply({ embeds: [embed(i.guild, e ? '🟢 Serveur en ligne' : '🔴 Serveur hors ligne', e ? `**${e.joueurs}** joueurs sur ${e.max}\n\`connect ${adresse}\`` : 'Il ne répond pas pour l\'instant.')] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('aide').setDescription('Liste des commandes'),
    async run(i) {
      return repondre(i, { embeds: [embed(i.guild, 'Commandes', [
        '**Installation** : `/installation` puis `/config voir`',
        '**Réglages** : `/config` (logs, staff, bienvenue, départ, rôle auto, vérification, FiveM, couleur)',
        '**Anti-raid** : `/antiraid` et `/whitelist`',
        '**Tickets** : `/ticket-config` pour régler, `/ticket` dans un ticket',
        '**Sanctions** : `/warn` `/warns` `/mute` `/unmute` `/kick` `/ban` `/unban`',
        '**Salons** : `/clear` `/lock` `/unlock` `/slowmode`',
        '**Autres** : `/annonce` `/roles` `/serveur`',
      ].join('\n'))] });
    },
  },
];
