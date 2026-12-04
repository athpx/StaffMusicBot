const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const { getDb, LOG_CATEGORIES } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed } = require('../../utils/embeds');

const CATEGORY_CHOICES = [
  { name: 'Messages (delete, edit, bulk delete)', value: 'messages' },
  { name: 'Voice (join, leave, move, mute/deaf)', value: 'voice' },
  { name: 'Members (join, leave, nick, role/timeout updates)', value: 'members' },
  { name: 'Roles (create, delete, update)', value: 'roles' },
  { name: 'Moderation (cases, bans, automod)', value: 'moderation' },
  { name: 'Server (channels, tickets, locks)', value: 'server' },
];

module.exports = {
  data: new SlashCommandBuilder()
    .setName('logs')
    .setDescription('Configure full server audit log channels by category or all-in-one')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('set-all')
        .setDescription('Route all audit log categories to a single channel')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('Target log channel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('set')
        .setDescription('Set a log channel for a specific audit log category')
        .addStringOption((opt) =>
          opt
            .setName('category')
            .setDescription('Log category')
            .setRequired(true)
            .addChoices(...CATEGORY_CHOICES)
        )
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('Target log channel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('disable')
        .setDescription('Disable one log category or all audit logs')
        .addStringOption((opt) =>
          opt
            .setName('category')
            .setDescription('Log category (omit to disable all)')
            .setRequired(false)
            .addChoices(...CATEGORY_CHOICES)
        )
    )
    .addSubcommand((sub) => sub.setName('status').setDescription('View configured audit log channels')),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You need Manage Server or staff permissions.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'set-all') {
      const channel = interaction.options.getChannel('channel', true);
      db.setAllLogChannels(guildId, channel.id);
      return interaction.reply({
        embeds: [successEmbed('Audit Logs Configured', `All **${LOG_CATEGORIES.length}** audit log categories now send to <#${channel.id}>.`)],
      });
    }

    if (sub === 'set') {
      const category = interaction.options.getString('category', true);
      const channel = interaction.options.getChannel('channel', true);
      db.setLogChannel(guildId, category, channel.id);
      return interaction.reply({
        embeds: [successEmbed('Audit Log Updated', `**${category}** logs now send to <#${channel.id}>.`)],
      });
    }

    if (sub === 'disable') {
      const category = interaction.options.getString('category');
      if (category) {
        db.removeLogChannel(guildId, category);
        return interaction.reply({ embeds: [successEmbed('Audit Log Disabled', `Disabled **${category}** audit logging.`)] });
      }
      db.clearAllLogChannels(guildId);
      return interaction.reply({ embeds: [successEmbed('Audit Logs Disabled', 'Cleared all audit log channels for this server.')] });
    }

    if (sub === 'status') {
      const configured = new Map(db.listLogChannels(guildId).map((r) => [r.category, r.channel_id]));
      const lines = LOG_CATEGORIES.map((cat) => {
        const chId = configured.get(cat);
        return `• **${cat}:** ${chId ? `<#${chId}>` : '❌ Not set'}`;
      });
      return interaction.reply({ embeds: [infoEmbed('Audit Log Configuration', lines.join('\n'))], flags: MessageFlags.Ephemeral });
    }
  },
};
