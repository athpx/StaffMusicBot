const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('loop')
    .setDescription('Set loop mode (off, track, or queue)')
    .addStringOption((opt) =>
      opt
        .setName('mode')
        .setDescription('Loop mode')
        .setRequired(true)
        .addChoices(
          { name: 'Off', value: 'off' },
          { name: 'Current Track', value: 'track' },
          { name: 'Entire Queue', value: 'queue' }
        )
    ),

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

    const mode = interaction.options.getString('mode', true);
    queue.loopMode = mode;
    await queue.refreshNowPlayingCard();
    return interaction.reply({ embeds: [musicEmbed('Loop Updated', `Loop mode set to **${mode.toUpperCase()}**.`)] });
  },
};
