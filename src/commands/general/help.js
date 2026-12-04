const {
  SlashCommandBuilder,
  ActionRowBuilder,
  StringSelectMenuBuilder,
  MessageFlags,
} = require('discord.js');
const { COLORS, makeEmbed } = require('../../utils/embeds');

const HELP_CATEGORIES = {
  overview: {
    label: 'Overview',
    emoji: '📖',
    description: 'Bot summary and quick setup checklist',
    title: 'Staff & Music Bot — Command Guide',
    body: [
      'Welcome to your all-in-one **Staff Moderation + Music Bot**!',
      'Select a category from the dropdown below to explore all commands.',
      '',
      '**Quick Setup:**',
      '1. `/config staffrole` & `/config djrole` — set staff and optional DJ roles',
      '2. `/logs set-all` — route all 6 audit log categories to a staff log channel',
      '3. `/automod toggle` — enable Anti-Spam, Anti-Invite, Anti-Scam, and Bad Words',
      '4. `/ticket setup` — post an interactive ticket panel with HTML transcripts',
      '5. `/welcome set-welcome` & `/welcome autorole` — welcome cards + auto-role',
      '6. `/play` — stream YouTube, Spotify, SoundCloud, or direct URLs with live buttons & filters',
    ].join('\n'),
  },
  moderation: {
    label: 'Staff Moderation',
    emoji: '🛡️',
    description: 'Warn thresholds, ban/kick/timeout, purge, lock, slowmode, cases',
    title: '🛡️ Staff Moderation Commands',
    body: [
      '• `/warn add|list|remove|clear` — manage member warnings',
      '• `/warn threshold-set|threshold-remove|threshold-list` — auto-timeout/kick/tempban/ban at X warnings',
      '• `/kick` — kick a member',
      '• `/ban` / `/unban` — permanent ban or unban by user ID',
      '• `/tempban` — timed ban with automatic unban when expired',
      '• `/softban` — ban + immediate unban to purge recent messages',
      '• `/timeout` / `/untimeout` — Discord native mute',
      '• `/purge` — bulk delete messages (by amount, user, bots, or keyword)',
      '• `/lock` / `/unlock` — lock or unlock text channels',
      '• `/slowmode` — set or disable channel slowmode',
      '• `/nick` — change or reset member nicknames',
      '• `/case view|user|edit-reason` — view mod case logs & history',
    ].join('\n'),
  },
  automod: {
    label: 'Auto-Moderation',
    emoji: '🤖',
    description: 'Anti-spam, anti-invite, anti-scam, bad words & whitelists',
    title: '🤖 Auto-Moderation Commands',
    body: [
      '• `/automod status` — view enabled modules and counts',
      '• `/automod toggle` — enable/disable Anti-Spam, Anti-Invite, Anti-Scam, Bad Words',
      '• `/automod antispam` — configure max messages per window & punishment',
      '• `/automod badword-add|badword-remove|badword-list` — manage blocked words',
      '• `/automod whitelist-add|whitelist-remove|whitelist-list` — exempt channels, roles, or domains',
    ].join('\n'),
  },
  community: {
    label: 'Tickets & Community',
    emoji: '🎫',
    description: 'Support tickets, HTML transcripts, welcome cards & self-roles',
    title: '🎫 Tickets, Welcome & Self-Roles',
    body: [
      '• `/ticket setup` — deploy the ticket panel with category dropdown',
      '• `/ticket category-add|category-remove|category-list` — customize ticket categories',
      '• `/ticket add-user|remove-user|transcript|close` — manage open tickets & export HTML/TXT transcripts',
      '• `/welcome set-welcome|set-goodbye|autorole|disable|test|status` — Welcome/Goodbye cards & Auto-Role',
      '• `/selfrole create-panel|add-option|remove-option|list-panels|delete-panel` — button or dropdown self-role panels',
    ].join('\n'),
  },
  logs: {
    label: 'Audit Logs & Config',
    emoji: '📋',
    description: 'Full server audit logs, role settings & diagnostics',
    title: '📋 Audit Logs & Configuration',
    body: [
      '• `/logs set-all` — send all audit categories (`messages`, `voice`, `members`, `roles`, `moderation`, `server`) to one channel',
      '• `/logs set` — assign a dedicated channel per category',
      '• `/logs disable` / `/logs status` — disable or inspect audit log channels',
      '• `/config view|staffrole|djrole` — configure Staff & DJ roles',
      '• `/ping` — check latency, uptime, active queues, and audio engine status',
    ].join('\n'),
  },
  music: {
    label: 'Music & Audio Filters',
    emoji: '🎵',
    description: 'Play YouTube/Spotify/SoundCloud, queue controls & 7 real-time filters',
    title: '🎵 Music & Real-Time Audio Filters',
    body: [
      '• `/play <query|url>` — play YouTube, Spotify tracks/albums/playlists, SoundCloud, or direct URLs',
      '• `/nowplaying` — display the live interactive player card with buttons & filter menu',
      '• `/pause` / `/resume` / `/skip` / `/stop` / `/leave` — playback control',
      '• `/queue` / `/remove` / `/shuffle` / `/loop` — queue management',
      '• `/volume <1-150>` / `/seek <time>` — volume & timestamp seeking',
      '• `/filter <preset>` — real-time FFmpeg filters: `off`, `bassboost`, `nightcore`, `vaporwave`, `8d`, `karaoke`, `normalizer`',
    ].join('\n'),
  },
};

function buildHelpPayload(categoryKey = 'overview') {
  const cat = HELP_CATEGORIES[categoryKey] || HELP_CATEGORIES.overview;
  const embed = makeEmbed(COLORS.PRIMARY, cat.title, cat.body).setFooter({
    text: 'All-in-One Discord Staff & Music Bot',
  });

  const menu = new StringSelectMenuBuilder()
    .setCustomId('help:category')
    .setPlaceholder('Browse command categories...')
    .addOptions(
      Object.entries(HELP_CATEGORIES).map(([key, item]) => ({
        label: item.label,
        value: key,
        emoji: item.emoji,
        description: item.description,
        default: key === categoryKey,
      }))
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder().addComponents(menu)],
  };
}

async function handleHelpInteraction(interaction) {
  const key = interaction.values[0];
  await interaction.update(buildHelpPayload(key));
}

module.exports = {
  data: new SlashCommandBuilder().setName('help').setDescription('Browse all Staff Moderation, Community, and Music commands'),
  handleHelpInteraction,
  async execute(interaction) {
    return interaction.reply({ ...buildHelpPayload('overview'), flags: MessageFlags.Ephemeral });
  },
};
