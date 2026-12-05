const { AuditLogEvent, PermissionFlagsBits } = require('discord.js');

const DEFAULT_DELAY_MS = 500;
const DEFAULT_RETRY_DELAY_MS = 700;
const MAX_CACHE_ENTRIES_PER_GUILD = 100;
const MAX_SEEN_UPDATES_PER_GUILD = 200;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

class VoiceAuditTracker {
  constructor({ startedAt = Date.now() } = {}) {
    this.startedAt = startedAt;
    // Map<guildId, Map<entryId, number>>
    this.moveCounts = new Map();
    this.disconnectCounts = new Map();
    // Map<guildId, Set<entryId>>
    this.seenUpdateEntries = new Map();
  }

  getGuildMap(store, guildId) {
    let map = store.get(guildId);
    if (!map) {
      map = new Map();
      store.set(guildId, map);
    }
    return map;
  }

  getGuildSet(store, guildId) {
    let set = store.get(guildId);
    if (!set) {
      set = new Set();
      store.set(guildId, set);
    }
    return set;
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

  addSeenUpdate(guildSeen, entryId) {
    guildSeen.add(entryId);
    if (guildSeen.size > MAX_SEEN_UPDATES_PER_GUILD) {
      const oldestKey = guildSeen.values().next().value;
      if (oldestKey !== undefined) {
        guildSeen.delete(oldestKey);
      }
    }
  }

  /**
   * Matches Discord's aggregated MemberMove / MemberDisconnect audit log entries.
   * Seeds seen counts on every pass so future increments on aged entries are detected,
   * while rejecting pre-startup entries that have not incremented since boot.
   */
  matchCountedEntry(
    guildCache,
    entries,
    { expectedChannelId = null, targetUserId = null, now = Date.now(), maxNewAgeMs = 15_000 } = {}
  ) {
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
      const freshlyCreated =
        prevCount === undefined &&
        entry.createdTimestamp >= this.startedAt - 2000 &&
        now - entry.createdTimestamp <= maxNewAgeMs;

      if (incremented || freshlyCreated) {
        matchedExecutor = entry.executor;
      }
    }

    return matchedExecutor;
  }

  matchMemberUpdateEntry(
    guildSeen,
    entries,
    { targetUserId, changeKey, expectedNewValue, now = Date.now(), maxAgeMs = 15_000 } = {}
  ) {
    for (const entry of entries) {
      if (!entry || guildSeen.has(entry.id)) continue;

      const targetId = entry.targetId || entry.target?.id;
      if (targetId !== targetUserId) continue;
      if (entry.createdTimestamp < this.startedAt - 2000) continue;
      if (now - entry.createdTimestamp > maxAgeMs) continue;

      const matchedChange = entry.changes?.some(
        (c) => c.key === changeKey && (expectedNewValue === undefined || c.new === expectedNewValue)
      );
      if (!matchedChange) continue;

      this.addSeenUpdate(guildSeen, entry.id);

      const executorId = entry.executorId || entry.executor?.id;
      if (!entry.executor || executorId === targetUserId) {
        return null;
      }
      return entry.executor;
    }

    return undefined;
  }

  async pollAuditLogs(guild, { delayMs = DEFAULT_DELAY_MS, retryDelayMs = DEFAULT_RETRY_DELAY_MS } = {}, fetcher) {
    if (!guild || !guild.members?.me?.permissions?.has(PermissionFlagsBits.ViewAuditLog)) {
      return null;
    }

    if (delayMs > 0) await sleep(delayMs);

    try {
      const first = await fetcher();
      if (first !== undefined && first !== null) return first;
      if (first === null) return null;

      if (retryDelayMs > 0) {
        await sleep(retryDelayMs);
        const second = await fetcher();
        return second ?? null;
      }
    } catch {
      return null;
    }

    return null;
  }

  async findMoveExecutor(guild, targetUserId, destChannelId, opts = {}) {
    return this.pollAuditLogs(guild, opts, async () => {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberMove, limit: 5 });
      const guildCache = this.getGuildMap(this.moveCounts, guild.id);
      const res = this.matchCountedEntry(guildCache, logs.entries.values(), {
        expectedChannelId: destChannelId,
        targetUserId,
        now: Date.now(),
      });
      return res === null ? undefined : res;
    });
  }

  async findDisconnectExecutor(guild, targetUserId, opts = {}) {
    return this.pollAuditLogs(guild, opts, async () => {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberDisconnect, limit: 5 });
      const guildCache = this.getGuildMap(this.disconnectCounts, guild.id);
      const res = this.matchCountedEntry(guildCache, logs.entries.values(), {
        expectedChannelId: null,
        targetUserId,
        now: Date.now(),
      });
      return res === null ? undefined : res;
    });
  }

  async findVoiceModExecutor(guild, targetUserId, changeKey, expectedNewValue, opts = {}) {
    return this.pollAuditLogs(guild, opts, async () => {
      const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 5 });
      const guildSeen = this.getGuildSet(this.seenUpdateEntries, guild.id);
      return this.matchMemberUpdateEntry(guildSeen, logs.entries.values(), {
        targetUserId,
        changeKey,
        expectedNewValue,
        now: Date.now(),
      });
    });
  }
}

module.exports = {
  VoiceAuditTracker,
  voiceAuditTracker: new VoiceAuditTracker(),
};
