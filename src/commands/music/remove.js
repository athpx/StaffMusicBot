const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('remove')
    .setDescription('Remove a specific track from the queue by position')
    .addIntegerOption((opt) => opt.setName('position').setDescription('Queue position (starting at 1)').setMinValue(1).setRequired(true)),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || queue.tracks.length === 0) {
      return interaction.reply({ embeds: [errorEmbed('Queue Empty', 'There are no upcoming tracks to remove.')], flags: MessageFlags.Ephemeral });
    }
    if (interaction.member?.voice?.channelId !== queue.voiceChannel.id) {
      return interaction.reply({ embeds: [errorEmbed('Join Voice Channel', `Join <#${queue.voiceChannel.id}> first.`)], flags: MessageFlags.Ephemeral });
    }
    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('DJ Required', 'You need the DJ or Staff role.')], flags: MessageFlags.Ephemeral });
    }

    const pos = interaction.options.getInteger('position', true);
    if (pos > queue.tracks.length) {
      return interaction.reply({
        embeds: [errorEmbed('Invalid Position', `Queue only has **${queue.tracks.length}** upcoming track(s).`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    const [removed] = queue.tracks.splice(pos - 1, 1);
    await queue.refreshNowPlayingCard();
    return interaction.reply({ embeds: [musicEmbed('Removed from Queue', `Removed **#${pos}. ${removed.title}**.`)] });
  },
};
