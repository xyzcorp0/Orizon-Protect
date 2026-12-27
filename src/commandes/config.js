const { ChannelType, OverwriteType, PermissionFlagsBits: P, SlashCommandBuilder } = require('discord.js');
const db = require('../db');
const { embed, prive, repondre, estProprio, estStaff, remplir } = require('../outils');
const accueil = require('../modules/accueil');
const fivem = require('../modules/fivem');
const tickets = require('../modules/tickets');

const TEXTE = [ChannelType.GuildText, ChannelType.GuildAnnouncement];
const s = (id) => (id ? `<#${id}>` : '❌ pas réglé');
const r = (id) => (id ? `<@&${id}>` : '❌ pas réglé');

// Un rôle donné automatiquement ne doit jamais avoir de pouvoir
const dangereux = (role) => role.permissions.any([P.Administrator, P.ManageGuild, P.ManageRoles, P.ManageChannels, P.ManageMessages, P.ManageWebhooks, P.BanMembers, P.KickMembers, P.ModerateMembers, P.MentionEveryone]);
function verifierRole(i, role) {
  if (role.id === i.guild.id || role.managed) return "Je ne peux pas utiliser ce rôle-là.";
  if (dangereux(role)) return `**${role.name}** a des permissions de staff : je refuse de le donner à tout le monde automatiquement.`;
  if (!role.editable) return `Mon rôle doit être **au-dessus** de ${role} dans la liste des rôles.`;
  return null;
}

