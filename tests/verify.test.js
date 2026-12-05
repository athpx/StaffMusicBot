const { describe, it, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync, spawnSync } = require('node:child_process');
const { generateDependencyReport } = require('@discordjs/voice');

const tempDbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'staffmusicbot-test-'));
const tempDbPath = path.join(tempDbDir, 'test.sqlite');
process.env.BOT_DB_PATH = tempDbPath;

const { BotDatabase, getDb, LOG_CATEGORIES } = require('../src/database/db');
const { loadAllCommands } = require('../src/deploy-commands');
const { parseDuration, formatDuration, formatTrackTime, parseSeekTime } = require('../src/utils/duration');
const { AutoModEngine } = require('../src/automod/engine');
const { renderHtmlTranscript, renderTextTranscript } = require('../src/utils/transcript');
const { AUDIO_FILTERS } = require('../src/music/filters');
const { resolveYtDlpBinary } = require('../src/music/ytdlp');
const { parseSpotifyUrl } = require('../src/music/spotify');
const { VoiceAuditTracker } = require('../src/utils/voiceAudit');

after(() => {
  try {
    getDb().close();
  } catch {
    // Ignore
  }
  fs.rmSync(tempDbDir, { recursive: true, force: true });
});

describe('1. Runtime & Voice Dependencies', () => {
  it('detects yt-dlp binary and prints version', () => {
    const bin = resolveYtDlpBinary();
    assert.ok(fs.existsSync(bin), 'yt-dlp binary should exist');
    const ver = execFileSync(bin, ['--version'], { encoding: 'utf8', windowsHide: true }).trim();
    assert.match(ver, /^\d{4}\.\d{2}\.\d{2}/);
  });

  it('detects ffmpeg binary', () => {
    const res = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8', windowsHide: true });
    assert.equal(res.status, 0);
    assert.match(res.stdout, /ffmpeg version/i);
  });

  it('has opusscript, encryption, and ffmpeg available in @discordjs/voice', () => {
    const report = generateDependencyReport();
    assert.match(report, /- opusscript: [0-9]/);
    assert.match(report, /- native crypto support for aes-256-gcm: yes/);
    assert.match(report, /- @noble\/ciphers: [0-9]/);
    assert.match(report, /- @snazzah\/davey: [0-9]/);
    assert.match(report, /- version: .+/);
    assert.match(report, /- libopus: yes/);
  });
});

describe('2. Slash Command Schema Validation', () => {
  it('loads all 36 slash commands with valid Discord API constraints', () => {
    const commands = loadAllCommands();
    assert.equal(commands.length, 36, `Expected 36 commands, got ${commands.length}`);

    const seenNames = new Set();
    for (const cmd of commands) {
      const json = cmd.data.toJSON();
      assert.match(json.name, /^[a-z0-9_-]{1,32}$/, `Invalid command name: ${json.name}`);
      assert.ok(!seenNames.has(json.name), `Duplicate command name: ${json.name}`);
      seenNames.add(json.name);

      assert.ok(json.description && json.description.length >= 1 && json.description.length <= 100, `Invalid description on ${json.name}`);

      const validateOptions = (opts = [], ctx = json.name) => {
        let seenOptional = false;
        for (const opt of opts) {
          assert.ok(opt.description && opt.description.length <= 100, `Option description >100 chars in ${ctx}.${opt.name}`);
          if (opt.type !== 1 && opt.type !== 2) {
            if (opt.required) {
              assert.equal(seenOptional, false, `Required option ${ctx}.${opt.name} appears after an optional option`);
            } else {
              seenOptional = true;
            }
          }
          if (Array.isArray(opt.options)) {
            validateOptions(opt.options, `${ctx}.${opt.name}`);
          }
        }
      };

      validateOptions(json.options);
    }
  });
});

