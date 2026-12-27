const {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, ModalBuilder, OverwriteType,
  PermissionFlagsBits: P, StringSelectMenuBuilder, TextInputBuilder, TextInputStyle,
} = require('discord.js');
const db = require('../db');
const { couper, embed, prive, repondre, log, estStaff } = require('../outils');

const enCreation = new Set();
const VOIR = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];

function menu(guild) {
  const { types } = db.lire(guild.id).tickets;
  return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder()
    .setCustomId('ticket:ouvrir').setPlaceholder('Choisis la raison de ton ticket')
    .addOptions(types.slice(0, 25).map((t) => {
      const o = { label: couper(t.nom, 100), value: t.id };
      if (t.description) o.description = couper(t.description, 100);
      if (t.emoji) o.emoji = t.emoji;
      return o;
    })));
}
function panneau(guild) {
  const e = embed(guild, '🎫 Ouvrir un ticket', db.lire(guild.id).tickets.message).setFooter({ text: guild.name });
  if (guild.iconURL()) e.setThumbnail(guild.iconURL({ size: 256 }));
  return { embeds: [e], components: [menu(guild)] };
}
const boutons = (ferme, pris) => new ActionRowBuilder().addComponents(ferme
  ? [new ButtonBuilder().setCustomId('ticket:rouvrir').setLabel('Rouvrir').setEmoji('🔓').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('ticket:supprimer').setLabel('Supprimer').setEmoji('🗑️').setStyle(ButtonStyle.Danger)]
  : [new ButtonBuilder().setCustomId('ticket:prendre').setLabel(pris ? 'Pris en charge' : 'Prendre en charge').setEmoji('🙋').setStyle(ButtonStyle.Success).setDisabled(Boolean(pris)),
    new ButtonBuilder().setCustomId('ticket:fermer').setLabel('Fermer').setEmoji('🔒').setStyle(ButtonStyle.Danger)]);

async function choisir(i) {
  const c = db.lire(i.guild.id).tickets;
  const type = c.types.find((t) => t.id === i.values[0]);
  if (!type) return repondre(i, "Ce type de ticket n'existe plus. Demande au staff de renvoyer le panneau.");
  const deja = Object.entries(c.ouverts).filter(([id, t]) => t.membre === i.user.id && !t.ferme && i.guild.channels.cache.has(id));
  if (deja.length >= c.max) {
    await repondre(i, `Tu as déjà un ticket ouvert : <#${deja[0][0]}>`);
  } else {
    await i.showModal(new ModalBuilder().setCustomId(`ticket:raison:${type.id}`).setTitle(couper(`Ticket : ${type.nom}`, 45)).addComponents(
      new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('raison').setLabel('Explique ta demande')
        .setStyle(TextInputStyle.Paragraph).setMinLength(5).setMaxLength(1000).setRequired(true)),
    ));
  }
  // Remet le menu à zéro pour pouvoir rechoisir la même raison
  await i.message.edit({ components: [menu(i.guild)] }).catch(() => {});
}

