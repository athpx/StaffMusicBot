const { Events } = require('discord.js');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = [
  {
    name: Events.GuildRoleCreate,
    async execute(role) {
      await sendAuditLog(
        role.guild,
        'roles',
        makeEmbed(COLORS.SUCCESS, '🏷️ Role Created', `**Role:** <@&${role.id}> (\`${role.name}\`)`).setFooter({ text: `Role ID: ${role.id}` })
      );
    },
  },
  {
    name: Events.GuildRoleDelete,
    async execute(role) {
      await sendAuditLog(
        role.guild,
        'roles',
        makeEmbed(COLORS.ERROR, '🗑️ Role Deleted', `**Role:** \`${role.name}\``).setFooter({ text: `Role ID: ${role.id}` })
      );
    },
  },
  {
    name: Events.GuildRoleUpdate,
    async execute(oldRole, newRole) {
      const changes = [];
      if (oldRole.name !== newRole.name) changes.push(`**Name:** \`${oldRole.name}\` → \`${newRole.name}\``);
      if (oldRole.hexColor !== newRole.hexColor) changes.push(`**Color:** \`${oldRole.hexColor}\` → \`${newRole.hexColor}\``);
      if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) changes.push('**Permissions updated**');
      if (changes.length === 0) return;

      await sendAuditLog(
        newRole.guild,
        'roles',
        makeEmbed(COLORS.INFO, '✏️ Role Updated', `<@&${newRole.id}>\n${changes.join('\n')}`).setFooter({ text: `Role ID: ${newRole.id}` })
      );
    },
  },
];
