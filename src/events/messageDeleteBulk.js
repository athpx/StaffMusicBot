const { Events } = require('discord.js');
const { COLORS, makeEmbed, truncate } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.MessageDeleteBulk,
  async execute(messages, channel) {
    if (!channel?.guild) return;
    const count = messages.size;
    const preview = Array.from(messages.values())
      .reverse()
      .slice(0, 8)
      .map((m) => `• **${m.author?.tag || 'Unknown'}:** ${truncate(m.content || '[No text]', 80)}`)
      .join('\n');

    const embed = makeEmbed(
      COLORS.ERROR,
      `🧹 Bulk Messages Deleted (${count})`,
      `**Channel:** <#${channel.id}>\n\n${preview || 'No cached message previews.'}`
    );

    await sendAuditLog(channel.guild, 'messages', embed);
  },
};
