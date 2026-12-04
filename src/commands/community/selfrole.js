const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ChannelType,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  StringSelectMenuBuilder,
} = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed, COLORS, makeEmbed } = require('../../utils/embeds');

const STYLE_MAP = {
  Primary: ButtonStyle.Primary,
  Secondary: ButtonStyle.Secondary,
  Success: ButtonStyle.Success,
  Danger: ButtonStyle.Danger,
};

function renderSelfRolePayload(panel, options) {
  const embed = makeEmbed(
    COLORS.PRIMARY,
    panel.title,
    panel.description || 'Use the controls below to add or remove roles for yourself.'
  );

  if (!options || options.length === 0) {
    embed.setFooter({ text: `Panel #${panel.panel_id} • Add options with /selfrole add-option` });
    return { embeds: [embed], components: [] };
  }

  embed.addFields({
    name: 'Available Roles',
    value: options
      .map((o) => `• ${o.emoji ? `${o.emoji} ` : ''}<@&${o.role_id}>${o.description ? ` — ${o.description}` : ''}`)
      .join('\n'),
  });
  embed.setFooter({ text: `Panel #${panel.panel_id} • Click to toggle role` });

  if (panel.mode === 'dropdown') {
    const select = new StringSelectMenuBuilder()
      .setCustomId(`selfrole:menu:${panel.panel_id}`)
      .setPlaceholder('Select roles to toggle...')
      .setMinValues(1)
      .setMaxValues(Math.min(options.length, 25))
      .addOptions(
        options.slice(0, 25).map((o) => {
          const item = { label: o.label.slice(0, 100), value: o.role_id };
          if (o.emoji) item.emoji = o.emoji;
          if (o.description) item.description = o.description.slice(0, 100);
          return item;
        })
      );
    return { embeds: [embed], components: [new ActionRowBuilder().addComponents(select)] };
  }

  // Buttons mode (up to 25 buttons, 5 per row)
  const rows = [];
  const limited = options.slice(0, 25);
  for (let i = 0; i < limited.length; i += 5) {
    const chunk = limited.slice(i, i + 5);
    const row = new ActionRowBuilder();
    for (const o of chunk) {
      const btn = new ButtonBuilder()
        .setCustomId(`selfrole:btn:${panel.panel_id}:${o.role_id}`)
        .setLabel(o.label.slice(0, 80))
        .setStyle(STYLE_MAP[o.style] || ButtonStyle.Secondary);
      if (o.emoji) btn.setEmoji(o.emoji);
      row.addComponents(btn);
    }
    rows.push(row);
  }

  return { embeds: [embed], components: rows };
}

async function syncPanelMessage(guild, panelId) {
  const db = getDb();
  const panel = db.getSelfRolePanel(panelId);
  if (!panel || !panel.message_id) return;
  const options = db.listSelfRoleOptions(panelId);
  const channel = guild.channels.cache.get(panel.channel_id) || (await guild.channels.fetch(panel.channel_id).catch(() => null));
  if (!channel || !channel.isTextBased()) return;
  const msg = await channel.messages.fetch(panel.message_id).catch(() => null);
  if (!msg) return;
  await msg.edit(renderSelfRolePayload(panel, options)).catch(() => {});
}

