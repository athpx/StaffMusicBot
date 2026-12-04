const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('untimeout')
    .setDescription('Remove an active timeout from a member')
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((opt) => opt.setName('user').setDescription('Member to untimeout').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for removing timeout').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ModerateMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to untimeout members.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';

    const member = await interaction.guild.members.fetch(user.id).catch(() => null);
    const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
    if (!check.ok) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Untimeout', check.reason)], flags: MessageFlags.Ephemeral });
    }
    if (!member.isCommunicationDisabled()) {
      return interaction.reply({ embeds: [errorEmbed('Not Timed Out', `<@${user.id}> is not currently timed out.`)], flags: MessageFlags.Ephemeral });
    }

    await member.timeout(null, `${interaction.user.tag}: ${reason}`);
    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'UNTIMEOUT',
      target: user,
      moderator: interaction.user,
      reason,
    });

    return interaction.reply({
      embeds: [successEmbed(`Timeout Removed — Case #${modCase.case_number}`, `**User:** <@${user.id}> (\`${user.tag}\`)\n**Reason:** ${reason}`)],
    });
  },
};
