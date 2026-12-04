const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase, notifyUserModAction } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('softban')
    .setDescription('Ban and immediately unban a user to clear their recent messages')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((opt) => opt.setName('user').setDescription('User to softban').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for softban').setRequired(false))
    .addIntegerOption((opt) =>
      opt.setName('delete_days').setDescription('Days of messages to purge (1-7)').setMinValue(1).setMaxValue(7).setRequired(false)
    ),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to softban members.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const deleteDays = interaction.options.getInteger('delete_days') ?? 1;

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (member) {
      const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
      if (!check.ok) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Softban', check.reason)], flags: MessageFlags.Ephemeral });
      }
      if (!member.bannable) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Softban', 'I cannot ban this member due to role hierarchy.')], flags: MessageFlags.Ephemeral });
      }
    }

    await notifyUserModAction(user, interaction.guild.name, 'Softban (Kick + Message Purge)', reason);
    await interaction.guild.members.ban(user.id, {
      deleteMessageSeconds: deleteDays * 86400,
      reason: `[Softban] ${interaction.user.tag}: ${reason}`,
    });
    await interaction.guild.members.unban(user.id, `[Softban Immediate Unban] ${interaction.user.tag}`);

    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'SOFTBAN',
      target: user,
      moderator: interaction.user,
      reason,
    });

    return interaction.reply({
      embeds: [
        successEmbed(
          `User Softbanned — Case #${modCase.case_number}`,
          `**User:** ${user.tag} (\`${user.id}\`)\n**Purged:** Last ${deleteDays} day(s) of messages\n**Reason:** ${reason}`
        ),
      ],
    });
  },
};
