const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed, warnEmbed, infoEmbed } = require('../../utils/embeds');
const { recordModCase, notifyUserModAction } = require('../../utils/modLogger');
const { parseDuration, formatDuration } = require('../../utils/duration');

async function executeThresholdAction(guild, targetMember, botUser, threshold) {
  const reason = `Auto-punishment: Reached ${threshold.warn_count} warnings`;
  if (threshold.action === 'timeout') {
    const ms = Math.min(threshold.duration_ms || 3_600_000, 28 * 86_400_000);
    if (targetMember.moderatable) {
      await targetMember.timeout(ms, reason);
      await recordModCase({ guild, action: 'TIMEOUT', target: targetMember.user, moderator: botUser, reason, durationMs: ms });
      return `Timed out for **${formatDuration(ms)}**`;
    }
  } else if (threshold.action === 'kick') {
    if (targetMember.kickable) {
      await targetMember.kick(reason);
      await recordModCase({ guild, action: 'KICK', target: targetMember.user, moderator: botUser, reason });
      return 'Kicked from server';
    }
  } else if (threshold.action === 'tempban') {
    if (targetMember.bannable) {
      const ms = threshold.duration_ms || 86_400_000;
      await targetMember.ban({ reason, deleteMessageSeconds: 0 });
      getDb().addTempPunishment({
        guildId: guild.id,
        userId: targetMember.id,
        type: 'tempban',
        expiresAt: Date.now() + ms,
        reason,
      });
      await recordModCase({ guild, action: 'TEMPBAN', target: targetMember.user, moderator: botUser, reason, durationMs: ms });
      return `Temp-banned for **${formatDuration(ms)}**`;
    }
  } else if (threshold.action === 'ban') {
    if (targetMember.bannable) {
      await targetMember.ban({ reason, deleteMessageSeconds: 0 });
      await recordModCase({ guild, action: 'BAN', target: targetMember.user, moderator: botUser, reason });
      return 'Permanently banned';
    }
  }
  return null;
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('warn')
    .setDescription('Manage member warnings and auto-punishment strike thresholds')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('Warn a member and trigger auto-punishment thresholds if reached')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to warn').setRequired(true))
        .addStringOption((opt) => opt.setName('reason').setDescription('Reason for warning').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('View all warnings for a member')
        .addUserOption((opt) => opt.setName('user').setDescription('Member to inspect').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Remove a specific warning by ID')
        .addIntegerOption((opt) => opt.setName('id').setDescription('Warning ID').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('clear')
        .setDescription('Clear all warnings for a member')
        .addUserOption((opt) => opt.setName('user').setDescription('Member whose warnings to clear').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('threshold-set')
        .setDescription('Set automatic punishment when a user reaches X warnings')
        .addIntegerOption((opt) => opt.setName('count').setDescription('Warning count trigger').setMinValue(1).setMaxValue(50).setRequired(true))
        .addStringOption((opt) =>
          opt
            .setName('action')
            .setDescription('Action to execute')
            .setRequired(true)
            .addChoices(
              { name: 'Timeout', value: 'timeout' },
              { name: 'Kick', value: 'kick' },
              { name: 'Temp-Ban', value: 'tempban' },
              { name: 'Ban', value: 'ban' }
            )
        )
        .addStringOption((opt) => opt.setName('duration').setDescription('Duration for timeout/tempban (e.g. 1h, 1d)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('threshold-remove')
        .setDescription('Remove an auto-punishment warning threshold')
        .addIntegerOption((opt) => opt.setName('count').setDescription('Warning count trigger to remove').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('threshold-list').setDescription('List all warning auto-punishment thresholds')),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have staff access.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guild.id;

    if (sub === 'add') {
      const targetUser = interaction.options.getUser('user', true);
      const reason = interaction.options.getString('reason', true);
      const targetMember = await interaction.guild.members.fetch(targetUser.id).catch(() => null);

      if (targetMember) {
        const check = checkModHierarchy(interaction.member, targetMember, interaction.guild.members.me);
        if (!check.ok) {
          return interaction.reply({ embeds: [errorEmbed('Cannot Warn', check.reason)], flags: MessageFlags.Ephemeral });
        }
      }

      const warnRes = db.addWarning(guildId, targetUser.id, interaction.user.id, reason);
      await notifyUserModAction(targetUser, interaction.guild.name, `Warning (#${warnRes.totalCount})`, reason);
      const modCase = await recordModCase({
        guild: interaction.guild,
        action: 'WARN',
        target: targetUser,
        moderator: interaction.user,
        reason,
      });

      let thresholdNote = '';
      const threshold = db.getWarnThreshold(guildId, warnRes.totalCount);
      if (threshold && targetMember) {
        try {
          const outcome = await executeThresholdAction(interaction.guild, targetMember, interaction.client.user, threshold);
          if (outcome) {
            thresholdNote = `\n⚡ **Auto-Punishment Triggered (${warnRes.totalCount} warnings):** ${outcome}`;
          }
        } catch (err) {
          thresholdNote = `\n⚠️ Threshold reached, but auto-punishment failed: ${err.message}`;
        }
      }

      return interaction.reply({
        embeds: [
          warnEmbed(
            `Member Warned — Case #${modCase.case_number}`,
            `**User:** <@${targetUser.id}> (\`${targetUser.tag}\`)\n**Warning ID:** \`#${warnRes.id}\` (Total: **${warnRes.totalCount}**)\n**Reason:** ${reason}${thresholdNote}`
          ),
        ],
      });
    }

    if (sub === 'list') {
      const targetUser = interaction.options.getUser('user', true);
      const warnings = db.getWarnings(guildId, targetUser.id);
      if (warnings.length === 0) {
        return interaction.reply({
          embeds: [infoEmbed('Warnings', `<@${targetUser.id}> has **0** active warnings.`)],
          flags: MessageFlags.Ephemeral,
        });
      }

      const lines = warnings.slice(0, 15).map((w) => {
        const ts = Math.floor(w.created_at / 1000);
        return `• **ID #${w.id}** (<t:${ts}:R>) by <@${w.moderator_id}>: ${w.reason}`;
      });
      return interaction.reply({
        embeds: [
          infoEmbed(`Warnings for ${targetUser.tag} (${warnings.length})`, lines.join('\n')),
        ],
      });
    }

    if (sub === 'remove') {
      const id = interaction.options.getInteger('id', true);
      const removed = db.removeWarning(guildId, id);
      return interaction.reply({
        embeds: [
          removed
            ? successEmbed('Warning Removed', `Deleted warning **#${id}**.`)
            : errorEmbed('Not Found', `No warning with ID **#${id}** exists in this server.`),
        ],
      });
    }

    if (sub === 'clear') {
      const targetUser = interaction.options.getUser('user', true);
      const cleared = db.clearWarnings(guildId, targetUser.id);
      return interaction.reply({
        embeds: [successEmbed('Warnings Cleared', `Cleared **${cleared}** warning(s) for <@${targetUser.id}>.`)],
      });
    }

    if (sub === 'threshold-set') {
      const count = interaction.options.getInteger('count', true);
      const action = interaction.options.getString('action', true);
      const durationStr = interaction.options.getString('duration');
      let durationMs = null;

      if (action === 'timeout' || action === 'tempban') {
        durationMs = durationStr ? parseDuration(durationStr) : action === 'timeout' ? 3_600_000 : 86_400_000;
        if (!durationMs) {
          return interaction.reply({ embeds: [errorEmbed('Invalid Duration', 'Provide a valid duration like `30m`, `2h`, or `1d`.')], flags: MessageFlags.Ephemeral });
        }
      }

      db.setWarnThreshold(guildId, count, action, durationMs);
      return interaction.reply({
        embeds: [
          successEmbed(
            'Warn Threshold Saved',
            `At **${count} warnings** → **${action.toUpperCase()}**${durationMs ? ` (${formatDuration(durationMs)})` : ''}.`
          ),
        ],
      });
    }

    if (sub === 'threshold-remove') {
      const count = interaction.options.getInteger('count', true);
      const removed = db.removeWarnThreshold(guildId, count);
      return interaction.reply({
        embeds: [
          removed
            ? successEmbed('Threshold Removed', `Removed auto-punishment for **${count}** warnings.`)
            : errorEmbed('Not Found', `No threshold configured for **${count}** warnings.`),
        ],
      });
    }

    if (sub === 'threshold-list') {
      const list = db.listWarnThresholds(guildId);
      const desc = list.length
        ? list
            .map((t) => `• **${t.warn_count} warnings** → \`${t.action.toUpperCase()}\`${t.duration_ms ? ` (${formatDuration(t.duration_ms)})` : ''}`)
            .join('\n')
        : 'No warning thresholds configured.';
      return interaction.reply({ embeds: [infoEmbed('Warning Auto-Punishment Thresholds', desc)] });
    }
  },
};
