const { PermissionFlagsBits } = require('discord.js');
const { getDb } = require('../database/db');
const { warnEmbed } = require('../utils/embeds');
const { recordModCase, sendAuditLog } = require('../utils/modLogger');
const { formatDuration } = require('../utils/duration');

const DISCORD_INVITE_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:discord\.(?:gg|io|me|li)|discordapp\.com\/invite|discord\.com\/invite)\/([A-Za-z0-9-]+)/gi;
const URL_REGEX = /https?:\/\/([a-z0-9.-]+\.[a-z]{2,})([^\s]*)/gi;

const KNOWN_SCAM_KEYWORDS = [
  'free-nitro',
  'nitro-gift',
  'steam-gift',
  'steamcommunity-gift',
  'discorcl',
  'dlscord',
  'disc0rd',
  'discord-airdrop',
  'discord-nitro-free',
  'airdrop-claim',
  'free-robux',
];

const SUSPICIOUS_TLDS = ['.ru', '.tk', '.ml', '.ga', '.cf', '.gq', '.xyz', '.top', '.click', '.loan'];

class AutoModEngine {
  constructor() {
    // Map<guildId:userId, number[]>
    this.spamBuckets = new Map();
  }

  isExempt(member, channelId, settings, whitelist) {
    if (!member || !member.guild) return true;
    if (member.user?.bot) return true;
    if (member.id === member.guild.ownerId) return true;
    if (member.permissions.has(PermissionFlagsBits.Administrator)) return true;

    const guildSettings = getDb().getGuildSettings(member.guild.id);
    if (guildSettings?.staff_role_id && member.roles.cache.has(guildSettings.staff_role_id)) {
      return true;
    }

    for (const item of whitelist) {
      if (item.type === 'channel' && item.target === channelId) return true;
      if (item.type === 'role' && member.roles.cache.has(item.target)) return true;
    }

    return false;
  }

  checkSpam(guildId, userId, maxMsgs, windowSec, now = Date.now()) {
    const key = `${guildId}:${userId}`;
    const windowMs = Math.max(1, windowSec) * 1000;
    const timestamps = (this.spamBuckets.get(key) || []).filter((ts) => now - ts <= windowMs);
    timestamps.push(now);
    this.spamBuckets.set(key, timestamps);
    if (timestamps.length > maxMsgs) {
      return { triggered: true, count: timestamps.length };
    }
    return { triggered: false, count: timestamps.length };
  }

  async checkInvites(content, guild) {
    DISCORD_INVITE_REGEX.lastIndex = 0;
    const matches = [];
    let match;
    while ((match = DISCORD_INVITE_REGEX.exec(content)) !== null) {
      matches.push(match[1]);
    }
    if (matches.length === 0) return null;

    let ownCodes = new Set();
    if (guild && typeof guild.invites?.fetch === 'function') {
      try {
        const fetched = await guild.invites.fetch();
        ownCodes = new Set(Array.from(fetched.keys()));
      } catch {
        // Missing ManageGuild permission or cache miss; treat external if not matched
      }
    }

    const externalCode = matches.find((code) => !ownCodes.has(code));
    if (externalCode) {
      return `External Discord invite (\`${externalCode}\`)`;
    }
    return null;
  }

  checkScamLinks(content, whitelistedDomains = []) {
    URL_REGEX.lastIndex = 0;
    const loweredWhitelist = new Set(whitelistedDomains.map((d) => d.toLowerCase()));
    let match;

    while ((match = URL_REGEX.exec(content)) !== null) {
      const host = match[1].toLowerCase();
      const full = match[0].toLowerCase();

      const isWhitelisted = Array.from(loweredWhitelist).some(
        (domain) => host === domain || host.endsWith(`.${domain}`)
      );
      if (isWhitelisted) continue;

      for (const kw of KNOWN_SCAM_KEYWORDS) {
        if (full.includes(kw)) {
          return `Suspicious phishing/scam URL (\`${host}\`)`;
        }
      }

      if (host.includes('discord') && !['discord.com', 'discord.gg', 'discordapp.com', 'cdn.discordapp.com', 'media.discordapp.net'].includes(host)) {
        return `Lookalike Discord scam domain (\`${host}\`)`;
      }

      if (SUSPICIOUS_TLDS.some((tld) => host.endsWith(tld)) && /(nitro|gift|steam|claim|login|verify)/i.test(full)) {
        return `Suspicious link (\`${host}\`)`;
      }
    }
    return null;
  }

