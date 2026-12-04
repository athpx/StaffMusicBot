const { Events } = require('discord.js');
const { COLORS, makeEmbed, truncate } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.MessageUpdate,
  async execute(oldMessage, newMessage) {
    if (!newMessage.guild || newMessage.author?.bot) return;
    if (oldMessage.content === newMessage.content) return;
    if (!oldMessage.content && !newMessage.content) return;

    const embed = makeEmbed(COLORS.WARNING, '✏️ Message Edited', `[Jump to Message](${newMessage.url})`)
      .addFields(
        { name: 'Author', value: newMessage.author ? `<@${newMessage.author.id}> (\`${newMessage.author.tag}\`)` : 'Unknown', inline: true },
        { name: 'Channel', value: `<#${newMessage.channelId}>`, inline: true },
        { name: 'Before', value: truncate(oldMessage.content || '*[Uncached]*', 1000), inline: false },
        { name: 'After', value: truncate(newMessage.content || '*[Empty]*', 1000), inline: false }
      )
      .setFooter({ text: `Message ID: ${newMessage.id}` });

    await sendAuditLog(newMessage.guild, 'messages', embed);
  },
};
