const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('leave').setDescription('Disconnect the bot from the voice channel'),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue) {
      return interaction.reply({ embeds: [errorEmbed('Not Connected', 'I am not in a voice channel.')], flags: MessageFlags.Ephemeral });
    }
    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('DJ Required', 'You need the DJ or Staff role.')], flags: MessageFlags.Ephemeral });
    }
    queue.destroy();
    return interaction.reply({ embeds: [musicEmbed('Disconnected', 'Left the voice channel and cleared the queue.')] });
  },
};
