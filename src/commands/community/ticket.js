const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  MessageFlags,
  ChannelType,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed, COLORS, makeEmbed } = require('../../utils/embeds');
const { createTicketTranscriptFiles } = require('../../utils/transcript');
const { sendAuditLog } = require('../../utils/modLogger');

function buildTicketPanelPayload(guildId) {
  const db = getDb();
  const categories = db.seedDefaultTicketCategories(guildId);

  const embed = makeEmbed(
    COLORS.PRIMARY,
    '🎫 Support & Help Desk',
    'Need assistance from our staff team? Select a category from the dropdown below to open a private support ticket.'
  ).setFooter({ text: 'Please only open one ticket per issue.' });

  const select = new StringSelectMenuBuilder()
    .setCustomId('ticket:select')
    .setPlaceholder('Choose a ticket category...')
    .addOptions(
      categories.slice(0, 25).map((cat) => {
        const opt = {
          label: cat.label.slice(0, 100),
          value: cat.id.slice(0, 100),
        };
        if (cat.description) opt.description = cat.description.slice(0, 100);
        if (cat.emoji) opt.emoji = cat.emoji;
        return opt;
      })
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(select)],
  };
}

function buildTicketControlRow(claimedBy = null) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:claim')
      .setLabel(claimedBy ? 'Claimed' : 'Claim Ticket')
      .setEmoji('🙋')
      .setStyle(claimedBy ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(Boolean(claimedBy)),
    new ButtonBuilder()
      .setCustomId('ticket:transcript')
      .setLabel('Save Transcript')
      .setEmoji('📄')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('ticket:close')
      .setLabel('Close Ticket')
      .setEmoji('🔒')
      .setStyle(ButtonStyle.Danger)
  );
}

