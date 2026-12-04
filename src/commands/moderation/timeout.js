const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase, notifyUserModAction } = require('../../utils/modLogger');
const { parseDuration, formatDuration } = require('../../utils/duration');

const MAX_TIMEOUT_MS = 28 * 86_400_000;

module.exports = {
  data: new SlashCommandBuilder()
    .setName('timeout')
    .setDescription('Timeout (mute) a member for a specified duration')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) => opt.setName('user').setDescription('Member to timeout').setRequired(true))
    .addStringOption((opt) => opt.setName('duration').setDescription('Timeout duration (e.g. 10m, 2h, 1d; max 28d)').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for timeout').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to timeout members.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const durationStr = interaction.options.getString('duration', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';

    const durationMs = parseDuration(durationStr);
    if (!durationMs || durationMs < 5000 || durationMs > MAX_TIMEOUT_MS) {
      return interaction.reply({
        embeds: [errorEmbed('Invalid Duration', 'Timeout must be between `5s` and `28d` (e.g. `10m`, `1h`, `7d`).')],
        flags: MessageFlags.Ephemeral,
      });
    }

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
    if (!check.ok) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Timeout', check.reason)], flags: MessageFlags.Ephemeral });
    }
    if (!member.moderatable) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Timeout', 'I lack permission or role hierarchy to timeout this member.')], flags: MessageFlags.Ephemeral });
    }

    await notifyUserModAction(user, interaction.guild.name, 'Timeout', reason, durationMs);
    await member.timeout(durationMs, `${interaction.user.tag}: ${reason}`);

    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'TIMEOUT',
      target: user,
      moderator: interaction.user,
      reason,
      durationMs,
    });

    return interaction.reply({
      embeds: [
        successEmbed(
          `Member Timed Out — Case #${modCase.case_number}`,
          `**User:** <@${user.id}> (\`${user.tag}\`)\n**Duration:** ${formatDuration(durationMs)}\n**Reason:** ${reason}`
        ),
      ],
    });
  },
};