async function creer(i, idType) {
  const { guild } = i;
  const c = db.lire(guild.id);
  const type = c.tickets.types.find((t) => t.id === idType);
  if (!type) return repondre(i, "Ce type de ticket n'existe plus.");
  const cle = `${guild.id}:${i.user.id}`;
  if (enCreation.has(cle)) return repondre(i, 'Ton ticket est déjà en cours de création.');
  enCreation.add(cle);
  try {
    await i.deferReply(prive({}));
    const nb = Object.entries(c.tickets.ouverts).filter(([id, t]) => t.membre === i.user.id && !t.ferme && guild.channels.cache.has(id)).length;
    if (nb >= c.tickets.max) return await repondre(i, 'Tu as déjà un ticket ouvert.');
    const roles = [...new Set([c.roles.staff, type.role])].filter((r) => r && guild.roles.cache.has(r));
    c.tickets.numero += 1;
    const numero = String(c.tickets.numero).padStart(4, '0');
    const salon = await guild.channels.create({
      name: couper(`${type.id}-${i.user.username}-${numero}`, 100), type: ChannelType.GuildText,
      parent: guild.channels.cache.has(c.tickets.categorie) ? c.tickets.categorie : null,
      topic: `Ticket n°${numero} de ${i.user.username} (${i.user.id})`,
      permissionOverwrites: [
        { id: guild.id, type: OverwriteType.Role, deny: [P.ViewChannel] },
        { id: guild.client.user.id, type: OverwriteType.Member, allow: [...VOIR, P.ManageChannels, P.ManageMessages] },
        { id: i.user.id, type: OverwriteType.Member, allow: VOIR },
        ...roles.map((id) => ({ id, type: OverwriteType.Role, allow: VOIR })),
      ],
      reason: `Ticket de ${i.user.username}`,
    });
    c.tickets.ouverts[salon.id] = { membre: i.user.id, type: type.id, numero, date: Date.now(), pris: null, ferme: false };
    db.sauver();
    const e = embed(guild, `${type.emoji || '🎫'} ${type.nom} · n°${numero}`, i.fields.getTextInputValue('raison'))
      .addFields({ name: 'Ouvert par', value: `<@${i.user.id}>`, inline: true }, { name: 'Pris en charge par', value: 'Personne pour le moment', inline: true });
    const m = await salon.send({
      content: `<@${i.user.id}> ${roles.map((r) => `<@&${r}>`).join(' ')}`.trim(),
      embeds: [e], components: [boutons(false, null)], allowedMentions: { users: [i.user.id], roles },
    });
    await m.pin().catch(() => {});
    await repondre(i, `Ton ticket est ouvert : <#${salon.id}>`);
    await log(guild, 'tickets', embed(guild, '🎫 Ticket ouvert', `<#${salon.id}> par <@${i.user.id}> · ${type.nom} · n°${numero}`));
  } catch (e) {
    console.error('[tickets]', e.message);
    await repondre(i, "Je n'ai pas réussi à créer ton ticket. Préviens un membre du staff (il me manque sûrement une permission).");
  } finally { enCreation.delete(cle); }
}