async function handleTicketInteraction(interaction) {
  const db = getDb();
  const guild = interaction.guild;

  // 1. Category dropdown -> show modal
  if (interaction.isStringSelectMenu() && interaction.customId === 'ticket:select') {
    const catId = interaction.values[0];
    const categories = db.listTicketCategories(guild.id);
    const cat = categories.find((c) => c.id === catId);
    if (!cat) {
      return interaction.reply({ embeds: [errorEmbed('Invalid Category', 'That ticket category no longer exists.')], flags: MessageFlags.Ephemeral });
    }

    const modal = new ModalBuilder()
      .setCustomId(`ticket:modal:${cat.id}`)
      .setTitle(`New Ticket — ${cat.label.slice(0, 28)}`);

    const subjectInput = new TextInputBuilder()
      .setCustomId('subject')
      .setLabel('Short Subject')
      .setStyle(TextInputStyle.Short)
      .setPlaceholder('Briefly summarize your request')
      .setMaxLength(100)
      .setRequired(true);

    const detailsInput = new TextInputBuilder()
      .setCustomId('details')
      .setLabel('Details')
      .setStyle(TextInputStyle.Paragraph)
      .setPlaceholder('Provide all relevant details, user IDs, or links...')
      .setMaxLength(1500)
      .setRequired(true);

    modal.addComponents(
      new ActionRowBuilder().addComponents(subjectInput),
      new ActionRowBuilder().addComponents(detailsInput)
    );

    return interaction.showModal(modal);
  }

  // 2. Modal submit -> create private ticket channel
  if (interaction.isModalSubmit() && interaction.customId.startsWith('ticket:modal:')) {
    const catId = interaction.customId.slice('ticket:modal:'.length);
    const categories = db.listTicketCategories(guild.id);
    const cat = categories.find((c) => c.id === catId) || { id: catId, label: catId };

    const subject = interaction.fields.getTextInputValue('subject').trim();
    const details = interaction.fields.getTextInputValue('details').trim();

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const cfg = db.getTicketConfig(guild.id);
    const guildSettings = db.getGuildSettings(guild.id);
    const staffRoleId = cfg.staff_role_id || guildSettings.staff_role_id;

    const ticketNumber = db.allocateTicketNumber(guild.id);
    const cleanUser = interaction.user.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12) || 'user';
    const channelName = `ticket-${cleanUser}-${String(ticketNumber).padStart(4, '0')}`;

    const overwrites = [
      { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
      {
        id: interaction.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.EmbedLinks,
        ],
      },
      {
        id: interaction.client.user.id,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ManageChannels,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
        ],
      },
    ];

    if (staffRoleId) {
      overwrites.push({
        id: staffRoleId,
        allow: [
          PermissionFlagsBits.ViewChannel,
          PermissionFlagsBits.SendMessages,
          PermissionFlagsBits.ReadMessageHistory,
          PermissionFlagsBits.AttachFiles,
          PermissionFlagsBits.ManageMessages,
        ],
      });
    }

    const channel = await guild.channels.create({
      name: channelName,
      type: ChannelType.GuildText,
      parent: cfg.category_id || undefined,
      topic: `Ticket #${ticketNumber} | Opener: ${interaction.user.tag} (${interaction.user.id}) | Category: ${cat.label}`,
      permissionOverwrites: overwrites,
    });

    db.createTicket({
      channelId: channel.id,
      guildId: guild.id,
      ticketNumber,
      openerId: interaction.user.id,
      categoryLabel: cat.label,
    });

    const welcomeEmbed = makeEmbed(
      COLORS.PRIMARY,
      `🎫 Ticket #${String(ticketNumber).padStart(4, '0')} — ${cat.label}`,
      `Hello <@${interaction.user.id}>! A staff member will assist you shortly.`
    ).addFields(
      { name: 'Subject', value: subject, inline: false },
      { name: 'Details', value: details, inline: false },
      { name: 'Status', value: '🟢 Open (Unclaimed)', inline: true }
    );

    const mentionText = staffRoleId ? `<@${interaction.user.id}> <@&${staffRoleId}>` : `<@${interaction.user.id}>`;
    await channel.send({
      content: mentionText,
      embeds: [welcomeEmbed],
      components: [buildTicketControlRow(null)],
    });

    await sendAuditLog(
      guild,
      'server',
      infoEmbed('Ticket Opened', `**Ticket:** <#${channel.id}> (#${ticketNumber})\n**Opener:** <@${interaction.user.id}>\n**Category:** ${cat.label}`)
    );

    return interaction.editReply({
      embeds: [successEmbed('Ticket Created', `Your ticket has been opened at <#${channel.id}>.`)],
    });
  }

  // 3. Ticket Buttons (claim / transcript / close)
  if (interaction.isButton() && interaction.customId.startsWith('ticket:')) {
    const ticket = db.getTicket(interaction.channel.id);
    if (!ticket) {
      return interaction.reply({ embeds: [errorEmbed('Not a Ticket', 'This channel is not tracked as an active ticket.')], flags: MessageFlags.Ephemeral });
    }

    if (interaction.customId === 'ticket:claim') {
      if (!hasStaffAccess(interaction.member)) {
        return interaction.reply({ embeds: [errorEmbed('Staff Only', 'Only staff members can claim tickets.')], flags: MessageFlags.Ephemeral });
      }
      if (ticket.claimed_by) {
        return interaction.reply({ embeds: [errorEmbed('Already Claimed', `Already claimed by <@${ticket.claimed_by}>.`)], flags: MessageFlags.Ephemeral });
      }

      db.claimTicket(interaction.channel.id, interaction.user.id);
      await interaction.message.edit({ components: [buildTicketControlRow(interaction.user.id)] }).catch(() => {});
      return interaction.reply({
        embeds: [successEmbed('Ticket Claimed', `<@${interaction.user.id}> has claimed this ticket.`)],
      });
    }

    if (interaction.customId === 'ticket:transcript') {
      if (!hasStaffAccess(interaction.member) && interaction.user.id !== ticket.opener_id) {
        return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You cannot export this transcript.')], flags: MessageFlags.Ephemeral });
      }
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const res = await createTicketTranscriptFiles(interaction.channel, ticket, interaction.user);
      return interaction.editReply({
        content: `📄 Saved transcript (**${res.messageCount}** messages):`,
        files: res.attachments,
      });
    }

    if (interaction.customId === 'ticket:close') {
      if (!hasStaffAccess(interaction.member) && interaction.user.id !== ticket.opener_id) {
        return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'Only staff or the ticket opener can close this ticket.')], flags: MessageFlags.Ephemeral });
      }
      await closeTicketChannel(interaction, ticket);
    }
  }
}

