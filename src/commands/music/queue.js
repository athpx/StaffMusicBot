const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { errorEmbed, musicEmbed, truncate } = require('../../utils/embeds');
const { formatTrackTime } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('queue')
    .setDescription('View the upcoming music queue')
    .addIntegerOption((opt) => opt.setName('page').setDescription('Page number').setMinValue(1).setRequired(false)),

  async execute(interaction) {
    const queue = musicManager.getQueue(interaction.guild.id);
    if (!queue || (!queue.current && queue.tracks.length === 0)) {
      return interaction.reply({ embeds: [errorEmbed('Queue Empty', 'There are no tracks in the queue.')], flags: MessageFlags.Ephemeral });
    }

    const perPage = 10;
    const totalPages = Math.max(1, Math.ceil(queue.tracks.length / perPage));
    const page = Math.min(totalPages, interaction.options.getInteger('page') || 1);
    const start = (page - 1) * perPage;
    const slice = queue.tracks.slice(start, start + perPage);

    const list = slice
      .map(
        (t, idx) =>
          `**${start + idx + 1}.** [${truncate(t.title, 48)}](${t.url}) \`[${
            t.durationSec > 0 ? formatTrackTime(t.durationSec) : 'LIVE'
          }]\` — ${t.requestedBy ? `<@${t.requestedBy.id}>` : 'Unknown'}`
      )
      .join('\n');

    const totalDuration = queue.tracks.reduce((sum, t) => sum + (t.durationSec || 0), 0);
    const nowPlaying = queue.current
      ? `**Now Playing:** [${queue.current.title}](${queue.current.url}) \`[${
          queue.current.durationSec > 0 ? formatTrackTime(queue.current.durationSec) : 'LIVE'
        }]\`\n\n`
      : '';

    const embed = musicEmbed(
      `Music Queue (${queue.tracks.length} upcoming)`,
      `${nowPlaying}${list || '_No upcoming tracks._'}`
    ).setFooter({
      text: `Page ${page}/${totalPages} • Total Upcoming: ${formatTrackTime(totalDuration)} • Loop: ${queue.loopMode.toUpperCase()}`,
    });

    return interaction.reply({ embeds: [embed] });
  },
};
