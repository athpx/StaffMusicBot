const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags, ChannelType } = require('discord.js');
const { getDb } = require('../../database/db');
const { hasStaffAccess } = require('../../utils/permissions');
const { successEmbed, errorEmbed, infoEmbed } = require('../../utils/embeds');
const { parseDuration, formatDuration } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('automod')
    .setDescription('Configure anti-spam, anti-invite, anti-scam, bad words, and whitelists')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) => sub.setName('status').setDescription('Show current Auto-Mod settings'))
    .addSubcommand((sub) =>
      sub
        .setName('toggle')
        .setDescription('Enable or disable an Auto-Mod protection module')
        .addStringOption((opt) =>
          opt
            .setName('module')
            .setDescription('Auto-Mod module')
            .setRequired(true)
            .addChoices(
              { name: 'Anti-Spam', value: 'antispam' },
              { name: 'Anti-Invite Links', value: 'antiinvite' },
              { name: 'Anti-Scam / Phishing', value: 'antiscam' },
              { name: 'Bad-Word Filter', value: 'badwords' }
            )
        )
        .addBooleanOption((opt) => opt.setName('enabled').setDescription('Turn module on or off').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('antispam')
        .setDescription('Configure anti-spam rate limit and punishment')
        .addIntegerOption((opt) => opt.setName('max_messages').setDescription('Max messages allowed in window').setMinValue(2).setMaxValue(30).setRequired(true))
        .addIntegerOption((opt) => opt.setName('window_seconds').setDescription('Time window in seconds').setMinValue(2).setMaxValue(60).setRequired(true))
        .addStringOption((opt) =>
          opt
            .setName('action')
            .setDescription('Action when triggered')
            .setRequired(false)
            .addChoices(
              { name: 'Delete + Timeout', value: 'timeout' },
              { name: 'Delete + Warn', value: 'delete_warn' },
              { name: 'Delete Only', value: 'delete' }
            )
        )
        .addStringOption((opt) => opt.setName('timeout_duration').setDescription('Timeout length if action is timeout (e.g. 5m, 1h)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('badword-add')
        .setDescription('Add a word or phrase to the bad-word filter')
        .addStringOption((opt) => opt.setName('word').setDescription('Word or phrase to block').setRequired(true))
    )
    .addSubcommand((sub) =>
      sub
        .setName('badword-remove')
        .setDescription('Remove a word or phrase from the bad-word filter')
        .addStringOption((opt) => opt.setName('word').setDescription('Word or phrase to remove').setRequired(true))
    )
    .addSubcommand((sub) => sub.setName('badword-list').setDescription('List blocked bad words for this server'))
    .addSubcommand((sub) =>
      sub
        .setName('whitelist-add')
        .setDescription('Exempt a channel, role, or domain from Auto-Mod')
        .addStringOption((opt) =>
          opt
            .setName('type')
            .setDescription('Whitelist type')
            .setRequired(true)
            .addChoices(
              { name: 'Channel', value: 'channel' },
              { name: 'Role', value: 'role' },
              { name: 'Domain', value: 'domain' }
            )
        )
        .addChannelOption((opt) =>
          opt.setName('channel').setDescription('Channel to whitelist').addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement).setRequired(false)
        )
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to whitelist').setRequired(false))
        .addStringOption((opt) => opt.setName('domain').setDescription('Domain to whitelist (e.g. youtube.com)').setRequired(false))
    )
    .addSubcommand((sub) =>
      sub
        .setName('whitelist-remove')
        .setDescription('Remove a channel, role, or domain from Auto-Mod whitelist')
        .addStringOption((opt) =>
          opt
            .setName('type')
            .setDescription('Whitelist type')
            .setRequired(true)
            .addChoices(
              { name: 'Channel', value: 'channel' },
              { name: 'Role', value: 'role' },
              { name: 'Domain', value: 'domain' }
            )
        )
        .addChannelOption((opt) => opt.setName('channel').setDescription('Channel to remove').setRequired(false))
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to remove').setRequired(false))
        .addStringOption((opt) => opt.setName('domain').setDescription('Domain to remove').setRequired(false))
    )
    .addSubcommand((sub) => sub.setName('whitelist-list').setDescription('View all Auto-Mod whitelists')),

  async execute(interaction) {
    if (!hasStaffAccess(interaction.member)) {
      return interaction.reply({ embeds: [errorEmbed('Permission Denied', 'You need staff permissions to manage Auto-Mod.')], flags: MessageFlags.Ephemeral });
    }

    const db = getDb();
    const guildId = interaction.guild.id;
    const sub = interaction.options.getSubcommand();

    if (sub === 'status') {
      const s = db.getAutomodSettings(guildId);
      const badwords = db.listBadwords(guildId);
      const whitelist = db.listWhitelist(guildId);

      const embed = infoEmbed('Auto-Moderation Status', null).addFields(
        {
          name: 'Modules',
          value: [
            `• **Anti-Spam:** ${s.antispam_enabled ? '✅ Enabled' : '❌ Disabled'} (${s.antispam_max} msgs / ${s.antispam_window_sec}s → \`${s.antispam_action}\` ${formatDuration(s.antispam_timeout_ms)})`,
            `• **Anti-Invite:** ${s.antiinvite_enabled ? '✅ Enabled' : '❌ Disabled'}`,
            `• **Anti-Scam:** ${s.antiscam_enabled ? '✅ Enabled' : '❌ Disabled'}`,
            `• **Bad Words:** ${s.badwords_enabled ? '✅ Enabled' : '❌ Disabled'} (${badwords.length} blocked terms)`,
          ].join('\n'),
        },
        {
          name: 'Whitelists',
          value: `${whitelist.length} exempt entries configured (use \`/automod whitelist-list\` to inspect).`,
        }
      );
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (sub === 'toggle') {
      const mod = interaction.options.getString('module', true);
      const enabled = interaction.options.getBoolean('enabled', true);
      const colMap = {
        antispam: 'antispam_enabled',
        antiinvite: 'antiinvite_enabled',
        antiscam: 'antiscam_enabled',
        badwords: 'badwords_enabled',
      };
      db.updateAutomodSettings(guildId, { [colMap[mod]]: enabled ? 1 : 0 });
      return interaction.reply({
        embeds: [successEmbed('Auto-Mod Updated', `**${mod}** is now **${enabled ? 'Enabled' : 'Disabled'}**.`)],
      });
    }

    if (sub === 'antispam') {
      const max = interaction.options.getInteger('max_messages', true);
      const windowSec = interaction.options.getInteger('window_seconds', true);
      const action = interaction.options.getString('action') || 'timeout';
      const durationStr = interaction.options.getString('timeout_duration');
      let timeoutMs = 300_000;
      if (durationStr) {
        const parsed = parseDuration(durationStr);
        if (!parsed) {
          return interaction.reply({ embeds: [errorEmbed('Invalid Duration', 'Use a format like `5m`, `10m`, or `1h`.')], flags: MessageFlags.Ephemeral });
        }
        timeoutMs = Math.min(parsed, 28 * 86_400_000);
      }
      db.updateAutomodSettings(guildId, {
        antispam_enabled: 1,
        antispam_max: max,
        antispam_window_sec: windowSec,
        antispam_action: action,
        antispam_timeout_ms: timeoutMs,
      });
      return interaction.reply({
        embeds: [
          successEmbed(
            'Anti-Spam Configured',
            `Trigger: **${max} messages in ${windowSec}s**\nAction: **${action}**${action === 'timeout' ? ` (${formatDuration(timeoutMs)})` : ''}`
          ),
        ],
      });
    }

    if (sub === 'badword-add') {
      const word = interaction.options.getString('word', true).trim().toLowerCase();
      if (!word) {
        return interaction.reply({ embeds: [errorEmbed('Invalid Word', 'Provide a non-empty word or phrase.')], flags: MessageFlags.Ephemeral });
      }
      const added = db.addBadword(guildId, word);
      return interaction.reply({
        embeds: [
          added
            ? successEmbed('Bad Word Added', `Added \`${word}\` to the blocked list.`)
            : infoEmbed('Already Exists', `\`${word}\` is already in the blocked list.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'badword-remove') {
      const word = interaction.options.getString('word', true).trim().toLowerCase();
      const removed = db.removeBadword(guildId, word);
      return interaction.reply({
        embeds: [
          removed
            ? successEmbed('Bad Word Removed', `Removed \`${word}\` from the blocked list.`)
            : errorEmbed('Not Found', `\`${word}\` was not in the blocked list.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'badword-list') {
      const words = db.listBadwords(guildId);
      return interaction.reply({
        embeds: [
          infoEmbed(
            `Blocked Words (${words.length})`,
            words.length ? words.map((w) => `\`${w}\``).join(', ') : 'No bad words configured.'
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'whitelist-add' || sub === 'whitelist-remove') {
      const type = interaction.options.getString('type', true);
      let target = null;
      let label = '';

      if (type === 'channel') {
        const ch = interaction.options.getChannel('channel');
        if (!ch) return interaction.reply({ embeds: [errorEmbed('Missing Option', 'Please specify `channel`.')], flags: MessageFlags.Ephemeral });
        target = ch.id;
        label = `<#${ch.id}>`;
      } else if (type === 'role') {
        const role = interaction.options.getRole('role');
        if (!role) return interaction.reply({ embeds: [errorEmbed('Missing Option', 'Please specify `role`.')], flags: MessageFlags.Ephemeral });
        target = role.id;
        label = `<@&${role.id}>`;
      } else {
        const domain = interaction.options.getString('domain');
        if (!domain) return interaction.reply({ embeds: [errorEmbed('Missing Option', 'Please specify `domain`.')], flags: MessageFlags.Ephemeral });
        target = domain.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
        label = `\`${target}\``;
      }

      if (sub === 'whitelist-add') {
        db.addWhitelist(guildId, type, target);
        return interaction.reply({ embeds: [successEmbed('Whitelist Updated', `Added ${type} ${label} to Auto-Mod whitelist.`)], flags: MessageFlags.Ephemeral });
      }
      const removed = db.removeWhitelist(guildId, type, target);
      return interaction.reply({
        embeds: [
          removed
            ? successEmbed('Whitelist Updated', `Removed ${type} ${label} from Auto-Mod whitelist.`)
            : errorEmbed('Not Found', `${label} was not in the whitelist.`),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (sub === 'whitelist-list') {
      const items = db.listWhitelist(guildId);
      const channels = items.filter((i) => i.type === 'channel').map((i) => `<#${i.target}>`);
      const roles = items.filter((i) => i.type === 'role').map((i) => `<@&${i.target}>`);
      const domains = items.filter((i) => i.type === 'domain').map((i) => `\`${i.target}\``);

      return interaction.reply({
        embeds: [
          infoEmbed('Auto-Mod Whitelist', null).addFields(
            { name: 'Channels', value: channels.length ? channels.join(', ') : 'None' },
            { name: 'Roles', value: roles.length ? roles.join(', ') : 'None' },
            { name: 'Domains', value: domains.length ? domains.join(', ') : 'None' }
          ),
        ],
        flags: MessageFlags.Ephemeral,
      });
    }
  },
};
