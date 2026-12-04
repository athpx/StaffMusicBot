const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');
const { parseSeekTime, formatTrackTime } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('seek')
    .setDescription('Jump to a specific timestamp in the current track')
    .addStringOption((opt) => opt.setName('time').setDescription('Timestamp (e.g. 1:30, 90, 1m30s)').setRequired(true)),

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

    const input = interaction.options.getString('time', true);
    const seconds = parseSeekTime(input);
    if (seconds === null || seconds < 0) {
      return interaction.reply({ embeds: [errorEmbed('Invalid Timestamp', 'Use formats like `1:30`, `45`, or `2m15s`.')], flags: MessageFlags.Ephemeral });
    }
    if (queue.current.durationSec > 0 && seconds > queue.current.durationSec) {
      return interaction.reply({
        embeds: [errorEmbed('Out of Range', `Track length is \`${formatTrackTime(queue.current.durationSec)}\`.`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();
    await queue.seek(seconds);
    return interaction.editReply({ embeds: [musicEmbed('Seeked', `Jumped to \`${formatTrackTime(seconds)}\` in **${queue.current.title}**.`)] });
  },
};
