import { PermissionFlagsBits, EmbedBuilder } from 'discord.js';

export default {
  name: 'clear',
  async execute(message, args) {
    try {
      // 🔒 Permission
      if (!message.member.permissions.has(PermissionFlagsBits.ManageMessages)) {
        return message.channel.send({ embeds: [new EmbedBuilder().setColor(0x2B5CFF).setDescription('❌ Tu n’as pas la permission.')] });
      }

      const amount = parseInt(args[0]);

      if (!amount || amount < 1 || amount > 1000) {
        return message.channel.send({ embeds: [new EmbedBuilder().setColor(0x2B5CFF).setDescription('❌ Usage: `+clear <1-1000>`')] });
      }

      let deleted = 0;

      while (deleted < amount) {
        const toDelete = Math.min(amount - deleted, 100);

        const messages = await message.channel.bulkDelete(toDelete, true);
        deleted += messages.size;

        if (messages.size < 100) break; // plus de messages
      }

      const embed = new EmbedBuilder()
        .setColor('#2b5cff')
        .setTitle('🧹 • Messages supprimés')
        .setDescription(`✅ ${deleted} messages supprimés.`)
        .setTimestamp();

      const msg = await message.channel.send({ embeds: [embed] });

      setTimeout(() => msg.delete().catch(() => {}), 3000);

    } catch (err) {
      console.error(err);
      message.channel.send({ embeds: [new EmbedBuilder().setColor(0x2B5CFF).setDescription('❌ Erreur lors de la suppression.')] });
    }
  }
};

