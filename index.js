const { ActivityType, Client, Events, GatewayIntentBits: I, Options, Partials } = require('discord.js');
const path = require('node:path');

try { process.loadEnvFile(path.join(__dirname, '.env')); } catch { /* le token peut aussi venir de l'hébergeur */ }

const db = require('./src/db');
const { repondre } = require('./src/outils');
const antiraid = require('./src/modules/antiraid');
const nuke = require('./src/modules/antinuke');
const tickets = require('./src/modules/tickets');
const logs = require('./src/modules/logs');
const accueil = require('./src/modules/accueil');
const fivem = require('./src/modules/fivem');
const { keepAlive } = require('./keep_alive.js');

const commandes = new Map(['config', 'antiraid', 'moderation', 'utiles'].flatMap((f) => require(`./src/commandes/${f}`)).map((c) => [c.data.name, c]));

const api = process.env.API_DISCORD; // seulement pour les tests
const client = new Client({
  intents: [I.Guilds, I.GuildMembers, I.GuildModeration, I.GuildMessages, I.MessageContent, I.GuildVoiceStates, I.GuildWebhooks],
  partials: [Partials.GuildMember],
  makeCache: Options.cacheWithLimits({ ...Options.DefaultMakeCacheSettings, MessageManager: 200 }),
  allowedMentions: { parse: ['users'], repliedUser: false },
  ...(api ? { rest: { api } } : {}),
});

// Une erreur dans un module ne doit jamais arrêter le bot
const sur = (evenement, f) => client.on(evenement, async (...a) => {
  try { await f(...a); } catch (e) { console.error(`[${evenement}]`, e); }
});

async function preparer(guild) {
  await guild.commands.set([...commandes.values()].map((c) => c.data.toJSON()));
  await guild.members.fetch().catch(() => console.error(`[démarrage] ${guild.name} : impossible de lire la liste des membres`));
  for (const t of Object.values(db.lire(guild.id).tickets.ouverts)) delete t.suppression;
  antiraid.programmerFin(guild);
}

client.once(Events.ClientReady, async () => {
  console.log(`Connecté : ${client.user.username} sur ${client.guilds.cache.size} serveur(s)`);
  for (const g of client.guilds.cache.values()) await preparer(g).catch((e) => console.error(`[démarrage] ${g.name} :`, e.message));
  console.log('Commandes installées, le bot est prêt.');
  const tour = async () => {
    let total = null;
    for (const g of client.guilds.cache.values()) {
      const e = await fivem.maj(g).catch(() => null);
      if (e) total = (total ?? 0) + e.joueurs;
    }
    client.user.setActivity(total === null ? '/aide' : `${total} joueur${total > 1 ? 's' : ''} en ville`, { type: ActivityType.Watching });
  };
  tour();
  setInterval(tour, 60e3);
});
sur(Events.GuildCreate, preparer);

sur(Events.GuildMemberAdd, async (m) => {
  logs.arrivee(m);
  if (await antiraid.arrivee(m)) return;
  if (!m.user.bot) await accueil.bienvenue(m);
});
sur(Events.GuildMemberRemove, async (m) => {
  if (m.id === client.user.id) return;
  logs.depart(m);
  if (!m.user.bot && !antiraid.raidEnCours(m.guild)) await accueil.depart(m);
});
sur(Events.GuildMemberUpdate, logs.membreModifie);
sur(Events.VoiceStateUpdate, logs.vocal);
sur(Events.MessageCreate, antiraid.message);
sur(Events.MessageDelete, logs.messageSupprime);
sur(Events.MessageBulkDelete, logs.messagesSupprimes);
sur(Events.MessageUpdate, async (a, b) => { logs.messageModifie(a, b); if (!b.partial && a.content !== b.content) await antiraid.message(b); });
sur(Events.ChannelDelete, (c) => { nuke.retenirSalon(c); if (c.guild) tickets.salonSupprime(c); });
sur(Events.ChannelUpdate, nuke.salonModifie);
sur(Events.GuildRoleDelete, nuke.retenirRole);
sur(Events.GuildAuditLogEntryCreate, async (e, g) => { logs.journal(e, g); await nuke.journal(e, g); });

client.on(Events.InteractionCreate, async (i) => {
  if (!i.inCachedGuild()) return;
  try {
    if (i.isChatInputCommand()) return void await commandes.get(i.commandName)?.run(i);
    if (i.isAutocomplete()) return void await commandes.get(i.commandName)?.autocomplete?.(i);
    const [quoi, a, b] = (i.customId ?? '').split(':');
    if (quoi === 'ticket') {
      if (i.isStringSelectMenu()) await tickets.choisir(i);
      else if (i.isModalSubmit()) await tickets.creer(i, b);
      else if (i.isButton()) await tickets.bouton(i, a);
    } else if (quoi === 'verif') await (i.isButton() ? accueil.demander(i) : accueil.verifier(i));
    else if (quoi === 'role') await commandes.get('roles').bouton(i, a);
  } catch (e) {
    console.error(`[${i.commandName ?? i.customId}]`, e);
    if (!i.isAutocomplete()) await repondre(i, "Oups, quelque chose a raté. Regarde la console du bot, ou vérifie mes permissions.").catch(() => {});
  }
});

client.on(Events.Error, (e) => console.error('[discord]', e.message));
process.on('unhandledRejection', (e) => console.error('[erreur]', e));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { try { db.sauverMaintenant(); } catch (e) { console.error(e.message); } client.destroy().finally(() => process.exit(0)); });

if (!process.env.TOKEN) {
  console.error("Il manque le token. Ouvre le fichier .env et colle ton token après TOKEN= (regarde LISEZMOI.md).");
  process.exit(2);
}
keepAlive();
client.login(process.env.TOKEN).catch((e) => {
  // Code 2 : à corriger à la main. Code 1 : souci passager, demarrer.bat relance tout seul.
  const intents = /disallowed intents/i.test(e.message);
  const token = /invalid token|unauthorized/i.test(e.message);
  if (intents) console.error('Active « Server Members Intent » et « Message Content Intent » sur la page de ton bot (https://discord.com/developers/applications, onglet Bot).');
  else if (token) console.error('Le token est faux. Refais-en un sur la page de ton bot et recolle-le dans .env');
  else console.error('Connexion impossible :', e.message);
  process.exit(intents || token ? 2 : 1);
});
