// Statut du serveur FiveM : un message mis à jour toutes les minutes
const db = require('../db');
const { couper, embed, salon } = require('../outils');

async function etat(adresse) {
  const r = await fetch(`http://${adresse}/dynamic.json`, { signal: AbortSignal.timeout(6000), redirect: 'error' });
  if (!r.ok) throw new Error(`réponse ${r.status}`);
  const j = await r.json();
  return { joueurs: Number(j.clients) || 0, max: Number(j.sv_maxclients) || 0, nom: String(j.hostname ?? '').replace(/\^\d/g, '') };
}
function message(guild, adresse, e) {
  const m = embed(guild, e ? '🟢 Serveur en ligne' : '🔴 Serveur hors ligne', e ? `**${couper(e.nom, 200) || guild.name}**` : "Le serveur ne répond pas pour l'instant.").setTimestamp().setFooter({ text: 'Mis à jour toutes les minutes' });
  if (e) m.addFields({ name: 'Joueurs', value: `${e.joueurs} / ${e.max}`, inline: true });
  m.addFields({ name: 'Connexion (F8)', value: `\`connect ${adresse}\``, inline: true });
  return { content: '', embeds: [m] };
}
async function maj(guild) {
  const f = db.lire(guild.id).fivem;
  if (!f.adresse) return null;
  const e = await etat(f.adresse).catch(() => null);
  const s = await salon(guild, f.salon);
  if (s) {
    const m = f.message ? await s.messages.fetch(f.message).catch(() => null) : null;
    if (m) await m.edit(message(guild, f.adresse, e)).catch(() => {});
    else { const n = await s.send(message(guild, f.adresse, e)).catch(() => null); if (n) { f.message = n.id; db.sauver(); } }
  }
  return e;
}
module.exports = { maj, etat };
