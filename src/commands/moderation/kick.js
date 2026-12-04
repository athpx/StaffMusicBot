const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');
const { recordModCase, notifyUserModAction } = require('../../utils/modLogger');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('kick')
    .setDescription('Kick a member from the server')
    .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers)
    .addUserOption((opt) => opt.setName('user').setDescription('Member to kick').setRequired(true))
    .addStringOption((opt) => opt.setName('reason').setDescription('Reason for kick').setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.KickMembers)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to kick members.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const reason = interaction.options.getString('reason') || 'No reason provided';
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
    if (!check.ok) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Kick', check.reason)], flags: MessageFlags.Ephemeral });
    }
    if (!member.kickable) {
      return interaction.reply({ embeds: [errorEmbed('Cannot Kick', 'I lack permissions or role hierarchy to kick this member.')], flags: MessageFlags.Ephemeral });
    }

    await notifyUserModAction(user, interaction.guild.name, 'Kick', reason);
    await member.kick(`${interaction.user.tag}: ${reason}`);
    const modCase = await recordModCase({
      guild: interaction.guild,
      action: 'KICK',
      target: user,
      moderator: interaction.user,
      reason,
    });

    return interaction.reply({
      embeds: [successEmbed(`Member Kicked — Case #${modCase.case_number}`, `**User:** ${user.tag} (\`${user.id}\`)\n**Reason:** ${reason}`)],
    });
  },
};