describe('3. SQLite Database & Moderation Persistence', () => {
  it('stores guild settings, warnings, thresholds, cases, tempbans, tickets, welcome, selfroles, and logs', () => {
    const db = getDb();
    const guildId = 'guild-100';

    db.setStaffRole(guildId, 'role-staff');
    db.setDjRole(guildId, 'role-dj');
    const gs = db.getGuildSettings(guildId);
    assert.equal(gs.staff_role_id, 'role-staff');
    assert.equal(gs.dj_role_id, 'role-dj');

    // Warnings & thresholds
    db.setWarnThreshold(guildId, 2, 'timeout', 600_000);
    const w1 = db.addWarning(guildId, 'user-1', 'mod-1', 'Spamming');
    const w2 = db.addWarning(guildId, 'user-1', 'mod-1', 'Continued spamming');
    assert.equal(w1.totalCount, 1);
    assert.equal(w2.totalCount, 2);
    const th = db.getWarnThreshold(guildId, 2);
    assert.equal(th.action, 'timeout');
    assert.equal(th.duration_ms, 600_000);
    assert.equal(db.removeWarning(guildId, w1.id), true);
    assert.equal(db.clearWarnings(guildId, 'user-1'), 1);

    // Mod cases sequential per guild
    const c1 = db.createModCase({
      guildId,
      action: 'WARN',
      targetId: 'user-1',
      targetTag: 'User#0001',
      moderatorId: 'mod-1',
      moderatorTag: 'Mod#0001',
      reason: 'First warning',
    });
    const c2 = db.createModCase({
      guildId,
      action: 'BAN',
      targetId: 'user-2',
      targetTag: 'User#0002',
      moderatorId: 'mod-1',
      moderatorTag: 'Mod#0001',
      reason: 'Raiding',
    });
    assert.equal(c1.case_number, 1);
    assert.equal(c2.case_number, 2);
    db.updateModCaseReason(guildId, 2, 'Confirmed raid');
    assert.equal(db.getModCase(guildId, 2).reason, 'Confirmed raid');

    // Temp punishments
    db.addTempPunishment({
      guildId,
      userId: 'user-2',
      type: 'tempban',
      expiresAt: Date.now() - 1000,
      reason: 'Test expiry',
    });
    const due = db.getDueTempPunishments(Date.now());
    assert.equal(due.length, 1);
    db.deactivateTempPunishment(due[0].id);
    assert.equal(db.getDueTempPunishments(Date.now()).length, 0);

    // Tickets
    const cats = db.seedDefaultTicketCategories(guildId);
    assert.ok(cats.length >= 4);
    const num1 = db.allocateTicketNumber(guildId);
    const num2 = db.allocateTicketNumber(guildId);
    assert.equal(num1, 1);
    assert.equal(num2, 2);
    db.createTicket({
      channelId: 'ch-ticket-1',
      guildId,
      ticketNumber: num1,
      openerId: 'user-1',
      categoryLabel: 'General Support',
    });
    db.claimTicket('ch-ticket-1', 'mod-1');
    const closed = db.closeTicket('ch-ticket-1');
    assert.equal(closed.status, 'closed');
    assert.equal(closed.claimed_by, 'mod-1');

    // Welcome & Self-roles
    db.updateWelcomeConfig(guildId, { welcome_enabled: 1, welcome_channel_id: 'ch-welcome', autorole_id: 'role-member' });
    assert.equal(db.getWelcomeConfig(guildId).autorole_id, 'role-member');

    const panel = db.createSelfRolePanel({ guildId, channelId: 'ch-roles', title: 'Pick Roles', mode: 'buttons' });
    db.upsertSelfRoleOption({ panelId: panel.panel_id, roleId: 'role-gamer', label: 'Gamer', style: 'Primary' });
    assert.equal(db.listSelfRoleOptions(panel.panel_id).length, 1);

    // Audit log routing
    db.setAllLogChannels(guildId, 'ch-logs');
    assert.equal(db.listLogChannels(guildId).length, LOG_CATEGORIES.length);
  });
});

