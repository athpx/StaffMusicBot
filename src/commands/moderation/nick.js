const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { hasStaffAccess, checkModHierarchy } = require('../../utils/permissions');
const { successEmbed, errorEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('nick')
    .setDescription('Change or reset a member nickname')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageNicknames)
    .addUserOption((opt) => opt.setName('user').setDescription('Member to rename').setRequired(true))
    .addStringOption((opt) => opt.setName('nickname').setDescription('New nickname (leave blank to reset)').setMaxLength(32).setRequired(false)),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageNicknames)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You do not have permission to manage nicknames.')], flags: MessageFlags.Ephemeral });
    }

    const user = interaction.options.getUser('user', true);
    const nickname = interaction.options.getString('nickname') || null;
    const member = await interaction.guild.members.fetch(user.id).catch(() => null);

    if (!member) {
      return interaction.reply({ embeds: [errorEmbed('Not Found', 'User is not in this server.')], flags: MessageFlags.Ephemeral });
    }

    if (user.id !== interaction.user.id) {
      const check = checkModHierarchy(interaction.member, member, interaction.guild.members.me);
      if (!check.ok) {
        return interaction.reply({ embeds: [errorEmbed('Cannot Rename', check.reason)], flags: MessageFlags.Ephemeral });
      }
    }

    await member.setNickname(nickname, `Changed by ${interaction.user.tag}`);
    return interaction.reply({
      embeds: [
        successEmbed(
          'Nickname Updated',
          nickname
            ? `Updated <@${user.id}>'s nickname to **${nickname}**.`
            : `Reset <@${user.id}>'s nickname to default.`
        ),
      ],
    });
  },
};