async function closeTicketChannel(interaction, ticket) {
  const db = getDb();
  const cfg = db.getTicketConfig(interaction.guild.id);

  await interaction.reply({
    embeds: [infoEmbed('Closing Ticket', 'Generating HTML & text transcripts and closing this channel in 5 seconds...')],
  });

  const transcript = await createTicketTranscriptFiles(interaction.channel, ticket, interaction.user);
  db.closeTicket(interaction.channel.id);

  const summaryEmbed = infoEmbed(
    `Ticket #${String(ticket.ticket_number).padStart(4, '0')} Closed`,
    [
      `**Category:** ${ticket.category_label}`,
      `**Opened By:** <@${ticket.opener_id}>`,
      `**Claimed By:** ${ticket.claimed_by ? `<@${ticket.claimed_by}>` : 'Unclaimed'}`,
      `**Closed By:** <@${interaction.user.id}>`,
      `**Messages:** ${transcript.messageCount}`,
    ].join('\n')
  );

  if (cfg.transcript_channel_id) {
    const tChan =
      interaction.guild.channels.cache.get(cfg.transcript_channel_id) ||
      (await interaction.guild.channels.fetch(cfg.transcript_channel_id).catch(() => null));
    if (tChan && tChan.isTextBased()) {
      await tChan.send({ embeds: [summaryEmbed], files: transcript.attachments }).catch(() => {});
    }
  }

  // Best-effort DM transcript to opener
  const opener = await interaction.client.users.fetch(ticket.opener_id).catch(() => null);
  if (opener) {
    await opener
      .send({
        content: `Your ticket **#${String(ticket.ticket_number).padStart(4, '0')}** in **${interaction.guild.name}** has been closed. Here is your transcript:`,
        files: transcript.attachments,
      })
      .catch(() => {});
  }

  await sendAuditLog(interaction.guild, 'server', summaryEmbed);

  setTimeout(() => {
    interaction.channel.delete(`Ticket #${ticket.ticket_number} closed by ${interaction.user.tag}`).catch(() => {});
  }, 5000);
}

