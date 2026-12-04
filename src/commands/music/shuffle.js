const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder().setName('shuffle').setDescription('Shuffle all upcoming tracks in the queue'),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || queue.tracks.length < 2) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Shuffle', 'Need at least 2 upcoming tracks in the queue.')], flags: MessageFlags.Ephemeral });
    }
    if (interaction.member?.voice?.channelId !== queue.voiceChannel.id) {
      return interaction.reply({ embeds: [errorEmbed('Join Voice Channel', `Join <#${queue.voiceChannel.id}> first.`)], flags: MessageFlags.Ephemeral });
    }
    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('DJ Required', 'You need the DJ or Staff role.')], flags: MessageFlags.Ephemeral });
    }

    const count = queue.shuffle();
    await queue.refreshNowPlayingCard();
    return interaction.reply({ embeds: [musicEmbed('Queue Shuffled', `Shuffled **${count}** upcoming tracks.`)] });
  },
};