module.exports = [
  {
    data: new SlashCommandBuilder().setName('installation').setDescription('Crée les salons de logs et de tickets, et règle le bot tout seul')
      .addRoleOption((o) => o.setName('staff').setDescription('Le rôle de ton staff').setRequired(true))
      .setDefaultMemberPermissions(P.Administrator),
    async run(i) {
      if (!estProprio(i.guild, i.user.id)) return repondre(i, 'Seul le propriétaire du serveur peut lancer ça.');
      const staff = i.options.getRole('staff');
      if (staff.id === i.guild.id) return repondre(i, 'Choisis un vrai rôle de staff, pas @everyone.');
      await i.deferReply(prive({}));
      const c = db.lire(i.guild.id);
      c.roles.staff = staff.id;
      const existe = (id) => id && i.guild.channels.cache.has(id);
      const cache = [
        { id: i.guild.id, type: OverwriteType.Role, deny: [P.ViewChannel] },
        { id: i.client.user.id, type: OverwriteType.Member, allow: [P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles] },
        { id: staff.id, type: OverwriteType.Role, allow: [P.ViewChannel, P.ReadMessageHistory], deny: [P.SendMessages] },
      ];
      const faits = [];
      const manque = [['logs', '📋・logs'], ['mod', '🔨・logs-sanctions'], ['raid', '🚨・logs-anti-raid'], ['tickets', '🎫・logs-tickets']].filter(([k]) => !existe(c.salons[k]));
      if (manque.length) {
        const cat = await i.guild.channels.create({ name: 'LOGS', type: ChannelType.GuildCategory, permissionOverwrites: cache });
        for (const [k, nom] of manque) {
          const n = await i.guild.channels.create({ name: nom, type: ChannelType.GuildText, parent: cat.id, permissionOverwrites: cache });
          c.salons[k] = n.id;
          faits.push(`${n}`);
        }
      }
      if (!existe(c.tickets.categorie)) {
        const cat = await i.guild.channels.create({ name: 'TICKETS', type: ChannelType.GuildCategory, permissionOverwrites: cache.slice(0, 2) });
        c.tickets.categorie = cat.id;
        faits.push('catégorie **TICKETS**');
      }
      db.sauver();
      const moi = i.guild.members.me;
      const haut = moi.roles.highest.position >= i.guild.roles.highest.position;
      return i.editReply({ embeds: [embed(i.guild, '✅ Installation terminée', [
        faits.length ? `Créé : ${faits.join(', ')}` : 'Tout existait déjà.',
        `Staff : ${staff}`,
        haut ? '✅ Mon rôle est tout en haut.' : "⚠️ **Monte mon rôle tout en haut** de la liste des rôles, sinon l'anti-raid ne pourra pas sanctionner le staff.",
        '', '**La suite :**', '1. `/ticket-config panneau` dans ton salon de tickets', "2. `/whitelist ajouter` pour les gens et les bots de confiance", '3. `/config bienvenue`, `/config verification` et `/config fivem` si tu en veux',
      ].join('\n'))] });
    },
  },
  {
    data: new SlashCommandBuilder().setName('config').setDescription('Règle le bot').setDefaultMemberPermissions(P.Administrator)
      .addSubcommand((x) => x.setName('voir').setDescription('Affiche tous les réglages'))
      .addSubcommand((x) => x.setName('logs').setDescription('Choisit un salon de logs')
        .addStringOption((o) => o.setName('type').setDescription('Quels logs ?').setRequired(true).addChoices({ name: 'Généraux', value: 'logs' }, { name: 'Sanctions', value: 'mod' }, { name: 'Anti-raid', value: 'raid' }, { name: 'Tickets', value: 'tickets' }))
        .addChannelOption((o) => o.setName('salon').setDescription('Le salon').addChannelTypes(...TEXTE).setRequired(true)))
      .addSubcommand((x) => x.setName('staff').setDescription('Choisit le rôle du staff').addRoleOption((o) => o.setName('role').setDescription('Le rôle').setRequired(true)))
      .addSubcommand((x) => x.setName('bienvenue').setDescription('Message quand quelqu\'un arrive')
        .addChannelOption((o) => o.setName('salon').setDescription('Le salon').addChannelTypes(...TEXTE).setRequired(true))
        .addStringOption((o) => o.setName('message').setDescription('Tu peux mettre {membre} {pseudo} {serveur} {nombre}').setMaxLength(1500)))
      .addSubcommand((x) => x.setName('depart').setDescription('Message quand quelqu\'un part')
        .addChannelOption((o) => o.setName('salon').setDescription('Le salon').addChannelTypes(...TEXTE).setRequired(true))
        .addStringOption((o) => o.setName('message').setDescription('Tu peux mettre {pseudo} {serveur} {nombre}').setMaxLength(1500)))
      .addSubcommand((x) => x.setName('role-auto').setDescription('Rôle donné à chaque arrivée (laisse vide pour arrêter)').addRoleOption((o) => o.setName('role').setDescription('Le rôle')))
      .addSubcommand((x) => x.setName('verification').setDescription('Bouton de vérification avec un code à recopier')
        .addChannelOption((o) => o.setName('salon').setDescription('Où envoyer le bouton').addChannelTypes(...TEXTE).setRequired(true))
        .addRoleOption((o) => o.setName('role').setDescription('Rôle donné une fois vérifié').setRequired(true)))
      .addSubcommand((x) => x.setName('fivem').setDescription('Affiche le statut de ton serveur FiveM')
        .addStringOption((o) => o.setName('adresse').setDescription('IP:port, par exemple 51.75.10.20:30120').setRequired(true).setMaxLength(100))
        .addChannelOption((o) => o.setName('salon').setDescription('Où afficher le statut').addChannelTypes(...TEXTE).setRequired(true)))
      .addSubcommand((x) => x.setName('avertissements').setDescription('Sanctions automatiques selon le nombre d\'avertissements (0 = jamais)')
        .addIntegerOption((o) => o.setName('mute').setDescription('Muet 1 h à partir de...').setMinValue(0).setMaxValue(50).setRequired(true))
        .addIntegerOption((o) => o.setName('kick').setDescription('Expulsé à partir de...').setMinValue(0).setMaxValue(50).setRequired(true)))
      .addSubcommand((x) => x.setName('couleur').setDescription('Couleur des messages du bot').addStringOption((o) => o.setName('code').setDescription('Par exemple #e01226').setRequired(true)))
      .addSubcommand((x) => x.setName('proprio').setDescription('Ajoute ou retire un co-propriétaire du bot (propriétaire du serveur seulement)').addUserOption((o) => o.setName('membre').setDescription('La personne').setRequired(true))),
    async run(i) {
      const c = db.lire(i.guild.id);
      const quoi = i.options.getSubcommand();
      const fini = (t) => { db.sauver(); return repondre(i, `✅ ${t}`); };
      if (quoi === 'voir') {
        const m = c.raid.modules;
        const on = (x) => (x ? '🟢' : '🔴');
        return repondre(i, { embeds: [embed(i.guild, `Réglages de ${i.guild.name}`).addFields(
          { name: 'Logs', value: `Généraux : ${s(c.salons.logs)}\nSanctions : ${s(c.salons.mod)}\nAnti-raid : ${s(c.salons.raid)}\nTickets : ${s(c.salons.tickets)}` },
          { name: 'Accueil', value: `Bienvenue : ${s(c.salons.bienvenue)}\nDépart : ${s(c.salons.depart)}\nRôle auto : ${r(c.roles.auto)}\nVérification : ${r(c.verification.role)}` },
          { name: 'Staff', value: `Rôle : ${r(c.roles.staff)}\nAvertissements : muet à ${c.paliers.mute || 'jamais'}, expulsé à ${c.paliers.kick || 'jamais'}` },
          { name: 'Anti-raid', value: `${on(m.arrivees)} arrivées  ${on(m.nuke)} anti-nuke  ${on(m.bots)} bots\n${on(m.spam)} spam  ${on(m.liens)} invitations  ${on(m.mentions)} mentions\nDétails : \`/antiraid voir\`` },
          { name: 'Tickets', value: `${c.tickets.types.map((t) => `${t.emoji} ${t.nom}`).join(', ')}\n${Object.keys(c.tickets.ouverts).length} en cours, ${c.tickets.max} max par personne` },
          { name: 'FiveM', value: c.fivem.adresse ? `\`${c.fivem.adresse}\` dans ${s(c.fivem.salon)}` : '❌ pas réglé' },
        )] });
      }
      if (['staff', 'logs', 'proprio'].includes(quoi) && !estProprio(i.guild, i.user.id)) return repondre(i, 'Seul le propriétaire peut changer ça.');
      if (quoi === 'logs') { c.salons[i.options.getString('type')] = i.options.getChannel('salon').id; return fini(`Logs réglés sur ${i.options.getChannel('salon')}.`); }
      if (quoi === 'staff') {
        const role = i.options.getRole('role');
        if (role.id === i.guild.id) return repondre(i, 'Choisis un vrai rôle, pas @everyone.');
        c.roles.staff = role.id;
        return fini(`Rôle du staff : ${role}.`);
      }
      if (quoi === 'bienvenue' || quoi === 'depart') {
        c.salons[quoi] = i.options.getChannel('salon').id;
        c[quoi] = i.options.getString('message') ?? c[quoi];
        return fini(`Message de ${quoi === 'depart' ? 'départ' : 'bienvenue'} dans ${i.options.getChannel('salon')}. Exemple :\n${remplir(c[quoi], i.member)}`);
      }
      if (quoi === 'role-auto') {
        const role = i.options.getRole('role');
        if (!role) { c.roles.auto = null; return fini('Plus de rôle automatique.'); }
        const non = verifierRole(i, role);
        if (non) return repondre(i, non);
        c.roles.auto = role.id;
        return fini(`Chaque nouveau membre reçoit ${role}.`);
      }
      if (quoi === 'verification') {
        const role = i.options.getRole('role');
        const non = verifierRole(i, role);
        if (non) return repondre(i, non);
        c.verification.role = role.id;
        const ok = await i.options.getChannel('salon').send(accueil.panneauVerification(i.guild)).catch(() => null);
        if (!ok) return repondre(i, "Je n'ai pas le droit d'écrire dans ce salon.");
        return fini(`Vérification prête, elle donne ${role}. Pense à cacher tes autres salons à @everyone et à les ouvrir à ce rôle.`);
      }
      if (quoi === 'fivem') {
        const a = i.options.getString('adresse').trim().replace(/^https?:\/\//, '').replace(/\/+$/, '');
        if (!/^[a-z0-9.-]+:\d{2,5}$/i.test(a)) return repondre(i, "L'adresse doit ressembler à `51.75.10.20:30120`.");
        await i.deferReply(prive({}));
        c.fivem = { adresse: a, salon: i.options.getChannel('salon').id, message: null };
        db.sauver();
        const e = await fivem.maj(i.guild);
        return i.editReply(e ? `✅ Serveur trouvé : **${e.joueurs}/${e.max}** joueurs. Le statut se met à jour toutes les minutes.` : "C'est enregistré, mais ton serveur ne répond pas pour l'instant. Vérifie l'IP, le port, et qu'il est allumé.");
      }
      if (quoi === 'avertissements') {
        c.paliers = { mute: i.options.getInteger('mute'), kick: i.options.getInteger('kick') };
        return fini(`Muet 1 h à ${c.paliers.mute || 'jamais'}, expulsé à ${c.paliers.kick || 'jamais'}.`);
      }
      if (quoi === 'couleur') {
        const m = /^#?([0-9a-f]{6})$/i.exec(i.options.getString('code').trim());
        if (!m) return repondre(i, 'Donne une couleur comme `#e01226`.');
        c.couleur = `#${m[1].toLowerCase()}`;
        return fini(`Couleur changée pour ${c.couleur}.`);
      }
      if (quoi === 'proprio') {
        if (i.user.id !== i.guild.ownerId) return repondre(i, 'Seul le propriétaire du serveur peut faire ça.');
        const u = i.options.getUser('membre');
        const deja = c.proprios.includes(u.id);
        c.proprios = deja ? c.proprios.filter((x) => x !== u.id) : [...c.proprios, u.id];
        return fini(deja ? `${u} n'est plus co-propriétaire du bot.` : `${u} est maintenant co-propriétaire du bot : l'anti-raid ne le bloquera jamais.`);
      }
    },
  },
  {
    data: new SlashCommandBuilder().setName('ticket-config').setDescription('Règle les tickets').setDefaultMemberPermissions(P.Administrator)
      .addSubcommand((x) => x.setName('panneau').setDescription('Envoie le panneau pour ouvrir un ticket')
        .addChannelOption((o) => o.setName('salon').setDescription('Où ? (ici par défaut)').addChannelTypes(...TEXTE))
        .addStringOption((o) => o.setName('message').setDescription('Texte du panneau').setMaxLength(2000)))
      .addSubcommand((x) => x.setName('type-ajouter').setDescription('Ajoute ou modifie un type de ticket')
        .addStringOption((o) => o.setName('nom').setDescription('Par exemple : Recrutement staff').setRequired(true).setMaxLength(60))
        .addStringOption((o) => o.setName('emoji').setDescription('Un émoji').setMaxLength(60))
        .addStringOption((o) => o.setName('description').setDescription('Petite phrase sous le nom').setMaxLength(100))
        .addRoleOption((o) => o.setName('role').setDescription('Rôle en plus qui voit ces tickets')))
      .addSubcommand((x) => x.setName('type-supprimer').setDescription('Supprime un type de ticket').addStringOption((o) => o.setName('type').setDescription('Lequel ?').setRequired(true).setAutocomplete(true)))
      .addSubcommand((x) => x.setName('reglages').setDescription('Catégorie et nombre de tickets par personne')
        .addChannelOption((o) => o.setName('categorie').setDescription('Où ranger les tickets').addChannelTypes(ChannelType.GuildCategory))
        .addIntegerOption((o) => o.setName('max').setDescription('Tickets ouverts par personne').setMinValue(1).setMaxValue(10))),
    async autocomplete(i) {
      const q = i.options.getFocused().toLowerCase();
      return i.respond(db.lire(i.guild.id).tickets.types.filter((t) => t.nom.toLowerCase().includes(q)).slice(0, 25).map((t) => ({ name: t.nom, value: t.id })));
    },
    async run(i) {
      const c = db.lire(i.guild.id).tickets;
      const quoi = i.options.getSubcommand();
      if (quoi === 'panneau') {
        const ou = i.options.getChannel('salon') ?? i.channel;
        c.message = i.options.getString('message')?.replaceAll('\\n', '\n') ?? c.message;
        const ok = await ou.send(tickets.panneau(i.guild)).then(() => null, (e) => e);
        if (ok) return repondre(i, `Je n'ai pas pu envoyer le panneau dans ${ou} : ${ok.message}`);
        db.sauver();
        return repondre(i, `✅ Panneau envoyé dans ${ou}.`);
      }
      if (quoi === 'type-ajouter') {
        const nom = i.options.getString('nom').trim();
        const id = nom.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || `type-${Date.now()}`;
        const emoji = i.options.getString('emoji')?.trim() ?? '🎫';
        if (!/^(<a?:\w+:\d+>|\p{Extended_Pictographic}[\p{Extended_Pictographic}\u200d\ufe0f\p{Emoji_Modifier}]*|\p{Regional_Indicator}{2})$/u.test(emoji)) return repondre(i, "Cet émoji n'est pas valide. Mets un seul émoji.");
        const t = { id, nom, emoji, description: i.options.getString('description') ?? '', role: i.options.getRole('role')?.id ?? null };
        const k = c.types.findIndex((x) => x.id === id);
        if (k >= 0) c.types[k] = t;
        else if (c.types.length >= 25) return repondre(i, 'Discord limite à 25 types de tickets.');
        else c.types.push(t);
        db.sauver();
        return repondre(i, `✅ Type **${emoji} ${nom}** ${k >= 0 ? 'modifié' : 'ajouté'}. Renvoie le panneau avec \`/ticket-config panneau\` pour l'afficher.`);
      }
      if (quoi === 'type-supprimer') {
        const k = c.types.findIndex((x) => x.id === i.options.getString('type'));
        if (k < 0) return repondre(i, "Ce type n'existe pas.");
        if (c.types.length === 1) return repondre(i, 'Il faut garder au moins un type.');
        const [t] = c.types.splice(k, 1);
        db.sauver();
        return repondre(i, `✅ Type **${t.nom}** supprimé. Renvoie le panneau pour le mettre à jour.`);
      }
      c.categorie = i.options.getChannel('categorie')?.id ?? c.categorie;
      c.max = i.options.getInteger('max') ?? c.max;
      db.sauver();
      return repondre(i, `✅ Tickets rangés dans ${s(c.categorie)}, ${c.max} max par personne.`);
    },
  },
  {
    data: new SlashCommandBuilder().setName('ticket').setDescription('Gère le ticket dans lequel tu es')
      .addSubcommand((x) => x.setName('ajouter').setDescription('Ajoute quelqu\'un au ticket').addUserOption((o) => o.setName('membre').setDescription('Qui ?').setRequired(true)))
      .addSubcommand((x) => x.setName('retirer').setDescription('Retire quelqu\'un du ticket').addUserOption((o) => o.setName('membre').setDescription('Qui ?').setRequired(true)))
      .addSubcommand((x) => x.setName('renommer').setDescription('Change le nom du ticket').addStringOption((o) => o.setName('nom').setDescription('Nouveau nom').setRequired(true).setMaxLength(90)))
      .addSubcommand((x) => x.setName('fermer').setDescription('Ferme le ticket')),
    async run(i) {
      const t = db.lire(i.guild.id).tickets.ouverts[i.channelId];
      if (!t) return repondre(i, "Cette commande s'utilise dans un ticket.");
      const quoi = i.options.getSubcommand();
      if (quoi === 'fermer') { await i.deferReply(prive({})); await tickets.bouton(i, 'fermer'); return i.editReply('C\'est noté.').catch(() => {}); }
      if (!estStaff(i.member)) return repondre(i, 'Seul le staff peut faire ça.');
      if (quoi === 'renommer') {
        await i.deferReply(prive({}));
        const ok = await i.channel.setName(i.options.getString('nom')).then(() => true, () => false);
        return repondre(i, ok ? '✅ Ticket renommé.' : 'Discord limite à 2 changements de nom toutes les 10 minutes. Réessaie plus tard.');
      }
      const u = i.options.getUser('membre');
      if (!await i.guild.members.fetch(u.id).catch(() => null)) return repondre(i, "Cette personne n'est pas sur le serveur.");
      if (quoi === 'retirer' && u.id === t.membre) return repondre(i, "C'est la personne qui a ouvert le ticket : ferme-le plutôt.");
      const ok = await (quoi === 'ajouter' ? tickets.droits(i.channel, u.id, true) : i.channel.permissionOverwrites.delete(u.id)).then(() => true, () => false);
      if (!ok) return repondre(i, "Je n'ai pas pu changer les permissions de ce salon.");
      return i.reply({ content: `${u} a été ${quoi === 'ajouter' ? 'ajouté au' : 'retiré du'} ticket.`, allowedMentions: { users: quoi === 'ajouter' ? [u.id] : [] } });
    },
  },
];