describe('4. Duration & Auto-Mod Engine', () => {
  it('parses durations and seek timestamps accurately', () => {
    assert.equal(parseDuration('10m'), 600_000);
    assert.equal(parseDuration('2h30m'), 9_000_000);
    assert.equal(parseDuration('7d'), 7 * 86_400_000);
    assert.equal(parseDuration('invalid'), null);
    assert.equal(formatDuration(9_000_000), '2h 30m');
    assert.equal(formatTrackTime(125), '2:05');
    assert.equal(parseSeekTime('1:30'), 90);
    assert.equal(parseSeekTime('1m15s'), 75);
  });

  it('detects spam bursts, external invites, scam links + whitelists, and bad words', async () => {
    const engine = new AutoModEngine();
    assert.equal(engine.checkSpam('g1', 'u1', 3, 5, 1000).triggered, false);
    assert.equal(engine.checkSpam('g1', 'u1', 3, 5, 1500).triggered, false);
    assert.equal(engine.checkSpam('g1', 'u1', 3, 5, 2000).triggered, false);
    assert.equal(engine.checkSpam('g1', 'u1', 3, 5, 2500).triggered, true);

    const fakeGuild = {
      invites: {
        fetch: async () => new Map([['ownInvite1', {}]]),
      },
    };
    assert.equal(await engine.checkInvites('Join discord.gg/ownInvite1', fakeGuild), null);
    assert.ok(await engine.checkInvites('Join discord.gg/otherServer', fakeGuild));

    assert.ok(engine.checkScamLinks('Claim https://discorcl-nitro.com/gift now', []));
    assert.equal(engine.checkScamLinks('Watch https://youtube.com/watch?v=123', []), null);
    assert.equal(engine.checkScamLinks('Visit https://free-nitro.example.com/ok', ['free-nitro.example.com']), null);

    assert.equal(engine.checkBadWords('hello badword here', ['badword']), 'badword');
    assert.equal(engine.checkBadWords('hello friendly message', ['badword']), null);
  });
});

