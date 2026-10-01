import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder
} from 'discord.js';
import { getAdminIds } from '../utils/adminCheck.js';

const ADMIN_IDS = getAdminIds();

export default {
  name: 'deploybot',

  async execute(message) {
    if (!ADMIN_IDS.includes(message.author.id)) {
      return message.channel.send({ embeds: [
        new EmbedBuilder().setColor(0xFF0000).setDescription('⛔ Permission refusée.')
      ]});
    }

    const embed = new EmbedBuilder()
      .setColor(0x00C853)
      .setTitle('🚀 Déploiement de bot')
      .setDescription('Clique sur le bouton ci-dessous pour déployer un bot avec ta licence.')
      .addFields(
        { name: '📋 Requis', value: '• Clé de licence valide\n• Token du bot Discord', inline: false }
      )
      .setFooter({ text: " Deploy System" })
      .setTimestamp();

    await message.channel.send({
      embeds: [embed],
      components: [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId('open_deploy_modal')
            .setLabel('Déployer un bot')
            .setStyle(ButtonStyle.Success)
            .setEmoji('🚀')
        )
      ]
    });
  }
};


