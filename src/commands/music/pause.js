const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('pause').setDescription('Pause the currently playing track'),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || !queue.current) {
      return interaction.reply({ embeds: [errorEmbed('Nothing Playing', 'There is no active playback.')], flags: MessageFlags.Ephemeral });
    }
    if (interaction.member?.voice?.channelId !== queue.voiceChannel.id) {
      return interaction.reply({ embeds: [errorEmbed('Join Voice Channel', `Join <#${queue.voiceChannel.id}> first.`)], flags: MessageFlags.Ephemeral });
    }
    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('DJ Required', 'You need the DJ or Staff role.')], flags: MessageFlags.Ephemeral });
    }
    if (!queue.pause()) {
      return interaction.reply({ embeds: [errorEmbed('Already Paused', 'Playback is already paused.')], flags: MessageFlags.Ephemeral });
    }
    await queue.refreshNowPlayingCard();
    return interaction.reply({ embeds: [musicEmbed('Paused', `Paused **${queue.current.title}**.`)] });
  },
};
