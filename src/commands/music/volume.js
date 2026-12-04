const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('volume')
    .setDescription('Adjust playback volume (1-150%)')
    .addIntegerOption((opt) =>
      opt.setName('level').setDescription('Volume percentage (1-150)').setMinValue(1).setMaxValue(150).setRequired(true)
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

    const level = interaction.options.getInteger('level', true);
    const applied = queue.setVolume(level);
    await queue.refreshNowPlayingCard();
    return interaction.reply({ embeds: [musicEmbed('Volume Updated', `Playback volume set to **${applied}%**.`)] });
  },
};
