const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { FILTER_CHOICES, getFilter } = require('../../music/filters');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('filter')
    .setDescription('Apply a real-time FFmpeg audio filter to playback')
    .addStringOption((opt) =>
      opt
        .setName('preset')
        .setDescription('Audio filter preset')
        .setRequired(true)
        .addChoices(...FILTER_CHOICES)
    ),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || !queue.current) {
      return interaction.reply({ embeds: [errorEmbed('Nothing Playing', 'Start playing music before applying filters.')], flags: MessageFlags.Ephemeral });
    }
    if (interaction.member?.voice?.channelId !== queue.voiceChannel.id) {
      return interaction.reply({ embeds: [errorEmbed('Join Voice Channel', `Join <#${queue.voiceChannel.id}> first.`)], flags: MessageFlags.Ephemeral });
    }
    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('DJ Required', 'You need the DJ or Staff role.')], flags: MessageFlags.Ephemeral });
    }

    const preset = interaction.options.getString('preset', true);
    await interaction.deferReply();
    await queue.setFilter(preset);
    const f = getFilter(preset);
    return interaction.editReply({
      embeds: [musicEmbed('Audio Filter Applied', `Now using **${f.emoji} ${f.label}** — ${f.description}.`)],
    });
  },
};
