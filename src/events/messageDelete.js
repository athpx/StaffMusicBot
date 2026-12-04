const { Events } = require('discord.js');
const { COLORS, makeEmbed, truncate } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.MessageDelete,
  async execute(message) {
    if (!message.guild || message.author?.bot) return;

    const authorText = message.author ? `<@${message.author.id}> (\`${message.author.tag}\`)` : 'Unknown User';
    const content = message.content ? truncate(message.content, 1000) : '*[No text content]*';

    const embed = makeEmbed(COLORS.ERROR, '🗑️ Message Deleted', null)
      .addFields(
        { name: 'Author', value: authorText, inline: true },
        { name: 'Channel', value: `<#${message.channelId}>`, inline: true },
        { name: 'Content', value: content, inline: false }
      )
      .setFooter({ text: `Message ID: ${message.id}` });

    if (message.attachments && message.attachments.size > 0) {
      embed.addFields({
        name: 'Attachments',
        value: Array.from(message.attachments.values())
          .map((a) => a.name || a.url)
          .join(', '),
      });
    }

    await sendAuditLog(message.guild, 'messages', embed);
  },
};
