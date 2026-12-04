const { Events } = require('discord.js');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.GuildBanRemove,
  async execute(ban) {
    await sendAuditLog(
      ban.guild,
      'moderation',
      makeEmbed(COLORS.SUCCESS, '🔓 Member Unbanned', `**User:** ${ban.user.tag} (\`${ban.user.id}\`)`)
    );
  },
};
