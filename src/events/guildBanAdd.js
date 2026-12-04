const { Events } = require('discord.js');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.GuildBanAdd,
  async execute(ban) {
    await sendAuditLog(
      ban.guild,
      'moderation',
      makeEmbed(COLORS.ERROR, '🔨 Member Banned', `**User:** ${ban.user.tag} (\`${ban.user.id}\`)\n**Reason:** ${ban.reason || 'No reason recorded'}`)
    );
  },
};
