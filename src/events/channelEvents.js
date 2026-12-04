const { Events } = require('discord.js');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = [
  {
    name: Events.ChannelCreate,
    async execute(channel) {
      if (!channel.guild) return;
      await sendAuditLog(
        channel.guild,
        'server',
        makeEmbed(COLORS.SUCCESS, '📁 Channel Created', `<#${channel.id}> (\`${channel.name}\`)`).setFooter({ text: `Channel ID: ${channel.id}` })
      );
    },
  },
  {
    name: Events.ChannelDelete,
    async execute(channel) {
      if (!channel.guild) return;
      await sendAuditLog(
        channel.guild,
        'server',
        makeEmbed(COLORS.ERROR, '🗑️ Channel Deleted', `\`#${channel.name}\``).setFooter({ text: `Channel ID: ${channel.id}` })
      );
    },
  },
];
