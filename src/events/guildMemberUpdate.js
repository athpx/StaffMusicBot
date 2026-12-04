const { Events } = require('discord.js');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.GuildMemberUpdate,
  async execute(oldMember, newMember) {
    const changes = [];

    if (oldMember.nickname !== newMember.nickname) {
      changes.push(`**Nickname:** \`${oldMember.nickname || oldMember.user.username}\` → \`${newMember.nickname || newMember.user.username}\``);
    }

    const addedRoles = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
    const removedRoles = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
    if (addedRoles.size > 0) {
      changes.push(`**Roles Added:** ${addedRoles.map((r) => `<@&${r.id}>`).join(', ')}`);
    }
    if (removedRoles.size > 0) {
      changes.push(`**Roles Removed:** ${removedRoles.map((r) => `<@&${r.id}>`).join(', ')}`);
    }

    const oldTimeout = oldMember.communicationDisabledUntilTimestamp || 0;
    const newTimeout = newMember.communicationDisabledUntilTimestamp || 0;
    if (oldTimeout !== newTimeout) {
      changes.push(
        newTimeout > Date.now()
          ? `**Timeout Applied Until:** <t:${Math.floor(newTimeout / 1000)}:F>`
          : '**Timeout Cleared**'
      );
    }

    if (changes.length === 0) return;

    await sendAuditLog(
      newMember.guild,
      'members',
      makeEmbed(COLORS.INFO, '👤 Member Updated', `<@${newMember.id}> (\`${newMember.user.tag}\`)\n${changes.join('\n')}`).setFooter({
        text: `User ID: ${newMember.id}`,
      })
    );
  },
};
