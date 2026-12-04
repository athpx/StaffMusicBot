const { Events, AuditLogEvent } = require('discord.js');
const { getDb } = require('../database/db');
const { buildGoodbyeEmbed } = require('../commands/community/welcome');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.GuildMemberRemove,
  async execute(member) {
    const db = getDb();
    const cfg = db.getWelcomeConfig(member.guild.id);

    if (cfg.goodbye_enabled && cfg.goodbye_channel_id) {
      const ch =
        member.guild.channels.cache.get(cfg.goodbye_channel_id) ||
        (await member.guild.channels.fetch(cfg.goodbye_channel_id).catch(() => null));
      if (ch && ch.isTextBased()) {
        await ch.send({ embeds: [buildGoodbyeEmbed(member, cfg)] }).catch(() => {});
      }
    }

    let kickNote = '';
    try {
      const logs = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 1 });
      const entry = logs.entries.first();
      if (entry && entry.target?.id === member.id && Date.now() - entry.createdTimestamp < 5000) {
        kickNote = `\n**Kicked By:** <@${entry.executor.id}> — ${entry.reason || 'No reason'}`;
      }
    } catch {
      // Missing ViewAuditLog permission
    }

    await sendAuditLog(
      member.guild,
      'members',
      makeEmbed(COLORS.ERROR, '📤 Member Left', `<@${member.id}> (\`${member.user.tag}\`)${kickNote}`)
        .setThumbnail(member.user.displayAvatarURL({ size: 128 }))
        .setFooter({ text: `User ID: ${member.id}` })
    );
  },
};
