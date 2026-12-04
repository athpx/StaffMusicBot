const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { errorEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('nowplaying').setDescription('Show the live interactive Now Playing card'),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || !queue.current) {
      return interaction.reply({ embeds: [errorEmbed('Nothing Playing', 'No song is currently playing.')], flags: MessageFlags.Ephemeral });
    }
    await interaction.reply({ content: 'Refreshing Now Playing card...', flags: MessageFlags.Ephemeral });
    await queue.sendOrUpdateNowPlaying();
  },
};
