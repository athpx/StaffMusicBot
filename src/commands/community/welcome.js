const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed, COLORS, makeEmbed } = require('../../utils/embeds');

function formatWelcomeText(template, member, fallback) {
  const raw = template || fallback;
  return raw
    .replace(/\{user\}/g, `<@${member.id}>`)
    .replace(/\{username\}/g, member.user.username)
    .replace(/\{server\}/g, member.guild.name)
    .replace(/\{memberCount\}/g, String(member.guild.memberCount));
}

function buildWelcomeEmbed(member, cfg) {
  const text = formatWelcomeText(
    cfg.welcome_message,
    member,
    'Welcome {user} to **{server}**! You are member **#{memberCount}**.'
  );
  const createdTs = Math.floor(member.user.createdTimestamp / 1000);
  const embed = makeEmbed(COLORS.SUCCESS, `👋 Welcome to ${member.guild.name}!`, text)
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .addFields(
      { name: 'Member', value: `${member.user.tag} (\`${member.id}\`)`, inline: true },
      { name: 'Account Created', value: `<t:${createdTs}:R>`, inline: true },
      { name: 'Member Count', value: `#${member.guild.memberCount}`, inline: true }
    );
  if (cfg.welcome_banner_url) {
    embed.setImage(cfg.welcome_banner_url);
  }
  return embed;
}

function buildGoodbyeEmbed(member, cfg) {
  const text = formatWelcomeText(
    cfg.goodbye_message,
    member,
    '**{username}** has left **{server}**. We now have **{memberCount}** members.'
  );
  return makeEmbed(COLORS.NEUTRAL, '👋 Member Left', text)
    .setThumbnail(member.user.displayAvatarURL({ size: 256 }))
    .setFooter({ text: `User ID: ${member.id}` });
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('welcome')
    .setDescription('Configure Welcome cards, Goodbye cards, and Auto-Role on join')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) =>
      sub
        .setName('set-welcome')
        .setDescription('Enable and configure welcome cards')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('Welcome channel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addStringOption((opt) =>
          opt.setName('message').setDescription('Variables: {user}, {username}, {server}, {memberCount}').setRequired(false)
        )
        .addStringOption((opt) => opt.setName('banner_url').setDescription('Optional banner image URL').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('set-goodbye')
        .setDescription('Enable and configure goodbye cards')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('Goodbye channel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addStringOption((opt) =>
          opt.setName('message').setDescription('Variables: {user}, {username}, {server}, {memberCount}').setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('autorole')
        .setDescription('Set or clear the role automatically given to new members')
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to auto-assign (omit to clear)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('disable')
        .setDescription('Disable welcome or goodbye messages')
        .addStringOption((opt) =>
          opt
            .setName('type')
            .setDescription('Which greeting to disable')
            .setRequired(true)
            .addChoices({ name: 'Welcome', value: 'welcome' }, { name: 'Goodbye', value: 'goodbye' })
        )
    )
    .addSubcommand((sub) => sub.setName('test').setDescription('Preview your configured welcome & goodbye cards'))
    .addSubcommand((sub) => sub.setName('status').setDescription('View welcome, goodbye, and autorole configuration')),

  buildWelcomeEmbed,
  buildGoodbyeEmbed,

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You need Manage Server or staff permissions.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'set-welcome') {
      const channel = interaction.options.getChannel('channel', true);
      const message = interaction.options.getString('message') || null;
      const banner = interaction.options.getString('banner_url') || null;
      if (banner && !/^https?:\/\//i.test(banner)) {
        return interaction.reply({ embeds: [errorEmbed('Invalid URL', 'Banner URL must start with `http://` or `https://`.')], flags: MessageFlags.Ephemeral });
      }
      db.updateWelcomeConfig(guildId, {
        welcome_enabled: 1,
        welcome_channel_id: channel.id,
        welcome_message: message,
        welcome_banner_url: banner,
      });
      return interaction.reply({
        embeds: [successEmbed('Welcome Configured', `Welcome cards enabled in <#${channel.id}>.`)],
      });
    }

    if (sub === 'set-goodbye') {
      const channel = interaction.options.getChannel('channel', true);
      const message = interaction.options.getString('message') || null;
      db.updateWelcomeConfig(guildId, {
        goodbye_enabled: 1,
        goodbye_channel_id: channel.id,
        goodbye_message: message,
      });
      return interaction.reply({
        embeds: [successEmbed('Goodbye Configured', `Goodbye cards enabled in <#${channel.id}>.`)],
      });
    }

    if (sub === 'autorole') {
      const role = interaction.options.getRole('role');
      if (role && role.position >= interaction.guild.members.me.roles.highest.position) {
        return interaction.reply({
          embeds: [errorEmbed('Role Hierarchy Error', 'That role is higher than or equal to my highest role, so I cannot assign it.')],
          flags: MessageFlags.Ephemeral,
        });
      }
      db.updateWelcomeConfig(guildId, { autorole_id: role ? role.id : null });
      return interaction.reply({
        embeds: [
          successEmbed(
            'Auto-Role Updated',
            role ? `New members will automatically receive <@&${role.id}>.` : 'Auto-role on join has been cleared.'
          ),
        ],
      });
    }

    if (sub === 'disable') {
      const type = interaction.options.getString('type', true);
      db.updateWelcomeConfig(guildId, type === 'welcome' ? { welcome_enabled: 0 } : { goodbye_enabled: 0 });
      return interaction.reply({ embeds: [successEmbed('Disabled', `Disabled **${type}** messages.`)] });
    }

    if (sub === 'test') {
      const cfg = db.getWelcomeConfig(guildId);
      const embeds = [buildWelcomeEmbed(interaction.member, cfg), buildGoodbyeEmbed(interaction.member, cfg)];
      return interaction.reply({ content: 'Preview of Welcome & Goodbye cards:', embeds, flags: MessageFlags.Ephemeral });
    }

    if (sub === 'status') {
      const cfg = db.getWelcomeConfig(guildId);
      return interaction.reply({
        embeds: [
          infoEmbed('Welcome & Auto-Role Settings', null).addFields(
            {
              name: 'Welcome Card',
              value: cfg.welcome_enabled ? `✅ Enabled in <#${cfg.welcome_channel_id}>` : '❌ Disabled',
              inline: true,
            },
            {
              name: 'Goodbye Card',
              value: cfg.goodbye_enabled ? `✅ Enabled in <#${cfg.goodbye_channel_id}>` : '❌ Disabled',
              inline: true,
            },
            {
              name: 'Auto-Role',
              value: cfg.autorole_id ? `<@&${cfg.autorole_id}>` : 'None',
              inline: true,
            }
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
