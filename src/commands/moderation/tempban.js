const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase, notifyUserModAction } = require('../../utils/modLogger');
const { parseDuration, formatDuration } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('tempban')
    .setDescription('Temporarily ban a user and automatically unban when time expires')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((opt) => opt.setName('user').setDescription('User to temp-ban').setRequired(true))
    .addStringOption((opt) => opt.setName('duration').setDescription('Ban duration (e.g. 12h, 3d, 1w)').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for temp-ban').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to temp-ban members.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const durationStr = interaction.options.getString('duration', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const durationMs = parseDuration(durationStr);

    if (!durationMs || durationMs < 60_000) {
      return interaction.reply({ embeds: [errorEmbed('Invalid Duration', 'Provide a duration of at least `1m` (e.g. `2h`, `7d`).')], flags: MessageFlags.Ephemeral });
    }

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (member) {
      const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
      if (!check.ok) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Temp-Ban', check.reason)], flags: MessageFlags.Ephemeral });
      }
      if (!member.bannable) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Temp-Ban', 'I cannot ban this member due to role hierarchy.')], flags: MessageFlags.Ephemeral });
      }
    }

    await notifyUserModAction(user, interaction.guild.name, 'Temporary Ban', reason, durationMs);
    await interaction.guild.members.ban(user.id, {
      reason: `[Temp-Ban ${formatDuration(durationMs)}] ${interaction.user.tag}: ${reason}`,
    });

    getDb().addTempPunishment({
      guildId: interaction.guild.id,
      userId: user.id,
      type: 'tempban',
      expiresAt: Date.now() + durationMs,
      reason,
    });

    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'TEMPBAN',
      target: user,
      moderator: interaction.user,
      reason,
      durationMs,
    });

    return interaction.reply({
      embeds: [
        successEmbed(
          `User Temp-Banned — Case #${modCase.case_number}`,
          `**User:** ${user.tag} (\`${user.id}\`)\n**Duration:** ${formatDuration(durationMs)}\n**Reason:** ${reason}`
        ),
      ],
    });
  },
};
