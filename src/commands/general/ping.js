const { SlashCommandBuilder, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { resolveYtDlpBinary } = require('../../music/ytdlp');
const { infoEmbed } = require('../../utils/embeds');
const { formatDuration } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder().setName('ping').setDescription('Check bot latency, uptime, active music players, and voice engine status'),

  async execute(interaction) {
    const wsPing = Math.round(interaction.client.ws.ping);
    const uptime = formatDuration(interaction.client.uptime || 0);
    const activeQueues = musicManager.queues.size;
    let ytdlpStatus = '✅ Ready';
    try {
      resolveYtDlpBinary();
    } catch {
      ytdlpStatus = '❌ Missing (run npm run setup)';
    }

    const embed = infoEmbed('🏓 Pong — System Status', null).addFields(
      { name: 'WebSocket Latency', value: `${wsPing} ms`, inline: true },
      { name: 'Uptime', value: uptime, inline: true },
      { name: 'Servers', value: `${interaction.client.guilds.cache.size}`, inline: true },
      { name: 'Active Music Players', value: `${activeQueues}`, inline: true },
      { name: 'yt-dlp Engine', value: ytdlpStatus, inline: true },
      { name: 'Node.js', value: process.version, inline: true }
    );

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  },
};
