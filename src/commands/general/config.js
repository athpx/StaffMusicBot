const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { getDb } = require('../../database/db');
const { successEmbed, infoEmbed, errorEmbed } = require('../../utils/embeds');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('config')
    .setDescription('Configure core Staff and DJ roles for this server')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) => sub.setName('view').setDescription('View current server role settings'))
    .addSubcommand((sub) =>
      sub
        .setName('staffrole')
        .setDescription('Set or clear the Staff role with moderation and ticket access')
        .addRoleOption((opt) => opt.setName('role').setDescription('Staff role (omit to clear)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('djrole')
        .setDescription('Set or clear the DJ role (omit to allow everyone in voice channel)')
        .addRoleOption((opt) => opt.setName('role').setDescription('DJ role (omit to clear)').setRequired(false))
    ),

  async execute(interaction) {
    if (!interaction.member.permissions.has(PermissionFlagsBits.ManageGuild) && !interaction.member.permissions.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You need Manage Server permissions.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'view') {
      const s = db.getGuildSettings(guildId);
      return interaction.reply({
        embeds: [
          infoEmbed('Server Configuration', null).addFields(
            { name: 'Staff Role', value: s.staff_role_id ? `<@&${s.staff_role_id}>` : 'Default (Discord Mod Permissions)', inline: true },
            { name: 'DJ Role', value: s.dj_role_id ? `<@&${s.dj_role_id}>` : 'Open (Anyone in Voice Channel)', inline: true }
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'staffrole') {
      const role = interaction.options.getRole('role');
      db.setStaffRole(guildId, role ? role.id : null);
      return interaction.reply({
        embeds: [
          successEmbed(
            'Staff Role Updated',
            role ? `Members with <@&${role.id}> now have Staff access.` : 'Cleared custom Staff role.'
          ),
        ],
      });
    }

    if (sub === 'djrole') {
      const role = interaction.options.getRole('role');
      db.setDjRole(guildId, role ? role.id : null);
      return interaction.reply({
        embeds: [
          successEmbed(
            'DJ Role Updated',
            role
              ? `Music playback controls now require <@&${role.id}> (or Staff).`
              : 'Cleared DJ role — anyone in the voice channel can now control playback.'
          ),
        ],
      });
    }
  },
};
