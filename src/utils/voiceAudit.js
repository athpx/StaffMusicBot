const { AuditLogEvent, PermissionFlagsBits } = require('discord.js');

const DEFAULT_DELAY_MS = 600;
const MAX_CACHE_ENTRIES_PER_GUILD = 100;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class VoiceAuditTracker {
  constructor() {
    // Map<guildId, Map<entryId, number>>
    this.moveCounts = new Map();
    this.disconnectCounts = new Map();
  }

  getGuildMap(store, guildId) {
    let map = store.get(guildId);
    if (!map) {
      map = new Map();
      store.set(guildId, map);
    }
    return map;
  }

  setCachedCount(guildCache, entryId, count) {
    guildCache.set(entryId, count);
    if (guildCache.size > MAX_CACHE_ENTRIES_PER_GUILD) {
      const oldestKey = guildCache.keys().next().value;
      if (oldestKey !== undefined) {
        guildCache.delete(oldestKey);
      }
    }
  }

  /**
   * Matches Discord's aggregated MemberMove / MemberDisconnect audit log entries.
   * Seeds seen counts on every pass so future increments on aged entries are detected.
   */
  matchCountedEntry(guildCache, entries, { expectedChannelId = null, targetUserId = null, now = Date.now(), maxNewAgeMs = 15_000 } = {}) {
    let matchedExecutor = null;

    for (const entry of entries) {
      if (!entry) continue;
      const count = Number(entry.extra?.count ?? 1);
      const prevCount = guildCache.get(entry.id);
      this.setCachedCount(guildCache, entry.id, Math.max(prevCount || 0, count));

      if (matchedExecutor) continue;
      if (!entry.executor) continue;
      const executorId = entry.executorId || entry.executor.id;
      if (targetUserId && executorId === targetUserId) continue;

      if (expectedChannelId) {
        const entryChannelId = entry.extra?.channel?.id;
        if (entryChannelId !== expectedChannelId) continue;
      }

      const incremented = prevCount !== undefined && count > prevCount;
      const freshlyCreated = prevCount === undefined && now - entry.createdTimestamp <= maxNewAgeMs;

      if (incremented || freshlyCreated) {
        matchedExecutor = entry.executor;
      }
    }

    return matchedExecutor;
  }

  async findMoveExecutor(guild, targetUserId, destChannelId, { delayMs = DEFAULT_DELAY_MS } = {}) {
    if (!guild || !guild.members?.me?.permissions?.has(PermissionFlagsBits.ViewAuditLog)) {
      return null;
    }

    if (delayMs > 0) await sleep(delayMs);

    try {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberMove, limit: 5 });
      const guildCache = this.getGuildMap(this.moveCounts, guild.id);
      return this.matchCountedEntry(guildCache, logs.entries.values(), {
        expectedChannelId: destChannelId,
        targetUserId,
        now: Date.now(),
      });
    } catch {
      return null;
    }
  }

  async findDisconnectExecutor(guild, targetUserId, { delayMs = DEFAULT_DELAY_MS } = {}) {
    if (!guild || !guild.members?.me?.permissions?.has(PermissionFlagsBits.ViewAuditLog)) {
      return null;
    }

    if (delayMs > 0) await sleep(delayMs);

    try {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberDisconnect, limit: 5 });
      const guildCache = this.getGuildMap(this.disconnectCounts, guild.id);
      return this.matchCountedEntry(guildCache, logs.entries.values(), {
        expectedChannelId: null,
        targetUserId,
        now: Date.now(),
      });
    } catch {
      return null;
    }
  }

  async findVoiceModExecutor(guild, targetUserId, changeKey, { delayMs = DEFAULT_DELAY_MS } = {}) {
    if (!guild || !guild.members?.me?.permissions?.has(PermissionFlagsBits.ViewAuditLog)) {
      return null;
    }

    if (delayMs > 0) await sleep(delayMs);

    try {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 5 });
      const now = Date.now();
      for (const entry of logs.entries.values()) {
        const targetId = entry.targetId || entry.target?.id;
        const executorId = entry.executorId || entry.executor?.id;
        if (targetId !== targetUserId) continue;
        if (!entry.executor || executorId === targetUserId) continue;
        if (now - entry.createdTimestamp > 10_000) continue;
        if (entry.changes?.some((c) => c.key === changeKey)) {
          return entry.executor;
        }
      }
    } catch {
      return null;
    }

    return null;
  }
}

module.exports = {
  VoiceAuditTracker,
  voiceAuditTracker: new VoiceAuditTracker(),
};
