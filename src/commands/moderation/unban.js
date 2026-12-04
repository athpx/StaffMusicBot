const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('unban')
    .setDescription('Unban a user by their Discord user ID')
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers)
    .addStringOption((opt) => opt.setName('user_id').setDescription('Discord user ID to unban').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for unban').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.BanMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to unban users.')], flags: MessageFlags.Ephemeral });
    }

    const userId = interaction.options.getString('user_id', true).trim().replace(/[<@!>]/g, '');
    const reason = interaction.options.getString('reason') || 'No reason provided';

    const ban = await interaction.guild.bans.fetch(userId).catch(() => null);
    if (!ban) {
      return interaction.reply({ embeds: [errorEmbed('Not Banned', `No active ban found for ID \`${userId}\`.`)], flags: MessageFlags.Ephemeral });
    }

    await interaction.guild.members.unban(userId, `${interaction.user.tag}: ${reason}`);
    getDb().deactivateTempPunishmentsForUser(interaction.guild.id, userId, 'tempban');

    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'UNBAN',
      target: ban.user,
      moderator: interaction.user,
      reason,
    });

    return interaction.reply({
      embeds: [successEmbed(`User Unbanned — Case #${modCase.case_number}`, `**User:** ${ban.user.tag} (\`${ban.user.id}\`)\n**Reason:** ${reason}`)],
    });
  },
};