  checkBadWords(content, badwords = []) {
    if (!content || badwords.length === 0) return null;
    const lower = content.toLowerCase();
    for (const word of badwords) {
      if (!word) continue;
      // Word boundary match when alphanumeric, substring match otherwise
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = /^[a-z0-9]+$/i.test(word) ? new RegExp(`\\b${escaped}\\b`, 'i') : new RegExp(escaped, 'i');
      if (regex.test(lower)) {
        return word;
      }
    }
    return null;
  }

  /**
   * Evaluates a Discord message against guild automod rules.
   * Returns { violated: boolean, rule?: string, reason?: string }.
   */
  async evaluateMessage(message) {
    if (!message || !message.guild || message.author?.bot) {
      return { violated: false };
    }

    const db = getDb();
    const settings = db.getAutomodSettings(message.guild.id);
    if (
      !settings.antispam_enabled &&
      !settings.antiinvite_enabled &&
      !settings.antiscam_enabled &&
      !settings.badwords_enabled
    ) {
      return { violated: false };
    }

    const whitelist = db.listWhitelist(message.guild.id);
    if (this.isExempt(message.member, message.channel.id, settings, whitelist)) {
      return { violated: false };
    }

    const content = message.content || '';
    const domainWhitelist = whitelist.filter((w) => w.type === 'domain').map((w) => w.target);

    if (settings.antispam_enabled) {
      const spam = this.checkSpam(
        message.guild.id,
        message.author.id,
        settings.antispam_max,
        settings.antispam_window_sec
      );
      if (spam.triggered) {
        return {
          violated: true,
          rule: 'antispam',
          reason: `Anti-Spam triggered (${spam.count} messages in ${settings.antispam_window_sec}s)`,
        };
      }
    }

    if (settings.antiinvite_enabled && content) {
      const inviteViolation = await this.checkInvites(content, message.guild);
      if (inviteViolation) {
        return { violated: true, rule: 'antiinvite', reason: inviteViolation };
      }
    }

    if (settings.antiscam_enabled && content) {
      const scamViolation = this.checkScamLinks(content, domainWhitelist);
      if (scamViolation) {
        return { violated: true, rule: 'antiscam', reason: scamViolation };
      }
    }

    if (settings.badwords_enabled && content) {
      const badwords = db.listBadwords(message.guild.id);
      const matched = this.checkBadWords(content, badwords);
      if (matched) {
        return { violated: true, rule: 'badwords', reason: `Blocked word/phrase matched` };
      }
    }

    return { violated: false };
  }

  async handleMessage(message) {
    const result = await this.evaluateMessage(message);
    if (!result.violated) return false;

    const db = getDb();
    const settings = db.getAutomodSettings(message.guild.id);

    // Delete offending message
    await message.delete().catch(() => {});

    // Temporary channel warning
    try {
      const notice = await message.channel.send({
        embeds: [warnEmbed('Auto-Moderation', `<@${message.author.id}>, your message was removed: **${result.reason}**.`)],
      });
      setTimeout(() => notice.delete().catch(() => {}), 6000);
    } catch {
      // Ignore send errors
    }

    const actionToTake = result.rule === 'antispam' ? settings.antispam_action : settings.violation_action;

    if (actionToTake === 'timeout' && message.member?.moderatable) {
      const timeoutMs = settings.antispam_timeout_ms || 300_000;
      await message.member.timeout(timeoutMs, `Auto-Mod: ${result.reason}`).catch(() => {});
      await recordModCase({
        guild: message.guild,
        action: 'AUTOMOD_TIMEOUT',
        target: message.author,
        moderator: message.client.user,
        reason: result.reason,
        durationMs: timeoutMs,
      });
    } else if (actionToTake === 'delete_warn' || actionToTake === 'warn') {
      db.addWarning(message.guild.id, message.author.id, message.client.user.id, `Auto-Mod: ${result.reason}`);
      await recordModCase({
        guild: message.guild,
        action: 'AUTOMOD_WARN',
        target: message.author,
        moderator: message.client.user,
        reason: result.reason,
      });
    } else {
      await sendAuditLog(
        message.guild,
        'messages',
        warnEmbed('Auto-Mod Deleted Message', `Author: <@${message.author.id}> in <#${message.channel.id}>\nReason: ${result.reason}`)
      );
    }

    return true;
  }
}

module.exports = {
  AutoModEngine,
  automodEngine: new AutoModEngine(),
};