module.exports = {
  data: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Configure and manage the support ticket system and transcripts')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addSubcommand((sub) =>
      sub
        .setName('setup')
        .setDescription('Post the ticket panel and configure ticket channels and staff role')
        .addChannelOption((opt) =>
          opt.setName('panel_channel').setDescription('Channel to post the ticket panel').addChannelTypes(ChannelType.GuildText).setRequired(true)
        )
        .addChannelOption((opt) =>
          opt.setName('category').setDescription('Channel category where tickets are created').addChannelTypes(ChannelType.GuildCategory).setRequired(false)
        )
        .addRoleOption((opt) => opt.setName('staff_role').setDescription('Staff role allowed inside tickets').setRequired(false))
        .addChannelOption((opt) =>
          opt.setName('transcript_channel').setDescription('Channel to send saved HTML transcripts').addChannelTypes(ChannelType.GuildText).setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('category-add')
        .setDescription('Add or update a ticket dropdown category')
        .addStringOption((opt) => opt.setName('id').setDescription('Short ID (e.g. billing)').setMaxLength(25).setRequired(true))
        .addStringOption((opt) => opt.setName('label').setDescription('Display label').setMaxLength(50).setRequired(true))
        .addStringOption((opt) => opt.setName('emoji').setDescription('Optional emoji (e.g. 🎫)').setRequired(false))
        .addStringOption((opt) => opt.setName('description').setDescription('Short category description').setMaxLength(100).setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('category-remove')
        .setDescription('Remove a ticket category by ID')
        .addStringOption((opt) => opt.setName('id').setDescription('Category ID to remove').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('category-list').setDescription('List all ticket categories'))
    .addSubcommand((sub) =>
      sub
        .setName('add-user')
        .setDescription('Add a user to the current ticket channel')
        .addUserOption((opt) => opt.setName('user').setDescription('User to add').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove-user')
        .setDescription('Remove a user from the current ticket channel')
        .addUserOption((opt) => opt.setName('user').setDescription('User to remove').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('transcript').setDescription('Generate an HTML & text transcript for this ticket'))
    .addSubcommand((sub) => sub.setName('close').setDescription('Close this ticket channel and save transcript')),

  handleTicketInteraction,
  buildTicketPanelPayload,

  async execute(interaction) {
    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'setup') {
      if (!hasStaffAccess(interaction.member) && !interaction.member.permissions.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You need staff or Manage Server permissions.')], flags: MessageFlags.Ephemeral });
      }
      const panelChannel = interaction.options.getChannel('panel_channel', true);
      const category = interaction.options.getChannel('category');
      const staffRole = interaction.options.getRole('staff_role');
      const transcriptChannel = interaction.options.getChannel('transcript_channel');

      const payload = buildTicketPanelPayload(guildId);
      const panelMsg = await panelChannel.send(payload);

      db.updateTicketConfig(guildId, {
        panel_channel_id: panelChannel.id,
        panel_message_id: panelMsg.id,
        category_id: category ? category.id : null,
        staff_role_id: staffRole ? staffRole.id : null,
        transcript_channel_id: transcriptChannel ? transcriptChannel.id : null,
      });

      return interaction.reply({
        embeds: [
          successEmbed(
            'Ticket System Configured',
            `Posted ticket panel in <#${panelChannel.id}>.\n` +
              `• **Category:** ${category ? category.name : 'Server Root'}\n` +
              `• **Staff Role:** ${staffRole ? `<@&${staffRole.id}>` : 'Global Staff Role'}\n` +
              `• **Transcripts:** ${transcriptChannel ? `<#${transcriptChannel.id}>` : 'DM Opener Only'}`
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'category-add') {
      if (!hasStaffAccess(interaction.member)) {
        return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'Staff only.')], flags: MessageFlags.Ephemeral });
      }
      const id = interaction.options.getString('id', true).trim().toLowerCase().replace(/[^a-z0-9_-]/g, '');
      const label = interaction.options.getString('label', true).trim();
      const emoji = interaction.options.getString('emoji')?.trim() || null;
      const description = interaction.options.getString('description')?.trim() || null;

      if (!id) {
        return interaction.reply({ embeds: [errorEmbed('Invalid ID', 'Category ID must contain letters or numbers.')], flags: MessageFlags.Ephemeral });
      }
      db.upsertTicketCategory(guildId, { id, label, emoji, description });
      return interaction.reply({
        embeds: [successEmbed('Category Saved', `Ticket category \`${id}\` (**${label}**) saved. Run \`/ticket setup\` to refresh the panel.`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'category-remove') {
      if (!hasStaffAccess(interaction.member)) {
        return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'Staff only.')], flags: MessageFlags.Ephemeral });
      }
      const id = interaction.options.getString('id', true).trim().toLowerCase();
      const removed = db.removeTicketCategory(guildId, id);
      return interaction.reply({
        embeds: [
          removed
            ? successEmbed('Category Removed', `Removed ticket category \`${id}\`.`)
            : errorEmbed('Not Found', `Category \`${id}\` does not exist.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'category-list') {
      const cats = db.seedDefaultTicketCategories(guildId);
      const lines = cats.map((c) => `• ${c.emoji || '🎫'} **${c.label}** (\`${c.id}\`) — ${c.description || 'No description'}`);
      return interaction.reply({ embeds: [infoEmbed('Ticket Categories', lines.join('\n'))], flags: MessageFlags.Ephemeral });
    }

    // Ticket-channel specific subcommands
    const ticket = db.getTicket(interaction.channel.id);
    if (!ticket) {
      return interaction.reply({ embeds: [errorEmbed('Not a Ticket Channel', 'Run this command inside an open ticket channel.')], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'add-user') {
      if (!hasStaffAccess(interaction.member)) {
        return interaction.reply({ embeds: [errorEmbed('Staff Only', 'Only staff can add users to tickets.')], flags: MessageFlags.Ephemeral });
      }
      const user = interaction.options.getUser('user', true);
      await interaction.channel.permissionOverwrites.edit(user.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        AttachFiles: true,
      });
      return interaction.reply({ embeds: [successEmbed('User Added', `Added <@${user.id}> to this ticket.`)] });
    }

    if (sub === 'remove-user') {
      if (!hasStaffAccess(interaction.member)) {
        return interaction.reply({ embeds: [errorEmbed('Staff Only', 'Only staff can remove users from tickets.')], flags: MessageFlags.Ephemeral });
      }
      const user = interaction.options.getUser('user', true);
      await interaction.channel.permissionOverwrites.delete(user.id);
      return interaction.reply({ embeds: [successEmbed('User Removed', `Removed <@${user.id}> from this ticket.`)] });
    }

    if (sub === 'transcript') {
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const res = await createTicketTranscriptFiles(interaction.channel, ticket, interaction.user);
      return interaction.editReply({
        content: `📄 Generated transcript (**${res.messageCount}** messages):`,
        files: res.attachments,
      });
    }

    if (sub === 'close') {
      if (!hasStaffAccess(interaction.member) && interaction.user.id !== ticket.opener_id) {
        return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'Only staff or the opener can close this ticket.')], flags: MessageFlags.Ephemeral });
      }
      await closeTicketChannel(interaction, ticket);
    }
  },
};