async function handleSelfRoleInteraction(interaction) {
  const member = interaction.member;
  const botTopPos = interaction.guild.members.me.roles.highest.position;

  if (interaction.isButton() && interaction.customId.startsWith('selfrole:btn:')) {
    const parts = interaction.customId.split(':');
    const roleId = parts[3];
    const role = interaction.guild.roles.cache.get(roleId);
    if (!role || role.position >= botTopPos) {
      return interaction.reply({
        embeds: [errorEmbed('Role Unavailable', 'That role is missing or above my highest role.')],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (member.roles.cache.has(roleId)) {
      await member.roles.remove(roleId, 'Self-role toggle');
      return interaction.reply({ embeds: [infoEmbed('Role Removed', `Removed <@&${roleId}>.`)], flags: MessageFlags.Ephemeral });
    }
    await member.roles.add(roleId, 'Self-role toggle');
    return interaction.reply({ embeds: [successEmbed('Role Added', `Added <@&${roleId}>.`)], flags: MessageFlags.Ephemeral });
  }

  if (interaction.isStringSelectMenu() && interaction.customId.startsWith('selfrole:menu:')) {
    const added = [];
    const removed = [];
    const failed = [];

    for (const roleId of interaction.values) {
      const role = interaction.guild.roles.cache.get(roleId);
      if (!role || role.position >= botTopPos) {
        failed.push(`<@&${roleId}>`);
        continue;
      }
      if (member.roles.cache.has(roleId)) {
        await member.roles.remove(roleId, 'Self-role dropdown toggle');
        removed.push(`<@&${roleId}>`);
      } else {
        await member.roles.add(roleId, 'Self-role dropdown toggle');
        added.push(`<@&${roleId}>`);
      }
    }

    const lines = [];
    if (added.length) lines.push(`**Added:** ${added.join(', ')}`);
    if (removed.length) lines.push(`**Removed:** ${removed.join(', ')}`);
    if (failed.length) lines.push(`**Unavailable:** ${failed.join(', ')}`);

    return interaction.reply({
      embeds: [successEmbed('Roles Updated', lines.join('\n') || 'No changes made.')],
      flags: MessageFlags.Ephemeral,
    });
  }
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('selfrole')
    .setDescription('Create and manage interactive button or dropdown self-role panels')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
    .addSubcommand((sub) =>
      sub
        .setName('create-panel')
        .setDescription('Create a new self-role panel message')
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('Channel to post the panel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addStringOption((opt) => opt.setName('title').setDescription('Embed title').setMaxLength(100).setRequired(true))
        .addStringOption((opt) =>
          opt
            .setName('mode')
            .setDescription('Interaction style')
            .setRequired(true)
            .addChoices({ name: 'Buttons', value: 'buttons' }, { name: 'Dropdown Menu', value: 'dropdown' })
        )
        .addStringOption((opt) => opt.setName('description').setDescription('Optional panel description').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('add-option')
        .setDescription('Add a role option to an existing self-role panel')
        .addIntegerOption((opt) => opt.setName('panel_id').setDescription('Panel ID').setMinValue(1).setRequired(true))
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to grant/remove').setRequired(true))
        .addStringOption((opt) => opt.setName('label').setDescription('Button or menu label').setMaxLength(80).setRequired(true))
        .addStringOption((opt) => opt.setName('emoji').setDescription('Optional emoji').setRequired(false))
        .addStringOption((opt) => opt.setName('description').setDescription('Short role description').setMaxLength(100).setRequired(false))
        .addStringOption((opt) =>
          opt
            .setName('style')
            .setDescription('Button color (for buttons mode)')
            .setRequired(false)
            .addChoices(
              { name: 'Blue (Primary)', value: 'Primary' },
              { name: 'Grey (Secondary)', value: 'Secondary' },
              { name: 'Green (Success)', value: 'Success' },
              { name: 'Red (Danger)', value: 'Danger' }
            )
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove-option')
        .setDescription('Remove a role option from a self-role panel')
        .addIntegerOption((opt) => opt.setName('panel_id').setDescription('Panel ID').setMinValue(1).setRequired(true))
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to remove from panel').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('list-panels').setDescription('List all self-role panels in this server'))
    .addSubcommand((sub) =>
      sub
        .setName('delete-panel')
        .setDescription('Delete a self-role panel and its message')
        .addIntegerOption((opt) => opt.setName('panel_id').setDescription('Panel ID to delete').setMinValue(1).setRequired(true))
    ),

  handleSelfRoleInteraction,

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageRoles)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You need Manage Roles or staff permissions.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'create-panel') {
      const channel = interaction.options.getChannel('channel', true);
      const title = interaction.options.getString('title', true);
      const mode = interaction.options.getString('mode', true);
      const description = interaction.options.getString('description') || null;

      const panel = db.createSelfRolePanel({ guildId, channelId: channel.id, title, description, mode });
      const msg = await channel.send(renderSelfRolePayload(panel, []));
      db.setSelfRolePanelMessage(panel.panel_id, msg.id);

      return interaction.reply({
        embeds: [
          successEmbed(
            `Self-Role Panel #${panel.panel_id} Created`,
            `Posted in <#${channel.id}> (${mode} mode).\nAdd roles with \`/selfrole add-option panel_id:${panel.panel_id} ...\``
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'add-option') {
      const panelId = interaction.options.getInteger('panel_id', true);
      const panel = db.getSelfRolePanel(panelId);
      if (!panel || panel.guild_id !== guildId) {
        return interaction.reply({ embeds: [errorEmbed('Panel Not Found', `Panel **#${panelId}** was not found in this server.`)], flags: MessageFlags.Ephemeral });
      }

      const role = interaction.options.getRole('role', true);
      if (role.managed || role.id === interaction.guild.roles.everyone.id) {
        return interaction.reply({ embeds: [errorEmbed('Invalid Role', 'Cannot assign `@everyone` or bot-managed roles.')], flags: MessageFlags.Ephemeral });
      }
      if (role.position >= interaction.guild.members.me.roles.highest.position) {
        return interaction.reply({
          embeds: [errorEmbed('Role Hierarchy Error', 'That role is higher than or equal to my highest role.')],
          flags: MessageFlags.Ephemeral,
        });
      }

      const label = interaction.options.getString('label', true);
      const emoji = interaction.options.getString('emoji')?.trim() || null;
      const description = interaction.options.getString('description')?.trim() || null;
      const style = interaction.options.getString('style') || 'Secondary';

      db.upsertSelfRoleOption({ panelId, roleId: role.id, label, emoji, description, style });
      await syncPanelMessage(interaction.guild, panelId);

      return interaction.reply({
        embeds: [successEmbed('Option Added', `Added <@&${role.id}> (**${label}**) to Panel **#${panelId}**.`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'remove-option') {
      const panelId = interaction.options.getInteger('panel_id', true);
      const panel = db.getSelfRolePanel(panelId);
      if (!panel || panel.guild_id !== guildId) {
        return interaction.reply({ embeds: [errorEmbed('Panel Not Found', `Panel **#${panelId}** was not found.`)], flags: MessageFlags.Ephemeral });
      }
      const role = interaction.options.getRole('role', true);
      const removed = db.removeSelfRoleOption(panelId, role.id);
      if (removed) await syncPanelMessage(interaction.guild, panelId);

      return interaction.reply({
        embeds: [
          removed
            ? successEmbed('Option Removed', `Removed <@&${role.id}> from Panel **#${panelId}**.`)
            : errorEmbed('Not Found', 'That role was not on this panel.'),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'list-panels') {
      const panels = db.listSelfRolePanels(guildId);
      if (panels.length === 0) {
        return interaction.reply({ embeds: [infoEmbed('Self-Role Panels', 'No panels configured.')], flags: MessageFlags.Ephemeral });
      }
      const lines = panels.map((p) => {
        const count = db.listSelfRoleOptions(p.panel_id).length;
        return `• **#${p.panel_id}** — ${p.title} (${p.mode}, ${count} roles) in <#${p.channel_id}>`;
      });
      return interaction.reply({ embeds: [infoEmbed('Self-Role Panels', lines.join('\n'))], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'delete-panel') {
      const panelId = interaction.options.getInteger('panel_id', true);
      const panel = db.getSelfRolePanel(panelId);
      if (!panel || panel.guild_id !== guildId) {
        return interaction.reply({ embeds: [errorEmbed('Panel Not Found', `Panel **#${panelId}** was not found.`)], flags: MessageFlags.Ephemeral });
      }
      const ch = interaction.guild.channels.cache.get(panel.channel_id);
      if (ch && panel.message_id) {
        await ch.messages.delete(panel.message_id).catch(() => {});
      }
      db.deleteSelfRolePanel(guildId, panelId);
      return interaction.reply({ embeds: [successEmbed('Panel Deleted', `Deleted Self-Role Panel **#${panelId}**.`)], flags: MessageFlags.Ephemeral });
    }
  },
};