describe('5. Ticket HTML & Text Transcripts', () => {
  it('renders escaped HTML and text transcripts', () => {
    const messages = [
      {
        author: { tag: 'Alice#1234', bot: false, displayAvatarURL: () => 'https://example.com/a.png' },
        createdTimestamp: 1700000000000,
        content: 'Hello <script>alert(1)</script>',
        attachments: new Map(),
        embeds: [],
      },
    ];

    const html = renderHtmlTranscript({
      guildName: 'Test Guild',
      channelName: 'ticket-alice-0001',
      ticketNumber: 1,
      categoryLabel: 'General Support',
      openerTag: 'Alice#1234',
      closedByTag: 'Staff#0001',
      messages,
    });
    assert.match(html, /<!DOCTYPE html>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);

    const txt = renderTextTranscript({
      guildName: 'Test Guild',
      channelName: 'ticket-alice-0001',
      ticketNumber: 1,
      categoryLabel: 'General Support',
      openerTag: 'Alice#1234',
      closedByTag: 'Staff#0001',
      messages,
    });
    assert.match(txt, /TICKET #1/);
    assert.match(txt, /Alice#1234/);
  });
});

describe('6. FFmpeg Real-Time Audio Filters & Spotify URL Parser', () => {
  it('parses Spotify track, album, and playlist URLs', () => {
    assert.deepEqual(parseSpotifyUrl('https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT'), {
      type: 'track',
      id: '4cOdK2wGLETKBW3PvgPWqT',
    });
    assert.deepEqual(parseSpotifyUrl('https://open.spotify.com/intl-en/playlist/37i9dQZF1DXcBWIGoYBM5M?si=abc'), {
      type: 'playlist',
      id: '37i9dQZF1DXcBWIGoYBM5M',
    });
    assert.equal(parseSpotifyUrl('https://youtube.com/watch?v=dQw4w9WgXcQ'), null);
  });

  it('executes every FFmpeg audio filter preset cleanly to s16le PCM', () => {
    for (const [key, preset] of Object.entries(AUDIO_FILTERS)) {
      const args = ['-f', 'lavfi', '-i', 'sine=frequency=440:duration=0.25'];
      if (preset.ffmpeg) {
        args.push('-af', preset.ffmpeg);
      }
      args.push('-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1');

      const res = spawnSync('ffmpeg', args, { windowsHide: true });
      assert.equal(res.status, 0, `FFmpeg failed for filter "${key}": ${res.stderr?.toString()}`);
      assert.ok(res.stdout && res.stdout.length > 1000, `Expected non-empty PCM audio output for filter "${key}"`);
    }
  });
});

describe('7. Startup & CLI Syntax Checks', () => {
  it('passes node --check on index.js and deploy-commands.js', () => {
    const root = path.resolve(__dirname, '..');
    const c1 = spawnSync(process.execPath, ['--check', path.join(root, 'src', 'index.js')], { encoding: 'utf8' });
    const c2 = spawnSync(process.execPath, ['--check', path.join(root, 'src', 'deploy-commands.js')], { encoding: 'utf8' });
    assert.equal(c1.status, 0, c1.stderr);
    assert.equal(c2.status, 0, c2.stderr);
  });

  it('exits cleanly with guidance when DISCORD_TOKEN is missing', () => {
    const root = path.resolve(__dirname, '..');
    const res = spawnSync(process.execPath, [path.join(root, 'src', 'index.js')], {
      cwd: root,
      env: { ...process.env, DISCORD_TOKEN: '' },
      encoding: 'utf8',
    });
    assert.equal(res.status, 1);
    assert.match(res.stderr, /Missing DISCORD_TOKEN/);
  });
});

describe('8. Voice Audit Log Executor Detection', () => {
  it('detects fresh MemberMove, ignores pre-startup & unchanged entries, and detects incremented aged entries', async () => {
    const tracker = new VoiceAuditTracker({ startedAt: 100_000 });
    const modUser = { id: 'mod-1', tag: 'Mod#0001' };
    const guildCache = tracker.getGuildMap(tracker.moveCounts, 'g-voice');

    // 0. Pre-startup entry does not falsely blame a self-switch
    const preStartup = tracker.matchCountedEntry(
      guildCache,
      [
        {
          id: 'entry-old',
          executor: modUser,
          executorId: 'mod-1',
          createdTimestamp: 95_000,
          extra: { channel: { id: 'vc-2' }, count: 1 },
        },
      ],
      { expectedChannelId: 'vc-2', targetUserId: 'user-1', now: 101_000 }
    );
    assert.equal(preStartup, null);

    // 1. Fresh MemberMove entry to vc-2
    const fresh = tracker.matchCountedEntry(
      guildCache,
      [
        {
          id: 'entry-1',
          executor: modUser,
          executorId: 'mod-1',
          createdTimestamp: 100_000,
          extra: { channel: { id: 'vc-2' }, count: 1 },
        },
      ],
      { expectedChannelId: 'vc-2', targetUserId: 'user-1', now: 102_000 }
    );
    assert.equal(fresh?.id, 'mod-1');

    // 2. Subsequent self-switch to vc-2 with unchanged count returns null
    const selfSwitch = tracker.matchCountedEntry(
      guildCache,
      [
        {
          id: 'entry-1',
          executor: modUser,
          executorId: 'mod-1',
          createdTimestamp: 100_000,
          extra: { channel: { id: 'vc-2' }, count: 1 },
        },
      ],
      { expectedChannelId: 'vc-2', targetUserId: 'user-1', now: 105_000 }
    );
    assert.equal(selfSwitch, null);

    // 3. Wrong destination channel does not match
    const wrongDest = tracker.matchCountedEntry(
      guildCache,
      [
        {
          id: 'entry-1',
          executor: modUser,
          executorId: 'mod-1',
          createdTimestamp: 100_000,
          extra: { channel: { id: 'vc-2' }, count: 2 },
        },
      ],
      { expectedChannelId: 'vc-3', targetUserId: 'user-1', now: 400_000 }
    );
    assert.equal(wrongDest, null);

    // 4. Aged entry (5 min old) that increments count 2 -> 3 matches executor
    const agedIncrement = tracker.matchCountedEntry(
      guildCache,
      [
        {
          id: 'entry-1',
          executor: modUser,
          executorId: 'mod-1',
          createdTimestamp: 100_000,
          extra: { channel: { id: 'vc-2' }, count: 3 },
        },
      ],
      { expectedChannelId: 'vc-2', targetUserId: 'user-1', now: 400_000 }
    );
    assert.equal(agedIncrement?.id, 'mod-1');
  });

  it('detects MemberDisconnect, MemberUpdate mute/deafen with self-check & retry polling', async () => {
    const now = Date.now();
    const tracker = new VoiceAuditTracker({ startedAt: now - 5_000 });
    const modUser = { id: 'mod-2', tag: 'Admin#0002' };

    const makeGuild = (entries) => ({
      id: 'g-voice-2',
      members: { me: { permissions: { has: () => true } } },
      fetchAuditLogs: async () => ({ entries: new Map(entries.map((e) => [e.id, e])) }),
    });

    const disconnectExec = await tracker.findDisconnectExecutor(
      makeGuild([{ id: 'disc-1', executor: modUser, executorId: 'mod-2', createdTimestamp: now, extra: { count: 1 } }]),
      'user-1',
      { delayMs: 0, retryDelayMs: 0 }
    );
    assert.equal(disconnectExec?.id, 'mod-2');

    // Voluntary leave with same count returns null
    const voluntaryLeave = await tracker.findDisconnectExecutor(
      makeGuild([{ id: 'disc-1', executor: modUser, executorId: 'mod-2', createdTimestamp: now, extra: { count: 1 } }]),
      'user-1',
      { delayMs: 0, retryDelayMs: 0 }
    );
    assert.equal(voluntaryLeave, null);

    // Server mute via MemberUpdate (with expectedNewValue=true)
    const muteExec = await tracker.findVoiceModExecutor(
      makeGuild([
        {
          id: 'upd-1',
          targetId: 'user-1',
          executor: modUser,
          executorId: 'mod-2',
          createdTimestamp: now,
          changes: [{ key: 'mute', old: false, new: true }],
        },
      ]),
      'user-1',
      'mute',
      true,
      { delayMs: 0, retryDelayMs: 0 }
    );
    assert.equal(muteExec?.id, 'mod-2');

    // Self-unmute seconds later must NOT reuse upd-1 or falsely attribute modUser
    const selfUnmute = await tracker.findVoiceModExecutor(
      makeGuild([
        {
          id: 'upd-2',
          targetId: 'user-1',
          executor: { id: 'user-1', tag: 'User#0001' },
          executorId: 'user-1',
          createdTimestamp: now + 1000,
          changes: [{ key: 'mute', old: true, new: false }],
        },
        {
          id: 'upd-1',
          targetId: 'user-1',
          executor: modUser,
          executorId: 'mod-2',
          createdTimestamp: now,
          changes: [{ key: 'mute', old: false, new: true }],
        },
      ]),
      'user-1',
      'mute',
      false,
      { delayMs: 0, retryDelayMs: 0 }
    );
    assert.equal(selfUnmute, null);

    // Delayed audit log entry appearing on the second poll attempt
    let pollCalls = 0;
    const delayedGuild = {
      id: 'g-voice-retry',
      members: { me: { permissions: { has: () => true } } },
      fetchAuditLogs: async () => {
        pollCalls += 1;
        if (pollCalls === 1) {
          return { entries: new Map() };
        }
        return {
          entries: new Map([
            [
              'move-delayed',
              {
                id: 'move-delayed',
                executor: modUser,
                executorId: 'mod-2',
                createdTimestamp: Date.now(),
                extra: { channel: { id: 'vc-9' }, count: 1 },
              },
            ],
          ]),
        };
      },
    };
    const delayedMove = await tracker.findMoveExecutor(delayedGuild, 'user-1', 'vc-9', {
      delayMs: 0,
      retryDelayMs: 5,
    });
    assert.equal(pollCalls, 2);
    assert.equal(delayedMove?.id, 'mod-2');
  });
});
