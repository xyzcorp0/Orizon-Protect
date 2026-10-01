import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder
} from 'discord.js';
import { getAdminIds } from '../utils/adminCheck.js';

const ADMIN_IDS = getAdminIds();

export default {
  name: 'updatebot',

  async execute(message) {
    if (!ADMIN_IDS.includes(message.author.id)) {
      return message.channel.send({ embeds: [
        new EmbedBuilder().setColor(0xFF0000).setDescription('⛔ Permission refusée.')
      ]});
    }

    const embed = new EmbedBuilder()
      .setColor(0xFFA500)
      .setTitle('🔄 Mise à jour de bot')
      .setDescription('Clique sur le bouton ci-dessous pour mettre à jour un bot déployé.')
      .addFields(
        { name: '📋 Requis', value: '• Clé de licence du bot\n• Nouveau token (ou même token)', inline: false },
        { name: 'ℹ️ Info', value: 'Le bot sera arrêté, mis à jour et redémarré automatiquement.', inline: false }
      )
      .setFooter({ text: "Graph'Studio Deploy System" })
      .setTimestamp();

    await message.channel.send({
      embeds: [embed],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('open_update_modal')
            .setLabel('Mettre à jour un bot')
            .setStyle(ButtonStyle.Primary)
            .setEmoji('🔄')
        )
      ]
    });
  }
};


