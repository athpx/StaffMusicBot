const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase, notifyUserModAction } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ban')
    .setDescription('Permanently ban a user from the server')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addUserOption((opt) => opt.setName('user').setDescription('User to ban').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for ban').setRequired(false))
    .addIntegerOption((opt) =>
      opt.setName('delete_days').setDescription('Days of messages to delete (0-7)').setMinValue(0).setMaxValue(7).setRequired(false)
    ),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to ban members.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const deleteDays = interaction.options.getInteger('delete_days') ?? 0;

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    if (member) {
      const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
      if (!check.ok) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Ban', check.reason)], flags: MessageFlags.Ephemeral });
      }
      if (!member.bannable) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Ban', 'I cannot ban this member due to role hierarchy or missing permissions.')], flags: MessageFlags.Ephemeral });
      }
    } else if (user.id === interaction.user.id || user.id === interaction.guild.ownerId || user.id === interaction.client.user.id) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Ban', 'You cannot ban yourself, the bot, or the server owner.')], flags: MessageFlags.Ephemeral });
    }

    await notifyUserModAction(user, interaction.guild.name, 'Permanent Ban', reason);
    await interaction.guild.members.ban(user.id, {
      deleteMessageSeconds: deleteDays * 86400,
      reason: `${interaction.user.tag}: ${reason}`,
    });

    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'BAN',
      target: user,
      moderator: interaction.user,
      reason,
    });

    return interaction.reply({
      embeds: [successEmbed(`User Banned — Case #${modCase.case_number}`, `**User:** ${user.tag} (\`${user.id}\`)\n**Reason:** ${reason}`)],
    });
  },
};
