import { EmbedBuilder } from 'discord.js';
import { getAdminIds } from '../utils/adminCheck.js';
const ADMIN_IDS = getAdminIds();
export default {
  name: 'dnd',
  async execute(message, args, client) {
    // Vérifie si l'utilisateur est buyer ou admin hardcodé
    const isBuyer = global.buyers?.includes(message.author.id);
    const isHardcodedAdmin = ADMIN_IDS.includes(message.author.id);

    if (!isBuyer && !isHardcodedAdmin) return message.channel.send({ embeds: [new EmbedBuilder().setColor(0xFF0000).setDescription('⛔ Permission refusée.')] });
    client.user.setPresence({ status: 'dnd' });
    return message.channel.send({ embeds: [new EmbedBuilder().setColor(0xFF0000).setDescription('✅ Présence définie sur : **ne pas déranger** 🔴').setFooter({ text: `Par ${message.author.tag}` }).setTimestamp()] });
  }
};
