const { Events } = require('discord.js');
const { getDb } = require('../database/db');
const { buildWelcomeEmbed } = require('../commands/community/welcome');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.GuildMemberAdd,
  async execute(member) {
    const db = getDb();
    const cfg = db.getWelcomeConfig(member.guild.id);

    // Auto-Role on join
    if (cfg.autorole_id) {
      const role = member.guild.roles.cache.get(cfg.autorole_id);
      if (role && role.position < member.guild.members.me.roles.highest.position) {
        await member.roles.add(role, 'Auto-role on join').catch(() => {});
      }
    }

    // Welcome card
    if (cfg.welcome_enabled && cfg.welcome_channel_id) {
      const ch =
        member.guild.channels.cache.get(cfg.welcome_channel_id) ||
        (await member.guild.channels.fetch(cfg.welcome_channel_id).catch(() => null));
      if (ch && ch.isTextBased()) {
        await ch.send({ embeds: [buildWelcomeEmbed(member, cfg)] }).catch(() => {});
      }
    }

    // Member audit log
    const createdTs = Math.floor(member.user.createdTimestamp / 1000);
    await sendAuditLog(
      member.guild,
      'members',
      makeEmbed(
        COLORS.SUCCESS,
        '📥 Member Joined',
        `<@${member.id}> (\`${member.user.tag}\`)\n**Account Created:** <t:${createdTs}:R>`
      )
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
        .setFooter({ text: `User ID: ${member.id}` })
    );
  },
};
