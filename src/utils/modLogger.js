const { PermissionFlagsBits } = require('discord.js');
const { getDb } = require('../database/db');
const { modEmbed, COLORS, makeEmbed } = require('./embeds');
const { formatDuration } = require('./duration');

/**
 * Sends an embed to the configured log channel for a guild & category.
 */
async function sendAuditLog(guild, category, embed) {
  if (!guild) return false;
  try {
    const channelId = getDb().getLogChannel(guild.id, category);
    if (!channelId) return false;

    const channel = guild.channels.cache.get(channelId) || (await guild.channels.fetch(channelId).catch(() => null));
    if (!channel || !channel.isTextBased()) return false;

    const me = guild.members.me;
    if (me && !channel.permissionsFor(me).has([PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks])) {
      return false;
    }

    await channel.send({ embeds: [embed] });
    return true;
  } catch {
    return false;
  }
}

/**
 * Records a moderation case in SQLite and posts it to the moderation log channel.
 */
async function recordModCase({ guild, action, target, moderator, reason, durationMs = null }) {
  const targetId = target.id;
  const targetTag = target.tag || target.username || target.user?.tag || `User ${targetId}`;
  const modId = moderator.id;
  const modTag = moderator.tag || moderator.username || moderator.user?.tag || `Mod ${modId}`;

  const modCase = getDb().createModCase({
    guildId: guild.id,
    action,
    targetId,
    targetTag,
    moderatorId: modId,
    moderatorTag: modTag,
    reason: reason || 'No reason provided',
    durationMs,
  });

  const colorMap = {
    BAN: COLORS.ERROR,
    TEMPBAN: COLORS.ERROR,
    SOFTBAN: COLORS.ERROR,
    KICK: COLORS.MOD,
    TIMEOUT: COLORS.WARNING,
    WARN: COLORS.WARNING,
    AUTOMOD_WARN: COLORS.WARNING,
    AUTOMOD_TIMEOUT: COLORS.WARNING,
    UNBAN: COLORS.SUCCESS,
    UNTIMEOUT: COLORS.SUCCESS,
  };

  const embed = makeEmbed(
    colorMap[action] || COLORS.MOD,
    `Case #${modCase.case_number} | ${action}`,
    null
  )
    .addFields(
      { name: 'Target', value: `<@${targetId}> (\`${targetTag}\` | \`${targetId}\`)`, inline: true },
      { name: 'Moderator', value: `<@${modId}> (\`${modTag}\`)`, inline: true },
      { name: 'Reason', value: modCase.reason, inline: false }
    )
    .setFooter({ text: `Case #${modCase.case_number}` });

  if (durationMs) {
    embed.addFields({ name: 'Duration', value: formatDuration(durationMs), inline: true });
  }

  await sendAuditLog(guild, 'moderation', embed);
  return modCase;
}

/**
 * Attempts to DM a user about a moderation action. Fails silently if DMs are closed.
 */
async function notifyUserModAction(user, guildName, action, reason, durationMs = null) {
  if (!user || user.bot) return false;
  try {
    const embed = modEmbed(
      `Moderation Notice — ${guildName}`,
      `You have received a **${action}** in **${guildName}**.`
    ).addFields({ name: 'Reason', value: reason || 'No reason provided' });

    if (durationMs) {
      embed.addFields({ name: 'Duration', value: formatDuration(durationMs) });
    }

    await user.send({ embeds: [embed] });
    return true;
  } catch {
    return false;
  }
}

module.exports = {
  sendAuditLog,
  recordModCase,
  notifyUserModAction,
};