async function transcription(salon, infos) {
  const tous = [];
  let avant;
  while (tous.length < 3000) {
    const lot = await salon.messages.fetch({ limit: 100, before: avant });
    if (!lot.size) break;
    tous.push(...lot.values());
    avant = lot.last().id;
    if (lot.size < 100) break;
  }
  tous.reverse();
  const h = (t) => String(t ?? '').replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[x]));
  const url = (u) => (/^https:\/\//.test(u || '') ? h(u) : '');
  const lignes = tous.map((m) => {
    const pj = [...m.attachments.values()].map((a) => (a.contentType?.startsWith('image/')
      ? `<a href="${url(a.url)}"><img class="pj" src="${url(a.url)}" alt="${h(a.name)}"></a>` : `<a href="${url(a.url)}">${h(a.name)}</a>`)).join(' ');
    const em = m.embeds.map((x) => `<div class="em"><b>${h(x.title)}</b><p>${h(x.description)}</p></div>`).join('');
    return `<div class="m"><img src="${url(m.author.displayAvatarURL({ size: 64, extension: 'png' }))}" alt=""><div><b>${h(m.author.username)}</b> <time>${h(m.createdAt.toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }))}</time><p>${h(m.cleanContent)}</p>${em}${pj}</div></div>`;
  }).join('\n');
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Ticket ${h(infos.numero)}</title>
<style>body{background:#313338;color:#dbdee1;font:16px/1.4 system-ui,sans-serif;margin:0 auto;max-width:900px;padding:24px}h1{font-size:22px;color:#fff}.m{display:flex;gap:14px;padding:8px 0}.m>img{width:40px;height:40px;border-radius:50%}time{color:#949ba4;font-size:12px}p{margin:2px 0;white-space:pre-wrap;overflow-wrap:anywhere}a{color:#00a8fc}.em{border-left:4px solid #e01226;background:#2b2d31;padding:8px 12px;border-radius:4px;margin-top:4px}.pj{max-width:360px;border-radius:6px;margin-top:6px}</style>
<h1>Ticket n°${h(infos.numero)} · ${h(salon.name)}</h1><p>${tous.length} messages · ${h(salon.guild.name)}</p>${lignes}</html>`;
  return { nombre: tous.length, fichier: () => new AttachmentBuilder(Buffer.from(html), { name: `ticket-${infos.numero}.html` }) };
}

const droits = (salon, id, oui) => salon.permissionOverwrites.edit(id, { ViewChannel: oui, SendMessages: oui, ReadMessageHistory: oui, AttachFiles: oui, EmbedLinks: oui }, { type: OverwriteType.Member });

async function bouton(i, action) {
  const c = db.lire(i.guild.id);
  const t = c.tickets.ouverts[i.channelId];
  if (!t) return repondre(i, "Ce salon n'est plus un ticket.");
  const type = c.tickets.types.find((x) => x.id === t.type);
  const staff = estStaff(i.member) || Boolean(type?.role && i.member.roles.cache.has(type.role));

  if (action === 'fermer') {
    if (!staff && i.user.id !== t.membre) return repondre(i, 'Seul le staff ou la personne qui a ouvert le ticket peut le fermer.');
    if (t.ferme) return repondre(i, 'Ce ticket est déjà fermé.');
    t.ferme = true;
    db.sauver();
    await i.deferUpdate?.().catch(() => {});
    await droits(i.channel, t.membre, false).catch(() => {});
    await i.channel.send({ embeds: [embed(i.guild, '🔒 Ticket fermé', `Fermé par <@${i.user.id}>. La personne ne voit plus ce salon.\nLa conversation sera enregistrée quand le ticket sera supprimé.`)], components: [boutons(true)] });
    return log(i.guild, 'tickets', embed(i.guild, '🔒 Ticket fermé', `n°${t.numero} (<@${t.membre}>) par <@${i.user.id}>`));
  }
  if (!staff) return repondre(i, 'Seul le staff peut faire ça.');

  if (action === 'prendre') {
    if (t.pris) return repondre(i, `Ce ticket est déjà pris en charge par <@${t.pris}>.`);
    t.pris = i.user.id;
    db.sauver();
    const { EmbedBuilder } = require('discord.js');
    const e = EmbedBuilder.from(i.message.embeds[0]);
    e.spliceFields(1, 1, { name: 'Pris en charge par', value: `<@${i.user.id}>`, inline: true });
    await i.update({ embeds: [e], components: [boutons(false, true)] });
    return i.channel.send({ content: `<@${t.membre}>, <@${i.user.id}> s'occupe de ton ticket.`, allowedMentions: { users: [t.membre] } });
  }
  if (action === 'rouvrir') {
    if (!t.ferme) return repondre(i, 'Ce ticket est déjà ouvert.');
    t.ferme = false;
    db.sauver();
    await droits(i.channel, t.membre, true).catch(() => {});
    return i.update({ embeds: [embed(i.guild, '🔓 Ticket rouvert', `Rouvert par <@${i.user.id}>.`)], components: [boutons(false, t.pris)] });
  }
  if (action === 'supprimer') {
    if (t.suppression) return repondre(i, 'La suppression est déjà en cours.');
    t.suppression = true;
    await i.deferReply();
    let tr;
    try { tr = await transcription(i.channel, t); } catch (e) {
      delete t.suppression;
      return i.editReply(`Je n'ai pas pu enregistrer la conversation (${couper(e.message, 200)}). Je ne supprime donc pas le ticket.`);
    }
    const envoye = await log(i.guild, 'tickets', {
      embeds: [embed(i.guild, '🗑️ Ticket supprimé', `**n°${t.numero}** · ${type?.nom ?? t.type}\nOuvert par <@${t.membre}>\nPris en charge par ${t.pris ? `<@${t.pris}>` : 'personne'}\nSupprimé par <@${i.user.id}>\n${tr.nombre} messages`).setTimestamp()],
      files: [tr.fichier()],
    });
    const m = await i.client.users.fetch(t.membre).catch(() => null);
    await m?.send({ content: `Ton ticket n°${t.numero} sur **${i.guild.name}** est terminé. Voici la conversation.`, files: [tr.fichier()] }).catch(() => {});
    await i.editReply(envoye ? 'Conversation enregistrée. Suppression dans 5 secondes...' : "Aucun salon de logs n'est réglé, la conversation n'est pas gardée ici. Suppression dans 5 secondes...");
    setTimeout(() => {
      i.channel.delete(`Ticket supprimé par ${i.user.username}`).then(() => { delete c.tickets.ouverts[i.channelId]; db.sauver(); }, (e) => { delete t.suppression; console.error('[tickets]', e.message); });
    }, 5000);
  }
}

// Salon de ticket supprimé à la main : on l'oublie (sauf si l'anti-nuke l'a recréé entre-temps)
function salonSupprime(salon) {
  setTimeout(() => {
    const { ouverts } = db.lire(salon.guild.id).tickets;
    if (ouverts[salon.id]) { delete ouverts[salon.id]; db.sauver(); }
  }, 30e3).unref();
}

module.exports = { panneau, choisir, creer, bouton, droits, salonSupprime };
