const { ChannelType, PermissionFlagsBits: P, SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { embed, prive, repondre, estProprio, log } = require('../outils');
const raid = require('../modules/antiraid');

const MODULES = { arrivees: 'Arrivées en masse', nuke: 'Anti-nuke', bots: 'Bots non autorisés', spam: 'Spam', liens: 'Invitations Discord', mentions: 'Mentions en masse' };
const ACTIONS = [{ name: 'Expulser', value: 'kick' }, { name: 'Bannir', value: 'ban' }, { name: 'Muet 1 h', value: 'mute' }];
const int = (o, n, d, min, max, oblig = true) => o.setName(n).setDescription(d).setMinValue(min).setMaxValue(max).setRequired(oblig);

module.exports = [
  {
    data: new SlashCommandBuilder().setName('antiraid').setDescription("Règle l'anti-raid (propriétaire seulement)").setDefaultMemberPermissions(P.Administrator)
      .addSubcommand((x) => x.setName('voir').setDescription("Affiche les réglages de l'anti-raid"))
      .addSubcommand((x) => x.setName('module').setDescription('Active ou coupe une protection')
        .addStringOption((o) => o.setName('nom').setDescription('Laquelle ?').setRequired(true).addChoices(...Object.entries(MODULES).map(([value, name]) => ({ name, value }))))
        .addBooleanOption((o) => o.setName('actif').setDescription('Activée ?').setRequired(true)))
      .addSubcommand((x) => x.setName('arrivees').setDescription('Quand déclencher le mode raid')
        .addIntegerOption((o) => int(o, 'nombre', 'Nombre de personnes qui rejoignent', 3, 100)).addIntegerOption((o) => int(o, 'secondes', '... en combien de secondes', 3, 120))
        .addStringOption((o) => o.setName('action').setDescription('Que faire des comptes').setRequired(true).addChoices(...ACTIONS)).addIntegerOption((o) => int(o, 'duree', 'Durée du mode raid en minutes', 1, 1380)))
      .addSubcommand((x) => x.setName('nuke').setDescription('Limite pour le staff : salons, rôles, bans, expulsions...')
        .addIntegerOption((o) => int(o, 'limite', "Nombre d'actions", 2, 50)).addIntegerOption((o) => int(o, 'secondes', '... en combien de secondes', 5, 300))
        .addStringOption((o) => o.setName('sanction').setDescription('Que faire de la personne').setRequired(true).addChoices({ name: 'Retirer ses rôles + muet 24 h', value: 'derank' }, { name: 'Expulser', value: 'kick' }, { name: 'Bannir', value: 'ban' })))
      .addSubcommand((x) => x.setName('spam').setDescription('Limite de messages')
        .addIntegerOption((o) => int(o, 'messages', 'Nombre de messages', 3, 30)).addIntegerOption((o) => int(o, 'secondes', '... en combien de secondes', 2, 30)).addIntegerOption((o) => int(o, 'mute', 'Muet combien de minutes', 1, 1440))
        .addIntegerOption((o) => int(o, 'mentions', 'Mentions max par message', 2, 50, false)))
      .addSubcommand((x) => x.setName('age-compte').setDescription('Refuse les comptes Discord trop récents').addIntegerOption((o) => int(o, 'jours', 'Âge minimum (0 = désactivé)', 0, 365)))
      .addSubcommand((x) => x.setName('raid').setDescription('Lance ou arrête le mode raid à la main')
        .addStringOption((o) => o.setName('etat').setDescription('Quoi ?').setRequired(true).addChoices({ name: 'Lancer', value: 'on' }, { name: 'Arrêter', value: 'off' })))
      .addSubcommand((x) => x.setName('verrouiller').setDescription('Plus personne ne peut écrire, à part le staff')
        .addStringOption((o) => o.setName('etat').setDescription('Quoi ?').setRequired(true).addChoices({ name: 'Verrouiller', value: 'on' }, { name: 'Déverrouiller', value: 'off' }))),
    async run(i) {
      if (!estProprio(i.guild, i.user.id)) return repondre(i, "Seul le propriétaire peut toucher à l'anti-raid. Comme ça, même un admin piraté ne peut pas le couper.");
      const c = db.lire(i.guild.id);
      const r = c.raid;
      const o = i.options;
      const quoi = o.getSubcommand();
      const fini = (t) => { db.sauver(); log(i.guild, 'raid', embed(i.guild, '⚙️ Anti-raid modifié', `${t}\nPar ${i.user}`)); return repondre(i, `✅ ${t}`); };
      if (quoi === 'voir') {
        const moi = i.guild.members.me;
        const manque = [[P.ViewAuditLog, 'Voir les logs du serveur'], [P.ManageRoles, 'Gérer les rôles'], [P.ManageChannels, 'Gérer les salons'], [P.BanMembers, 'Bannir'], [P.KickMembers, 'Expulser'], [P.ModerateMembers, 'Exclure temporairement'], [P.ManageMessages, 'Gérer les messages'], [P.ManageGuild, 'Gérer le serveur']].filter(([p]) => !moi.permissions.has(p)).map(([, n]) => n);
        const dessus = i.guild.roles.cache.filter((x) => x.position > moi.roles.highest.position);
        return repondre(i, { embeds: [embed(i.guild, '🛡️ Anti-raid', [
          Object.entries(MODULES).map(([k, n]) => `${r.modules[k] ? '🟢' : '🔴'} ${n}`).join('\n'), '',
          `**Arrivées :** ${r.arrivees.nombre} en ${r.arrivees.secondes} s → ${r.arrivees.action}, mode raid ${r.arrivees.duree} min`,
          `**Anti-nuke :** ${r.nuke.limite} actions en ${r.nuke.secondes} s → ${r.nuke.sanction}`,
          `**Spam :** ${r.spam.messages} messages en ${r.spam.secondes} s → muet ${r.spam.mute} min, ${r.mentionsMax} mentions max`,
          `**Âge du compte :** ${r.ageCompte ? `${r.ageCompte} jours minimum` : 'pas de limite'}`,
          `**Mode raid :** ${raid.raidEnCours(i.guild) ? `actif jusqu'à <t:${Math.round(r.fin / 1e3)}:t>` : 'inactif'}`, '',
          manque.length ? `⚠️ Permissions qui me manquent : **${manque.join(', ')}**` : '✅ J\'ai toutes les permissions.',
          dessus.size ? `⚠️ ${dessus.size} rôle(s) au-dessus du mien : je ne peux pas sanctionner ces gens-là. **Monte mon rôle tout en haut.**` : '✅ Mon rôle est tout en haut.',
        ].join('\n'))] });
      }
      if (quoi === 'module') { r.modules[o.getString('nom')] = o.getBoolean('actif'); return fini(`${MODULES[o.getString('nom')]} : ${o.getBoolean('actif') ? 'activé' : '**coupé**'}.`); }
      if (quoi === 'arrivees') { r.arrivees = { nombre: o.getInteger('nombre'), secondes: o.getInteger('secondes'), action: o.getString('action'), duree: o.getInteger('duree') }; return fini(`Mode raid à partir de ${r.arrivees.nombre} arrivées en ${r.arrivees.secondes} s.`); }
      if (quoi === 'nuke') { r.nuke = { limite: o.getInteger('limite'), secondes: o.getInteger('secondes'), sanction: o.getString('sanction') }; return fini(`Anti-nuke : ${r.nuke.limite} actions en ${r.nuke.secondes} s → ${r.nuke.sanction}.`); }
      if (quoi === 'spam') { r.spam = { messages: o.getInteger('messages'), secondes: o.getInteger('secondes'), mute: o.getInteger('mute') }; r.mentionsMax = o.getInteger('mentions') ?? r.mentionsMax; return fini(`Spam : ${r.spam.messages} messages en ${r.spam.secondes} s, muet ${r.spam.mute} min.`); }
      if (quoi === 'age-compte') { r.ageCompte = o.getInteger('jours'); return fini(r.ageCompte ? `Comptes de moins de ${r.ageCompte} jours refusés.` : 'Plus de limite d\'âge des comptes.'); }
      await i.deferReply(prive({}));
      if (quoi === 'raid') {
        if (o.getString('etat') === 'on') { await raid.lancerRaid(i.guild, r.arrivees.duree, `Lancé à la main par ${i.user}.`); return i.editReply(`🚨 Mode raid activé pour ${r.arrivees.duree} min.`); }
        await raid.arreterRaid(i.guild);
        return i.editReply('✅ Mode raid arrêté.');
      }
      // Verrouillage : on retient l'état de chaque salon pour le remettre exactement pareil
      if (o.getString('etat') === 'on') {
        if (c.verrou) return i.editReply('Le serveur est déjà verrouillé.');
        c.verrou = {};
        let n = 0;
        for (const s of i.guild.channels.cache.filter((x) => [ChannelType.GuildText, ChannelType.GuildAnnouncement, ChannelType.GuildForum].includes(x.type)).values()) {
          const p = s.permissionOverwrites.cache.get(i.guild.id);
          if (p?.deny.has(P.SendMessages)) continue;
          const avant = p?.allow.has(P.SendMessages) ? true : null;
          if (await s.permissionOverwrites.edit(i.guild.id, { SendMessages: false }, { reason: `Verrouillage par ${i.user.username}` }).then(() => true, () => false)) { c.verrou[s.id] = avant; n += 1; }
        }
        return fini(`🔒 ${n} salons verrouillés. Pour rouvrir : \`/antiraid verrouiller etat:Déverrouiller\``);
      }
      if (!c.verrou) return i.editReply("Le serveur n'est pas verrouillé.");
      let n = 0;
      for (const [id, avant] of Object.entries(c.verrou)) {
        const s = i.guild.channels.cache.get(id);
        if (!s || await s.permissionOverwrites.edit(i.guild.id, { SendMessages: avant }, { reason: `Déverrouillage par ${i.user.username}` }).then(() => true, () => false)) { delete c.verrou[id]; n += 1; }
      }
      const reste = Object.keys(c.verrou).length;
      if (!reste) c.verrou = null;
      return fini(`🔓 ${n} salons rouverts.${reste ? ` ${reste} n'ont pas pu l'être, relance la commande.` : ''}`);
    },
  },
  {
    data: new SlashCommandBuilder().setName('whitelist').setDescription("Gens et bots que l'anti-raid laisse tranquilles (propriétaire seulement)").setDefaultMemberPermissions(P.Administrator)
      .addSubcommand((x) => x.setName('ajouter').setDescription('Ajoute quelqu\'un ou un bot').addUserOption((o) => o.setName('membre').setDescription('Qui ?').setRequired(true)))
      .addSubcommand((x) => x.setName('retirer').setDescription('Retire quelqu\'un').addUserOption((o) => o.setName('membre').setDescription('Qui ?').setRequired(true)))
      .addSubcommand((x) => x.setName('voir').setDescription('Affiche la liste')),
    async run(i) {
      if (!estProprio(i.guild, i.user.id)) return repondre(i, 'Seul le propriétaire peut toucher à la whitelist.');
      const { raid: r } = db.lire(i.guild.id);
      const quoi = i.options.getSubcommand();
      if (quoi === 'voir') return repondre(i, { embeds: [embed(i.guild, 'Whitelist', r.whitelist.map((x) => `<@${x}>`).join('\n') || 'Personne pour le moment (à part toi).')] });
      const u = i.options.getUser('membre');
      r.whitelist = r.whitelist.filter((x) => x !== u.id);
      if (quoi === 'ajouter') r.whitelist.push(u.id);
      db.sauver();
      log(i.guild, 'raid', embed(i.guild, '⚙️ Whitelist modifiée', `${u} ${quoi === 'ajouter' ? 'ajouté' : 'retiré'} par ${i.user}`));
      return repondre(i, quoi === 'ajouter' ? `✅ ${u} est dans la whitelist. **L'anti-raid ne l'arrêtera plus, même s'il casse tout.** Ne mets que des gens et des bots de confiance.` : `✅ ${u} n'est plus dans la whitelist.`);
    },
  },
];
