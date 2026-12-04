const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const config = require('../config');

const LOG_CATEGORIES = ['messages', 'voice', 'members', 'roles', 'moderation', 'server'];
const WHITELIST_TYPES = ['channel', 'role', 'domain'];
const VALID_THRESHOLD_ACTIONS = ['timeout', 'kick', 'tempban', 'ban'];

class BotDatabase {
  constructor(dbPath) {
    const targetPath = dbPath || process.env.BOT_DB_PATH || path.join(config.dataDir, 'bot.sqlite');
    if (targetPath !== ':memory:') {
      fs.mkdirSync(path.dirname(targetPath), { recursive: true });
    }
    this.dbPath = targetPath;
    this.db = new DatabaseSync(targetPath);
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.migrate();
  }

  migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS guild_settings (
        guild_id TEXT PRIMARY KEY,
        staff_role_id TEXT,
        dj_role_id TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS warnings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        moderator_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_warnings_guild_user ON warnings (guild_id, user_id);

      CREATE TABLE IF NOT EXISTS warn_thresholds (
        guild_id TEXT NOT NULL,
        warn_count INTEGER NOT NULL,
        action TEXT NOT NULL,
        duration_ms INTEGER,
        PRIMARY KEY (guild_id, warn_count)
      );

      CREATE TABLE IF NOT EXISTS mod_cases (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        case_number INTEGER NOT NULL,
        guild_id TEXT NOT NULL,
        action TEXT NOT NULL,
        target_id TEXT NOT NULL,
        target_tag TEXT NOT NULL,
        moderator_id TEXT NOT NULL,
        moderator_tag TEXT NOT NULL,
        reason TEXT NOT NULL,
        duration_ms INTEGER,
        created_at INTEGER NOT NULL,
        UNIQUE (guild_id, case_number)
      );
      CREATE INDEX IF NOT EXISTS idx_mod_cases_guild_target ON mod_cases (guild_id, target_id);

      CREATE TABLE IF NOT EXISTS temp_punishments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        user_id TEXT NOT NULL,
        type TEXT NOT NULL,
        expires_at INTEGER NOT NULL,
        reason TEXT NOT NULL,
        active INTEGER NOT NULL DEFAULT 1
      );
      CREATE INDEX IF NOT EXISTS idx_temp_punishments_active ON temp_punishments (active, expires_at);

      CREATE TABLE IF NOT EXISTS automod_settings (
        guild_id TEXT PRIMARY KEY,
        antispam_enabled INTEGER NOT NULL DEFAULT 0,
        antispam_max INTEGER NOT NULL DEFAULT 5,
        antispam_window_sec INTEGER NOT NULL DEFAULT 5,
        antispam_action TEXT NOT NULL DEFAULT 'timeout',
        antispam_timeout_ms INTEGER NOT NULL DEFAULT 300000,
        antiinvite_enabled INTEGER NOT NULL DEFAULT 0,
        antiscam_enabled INTEGER NOT NULL DEFAULT 0,
        badwords_enabled INTEGER NOT NULL DEFAULT 0,
        violation_action TEXT NOT NULL DEFAULT 'delete_warn'
      );

      CREATE TABLE IF NOT EXISTS automod_badwords (
        guild_id TEXT NOT NULL,
        word TEXT NOT NULL,
        PRIMARY KEY (guild_id, word)
      );

      CREATE TABLE IF NOT EXISTS automod_whitelist (
        guild_id TEXT NOT NULL,
        type TEXT NOT NULL,
        target TEXT NOT NULL,
        PRIMARY KEY (guild_id, type, target)
      );

      CREATE TABLE IF NOT EXISTS ticket_configs (
        guild_id TEXT PRIMARY KEY,
        panel_channel_id TEXT,
        panel_message_id TEXT,
        category_id TEXT,
        staff_role_id TEXT,
        transcript_channel_id TEXT,
        next_ticket_num INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS ticket_categories (
        guild_id TEXT NOT NULL,
        id TEXT NOT NULL,
        label TEXT NOT NULL,
        emoji TEXT,
        description TEXT,
        PRIMARY KEY (guild_id, id)
      );

      CREATE TABLE IF NOT EXISTS tickets (
        channel_id TEXT PRIMARY KEY,
        guild_id TEXT NOT NULL,
        ticket_number INTEGER NOT NULL,
        opener_id TEXT NOT NULL,
        category_label TEXT NOT NULL,
        claimed_by TEXT,
        status TEXT NOT NULL DEFAULT 'open',
        created_at INTEGER NOT NULL,
        closed_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS welcome_configs (
        guild_id TEXT PRIMARY KEY,
        welcome_enabled INTEGER NOT NULL DEFAULT 0,
        welcome_channel_id TEXT,
        welcome_message TEXT,
        welcome_banner_url TEXT,
        goodbye_enabled INTEGER NOT NULL DEFAULT 0,
        goodbye_channel_id TEXT,
        goodbye_message TEXT,
        autorole_id TEXT
      );

      CREATE TABLE IF NOT EXISTS selfrole_panels (
        panel_id INTEGER PRIMARY KEY AUTOINCREMENT,
        guild_id TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        message_id TEXT,
        title TEXT NOT NULL,
        description TEXT,
        mode TEXT NOT NULL DEFAULT 'buttons'
      );

      CREATE TABLE IF NOT EXISTS selfrole_options (
        panel_id INTEGER NOT NULL,
        role_id TEXT NOT NULL,
        label TEXT NOT NULL,
        emoji TEXT,
        description TEXT,
        style TEXT NOT NULL DEFAULT 'Secondary',
        PRIMARY KEY (panel_id, role_id),
        FOREIGN KEY (panel_id) REFERENCES selfrole_panels(panel_id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS log_channels (
        guild_id TEXT NOT NULL,
        category TEXT NOT NULL,
        channel_id TEXT NOT NULL,
        PRIMARY KEY (guild_id, category)
      );
    `);
  }

  close() {
    this.db.close();
  }

  // ---- Guild Settings ----
  ensureGuildSettings(guildId) {
    const existing = this.db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
    if (existing) return existing;
    const now = Date.now();
    this.db
      .prepare('INSERT OR IGNORE INTO guild_settings (guild_id, created_at) VALUES (?, ?)')
      .run(guildId, now);
    return this.db.prepare('SELECT * FROM guild_settings WHERE guild_id = ?').get(guildId);
  }

  getGuildSettings(guildId) {
    return this.ensureGuildSettings(guildId);
  }

  setStaffRole(guildId, roleId) {
    this.ensureGuildSettings(guildId);
    this.db.prepare('UPDATE guild_settings SET staff_role_id = ? WHERE guild_id = ?').run(roleId || null, guildId);
    return this.getGuildSettings(guildId);
  }

  setDjRole(guildId, roleId) {
    this.ensureGuildSettings(guildId);
    this.db.prepare('UPDATE guild_settings SET dj_role_id = ? WHERE guild_id = ?').run(roleId || null, guildId);
    return this.getGuildSettings(guildId);
  }

  // ---- Warnings & Thresholds ----
  addWarning(guildId, userId, moderatorId, reason) {
    const now = Date.now();
    const res = this.db
      .prepare('INSERT INTO warnings (guild_id, user_id, moderator_id, reason, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(guildId, userId, moderatorId, reason, now);
    const totalCount = this.getWarningCount(guildId, userId);
    return { id: Number(res.lastInsertRowid), createdAt: now, totalCount };
  }

  getWarnings(guildId, userId) {
    return this.db
      .prepare('SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY id DESC')
      .all(guildId, userId);
  }

  getWarningCount(guildId, userId) {
    const row = this.db
      .prepare('SELECT COUNT(*) AS cnt FROM warnings WHERE guild_id = ? AND user_id = ?')
      .get(guildId, userId);
    return Number(row?.cnt || 0);
  }

  removeWarning(guildId, warningId) {
    const res = this.db
      .prepare('DELETE FROM warnings WHERE guild_id = ? AND id = ?')
      .run(guildId, warningId);
    return res.changes > 0;
  }

  clearWarnings(guildId, userId) {
    const res = this.db
      .prepare('DELETE FROM warnings WHERE guild_id = ? AND user_id = ?')
      .run(guildId, userId);
    return Number(res.changes || 0);
  }

  setWarnThreshold(guildId, warnCount, action, durationMs = null) {
    if (!VALID_THRESHOLD_ACTIONS.includes(action)) {
      throw new Error(`Invalid threshold action: ${action}`);
    }
    this.db
      .prepare(
        `INSERT INTO warn_thresholds (guild_id, warn_count, action, duration_ms)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(guild_id, warn_count) DO UPDATE SET action = excluded.action, duration_ms = excluded.duration_ms`
      )
      .run(guildId, warnCount, action, durationMs);
  }

  removeWarnThreshold(guildId, warnCount) {
    const res = this.db
      .prepare('DELETE FROM warn_thresholds WHERE guild_id = ? AND warn_count = ?')
      .run(guildId, warnCount);
    return res.changes > 0;
  }

  getWarnThreshold(guildId, warnCount) {
    return this.db
      .prepare('SELECT * FROM warn_thresholds WHERE guild_id = ? AND warn_count = ?')
      .get(guildId, warnCount);
  }

  listWarnThresholds(guildId) {
    return this.db
      .prepare('SELECT * FROM warn_thresholds WHERE guild_id = ? ORDER BY warn_count ASC')
      .all(guildId);
  }

  // ---- Mod Cases ----
  createModCase({ guildId, action, targetId, targetTag, moderatorId, moderatorTag, reason, durationMs = null }) {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const maxRow = this.db
        .prepare('SELECT COALESCE(MAX(case_number), 0) AS max_num FROM mod_cases WHERE guild_id = ?')
        .get(guildId);
      const caseNumber = Number(maxRow?.max_num || 0) + 1;
      this.db
        .prepare(
          `INSERT INTO mod_cases (case_number, guild_id, action, target_id, target_tag, moderator_id, moderator_tag, reason, duration_ms, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(caseNumber, guildId, action, targetId, targetTag, moderatorId, moderatorTag, reason, durationMs, now);
      this.db.exec('COMMIT');
      return this.getModCase(guildId, caseNumber);
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  getModCase(guildId, caseNumber) {
    return this.db
      .prepare('SELECT * FROM mod_cases WHERE guild_id = ? AND case_number = ?')
      .get(guildId, caseNumber);
  }

  getUserCases(guildId, targetId, limit = 15) {
    return this.db
      .prepare('SELECT * FROM mod_cases WHERE guild_id = ? AND target_id = ? ORDER BY case_number DESC LIMIT ?')
      .all(guildId, targetId, limit);
  }

  updateModCaseReason(guildId, caseNumber, newReason) {
    const res = this.db
      .prepare('UPDATE mod_cases SET reason = ? WHERE guild_id = ? AND case_number = ?')
      .run(newReason, guildId, caseNumber);
    return res.changes > 0 ? this.getModCase(guildId, caseNumber) : null;
  }

  // ---- Temp Punishments ----
  addTempPunishment({ guildId, userId, type, expiresAt, reason }) {
    // Deactivate any previous active punishment of the same type for this user
    this.db
      .prepare('UPDATE temp_punishments SET active = 0 WHERE guild_id = ? AND user_id = ? AND type = ? AND active = 1')
      .run(guildId, userId, type);

    const res = this.db
      .prepare(
        'INSERT INTO temp_punishments (guild_id, user_id, type, expires_at, reason, active) VALUES (?, ?, ?, ?, ?, 1)'
      )
      .run(guildId, userId, type, expiresAt, reason);
    return Number(res.lastInsertRowid);
  }

  getDueTempPunishments(now = Date.now()) {
    return this.db
      .prepare('SELECT * FROM temp_punishments WHERE active = 1 AND expires_at <= ? ORDER BY expires_at ASC')
      .all(now);
  }

  deactivateTempPunishment(id) {
    this.db.prepare('UPDATE temp_punishments SET active = 0 WHERE id = ?').run(id);
  }

  deactivateTempPunishmentsForUser(guildId, userId, type) {
    this.db
      .prepare('UPDATE temp_punishments SET active = 0 WHERE guild_id = ? AND user_id = ? AND type = ? AND active = 1')
      .run(guildId, userId, type);
  }

  // ---- Auto-Mod ----
  getAutomodSettings(guildId) {
    const row = this.db.prepare('SELECT * FROM automod_settings WHERE guild_id = ?').get(guildId);
    if (row) return row;
    this.db.prepare('INSERT OR IGNORE INTO automod_settings (guild_id) VALUES (?)').run(guildId);
    return this.db.prepare('SELECT * FROM automod_settings WHERE guild_id = ?').get(guildId);
  }

  updateAutomodSettings(guildId, patch) {
    this.getAutomodSettings(guildId);
    const allowed = [
      'antispam_enabled',
      'antispam_max',
      'antispam_window_sec',
      'antispam_action',
      'antispam_timeout_ms',
      'antiinvite_enabled',
      'antiscam_enabled',
      'badwords_enabled',
      'violation_action',
    ];
    const keys = Object.keys(patch).filter((k) => allowed.includes(k));
    if (keys.length === 0) return this.getAutomodSettings(guildId);

    const sets = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => patch[k]);
    this.db.prepare(`UPDATE automod_settings SET ${sets} WHERE guild_id = ?`).run(...values, guildId);
    return this.getAutomodSettings(guildId);
  }

  addBadword(guildId, word) {
    const normalized = word.trim().toLowerCase();
    const res = this.db
      .prepare('INSERT OR IGNORE INTO automod_badwords (guild_id, word) VALUES (?, ?)')
      .run(guildId, normalized);
    return res.changes > 0;
  }

  removeBadword(guildId, word) {
    const normalized = word.trim().toLowerCase();
    const res = this.db
      .prepare('DELETE FROM automod_badwords WHERE guild_id = ? AND word = ?')
      .run(guildId, normalized);
    return res.changes > 0;
  }

  listBadwords(guildId) {
    return this.db
      .prepare('SELECT word FROM automod_badwords WHERE guild_id = ? ORDER BY word ASC')
      .all(guildId)
      .map((r) => r.word);
  }

  addWhitelist(guildId, type, target) {
    if (!WHITELIST_TYPES.includes(type)) throw new Error(`Invalid whitelist type: ${type}`);
    const normTarget = type === 'domain' ? target.trim().toLowerCase() : target.trim();
    const res = this.db
      .prepare('INSERT OR IGNORE INTO automod_whitelist (guild_id, type, target) VALUES (?, ?, ?)')
      .run(guildId, type, normTarget);
    return res.changes > 0;
  }

  removeWhitelist(guildId, type, target) {
    const normTarget = type === 'domain' ? target.trim().toLowerCase() : target.trim();
    const res = this.db
      .prepare('DELETE FROM automod_whitelist WHERE guild_id = ? AND type = ? AND target = ?')
      .run(guildId, type, normTarget);
    return res.changes > 0;
  }

  listWhitelist(guildId, type = null) {
    if (type) {
      return this.db
        .prepare('SELECT * FROM automod_whitelist WHERE guild_id = ? AND type = ? ORDER BY target ASC')
        .all(guildId, type);
    }
    return this.db
      .prepare('SELECT * FROM automod_whitelist WHERE guild_id = ? ORDER BY type ASC, target ASC')
      .all(guildId);
  }

  // ---- Tickets ----
  getTicketConfig(guildId) {
    const row = this.db.prepare('SELECT * FROM ticket_configs WHERE guild_id = ?').get(guildId);
    if (row) return row;
    this.db.prepare('INSERT OR IGNORE INTO ticket_configs (guild_id) VALUES (?)').run(guildId);
    return this.db.prepare('SELECT * FROM ticket_configs WHERE guild_id = ?').get(guildId);
  }

  updateTicketConfig(guildId, patch) {
    this.getTicketConfig(guildId);
    const allowed = [
      'panel_channel_id',
      'panel_message_id',
      'category_id',
      'staff_role_id',
      'transcript_channel_id',
      'next_ticket_num',
    ];
    const keys = Object.keys(patch).filter((k) => allowed.includes(k));
    if (keys.length === 0) return this.getTicketConfig(guildId);
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => patch[k]);
    this.db.prepare(`UPDATE ticket_configs SET ${sets} WHERE guild_id = ?`).run(...values, guildId);
    return this.getTicketConfig(guildId);
  }

  allocateTicketNumber(guildId) {
    this.getTicketConfig(guildId);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT next_ticket_num FROM ticket_configs WHERE guild_id = ?').get(guildId);
      const num = Number(row?.next_ticket_num || 1);
      this.db.prepare('UPDATE ticket_configs SET next_ticket_num = ? WHERE guild_id = ?').run(num + 1, guildId);
      this.db.exec('COMMIT');
      return num;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  listTicketCategories(guildId) {
    return this.db
      .prepare('SELECT * FROM ticket_categories WHERE guild_id = ? ORDER BY rowid ASC')
      .all(guildId);
  }

  seedDefaultTicketCategories(guildId) {
    const existing = this.listTicketCategories(guildId);
    if (existing.length > 0) return existing;
    const defaults = [
      { id: 'support', label: 'General Support', emoji: '🛠️', description: 'Questions, server help, or technical issues' },
      { id: 'report', label: 'Player Report', emoji: '🚨', description: 'Report rule-breakers, spam, or harassment' },
      { id: 'staff', label: 'Staff Appeal / Contact', emoji: '🛡️', description: 'Ban/warn appeals or private staff inquiries' },
      { id: 'music', label: 'Music & Media Request', emoji: '🎵', description: 'Audio issues, DJ requests, or feedback' },
    ];
    const stmt = this.db.prepare(
      'INSERT OR IGNORE INTO ticket_categories (guild_id, id, label, emoji, description) VALUES (?, ?, ?, ?, ?)'
    );
    for (const cat of defaults) {
      stmt.run(guildId, cat.id, cat.label, cat.emoji, cat.description);
    }
    return this.listTicketCategories(guildId);
  }

  upsertTicketCategory(guildId, { id, label, emoji = null, description = null }) {
    this.db
      .prepare(
        `INSERT INTO ticket_categories (guild_id, id, label, emoji, description)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(guild_id, id) DO UPDATE SET
           label = excluded.label,
           emoji = excluded.emoji,
           description = excluded.description`
      )
      .run(guildId, id, label, emoji, description);
  }

  removeTicketCategory(guildId, id) {
    const res = this.db
      .prepare('DELETE FROM ticket_categories WHERE guild_id = ? AND id = ?')
      .run(guildId, id);
    return res.changes > 0;
  }

  createTicket({ channelId, guildId, ticketNumber, openerId, categoryLabel }) {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO tickets (channel_id, guild_id, ticket_number, opener_id, category_label, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?)`
      )
      .run(channelId, guildId, ticketNumber, openerId, categoryLabel, now);
    return this.getTicket(channelId);
  }

  getTicket(channelId) {
    return this.db.prepare('SELECT * FROM tickets WHERE channel_id = ?').get(channelId);
  }

  claimTicket(channelId, staffUserId) {
    this.db.prepare('UPDATE tickets SET claimed_by = ? WHERE channel_id = ?').run(staffUserId, channelId);
    return this.getTicket(channelId);
  }

  closeTicket(channelId) {
    const now = Date.now();
    this.db
      .prepare("UPDATE tickets SET status = 'closed', closed_at = ? WHERE channel_id = ?")
      .run(now, channelId);
    return this.getTicket(channelId);
  }

  // ---- Welcome & Auto-Role ----
  getWelcomeConfig(guildId) {
    const row = this.db.prepare('SELECT * FROM welcome_configs WHERE guild_id = ?').get(guildId);
    if (row) return row;
    this.db.prepare('INSERT OR IGNORE INTO welcome_configs (guild_id) VALUES (?)').run(guildId);
    return this.db.prepare('SELECT * FROM welcome_configs WHERE guild_id = ?').get(guildId);
  }

  updateWelcomeConfig(guildId, patch) {
    this.getWelcomeConfig(guildId);
    const allowed = [
      'welcome_enabled',
      'welcome_channel_id',
      'welcome_message',
      'welcome_banner_url',
      'goodbye_enabled',
      'goodbye_channel_id',
      'goodbye_message',
      'autorole_id',
    ];
    const keys = Object.keys(patch).filter((k) => allowed.includes(k));
    if (keys.length === 0) return this.getWelcomeConfig(guildId);
    const sets = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => patch[k]);
    this.db.prepare(`UPDATE welcome_configs SET ${sets} WHERE guild_id = ?`).run(...values, guildId);
    return this.getWelcomeConfig(guildId);
  }

  // ---- Self-Role Panels ----
  createSelfRolePanel({ guildId, channelId, messageId = null, title, description = null, mode = 'buttons' }) {
    const res = this.db
      .prepare(
        'INSERT INTO selfrole_panels (guild_id, channel_id, message_id, title, description, mode) VALUES (?, ?, ?, ?, ?, ?)'
      )
      .run(guildId, channelId, messageId, title, description, mode);
    return this.getSelfRolePanel(Number(res.lastInsertRowid));
  }

  setSelfRolePanelMessage(panelId, messageId) {
    this.db.prepare('UPDATE selfrole_panels SET message_id = ? WHERE panel_id = ?').run(messageId, panelId);
  }

  getSelfRolePanel(panelId) {
    return this.db.prepare('SELECT * FROM selfrole_panels WHERE panel_id = ?').get(panelId);
  }

  listSelfRolePanels(guildId) {
    return this.db
      .prepare('SELECT * FROM selfrole_panels WHERE guild_id = ? ORDER BY panel_id ASC')
      .all(guildId);
  }

  deleteSelfRolePanel(guildId, panelId) {
    const res = this.db
      .prepare('DELETE FROM selfrole_panels WHERE guild_id = ? AND panel_id = ?')
      .run(guildId, panelId);
    return res.changes > 0;
  }

  upsertSelfRoleOption({ panelId, roleId, label, emoji = null, description = null, style = 'Secondary' }) {
    this.db
      .prepare(
        `INSERT INTO selfrole_options (panel_id, role_id, label, emoji, description, style)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(panel_id, role_id) DO UPDATE SET
           label = excluded.label,
           emoji = excluded.emoji,
           description = excluded.description,
           style = excluded.style`
      )
      .run(panelId, roleId, label, emoji, description, style);
  }

  removeSelfRoleOption(panelId, roleId) {
    const res = this.db
      .prepare('DELETE FROM selfrole_options WHERE panel_id = ? AND role_id = ?')
      .run(panelId, roleId);
    return res.changes > 0;
  }

  listSelfRoleOptions(panelId) {
    return this.db
      .prepare('SELECT * FROM selfrole_options WHERE panel_id = ? ORDER BY rowid ASC')
      .all(panelId);
  }

  // ---- Audit Log Channels ----
  setLogChannel(guildId, category, channelId) {
    if (!LOG_CATEGORIES.includes(category)) {
      throw new Error(`Invalid log category: ${category}`);
    }
    this.db
      .prepare(
        `INSERT INTO log_channels (guild_id, category, channel_id)
         VALUES (?, ?, ?)
         ON CONFLICT(guild_id, category) DO UPDATE SET channel_id = excluded.channel_id`
      )
      .run(guildId, category, channelId);
  }

  setAllLogChannels(guildId, channelId) {
    for (const cat of LOG_CATEGORIES) {
      this.setLogChannel(guildId, cat, channelId);
    }
  }

  removeLogChannel(guildId, category) {
    const res = this.db
      .prepare('DELETE FROM log_channels WHERE guild_id = ? AND category = ?')
      .run(guildId, category);
    return res.changes > 0;
  }

  clearAllLogChannels(guildId) {
    this.db.prepare('DELETE FROM log_channels WHERE guild_id = ?').run(guildId);
  }

  getLogChannel(guildId, category) {
    const row = this.db
      .prepare('SELECT channel_id FROM log_channels WHERE guild_id = ? AND category = ?')
      .get(guildId, category);
    return row ? row.channel_id : null;
  }

  listLogChannels(guildId) {
    return this.db
      .prepare('SELECT category, channel_id FROM log_channels WHERE guild_id = ? ORDER BY category ASC')
      .all(guildId);
  }
}

let sharedInstance = null;

function getDb(dbPath = null) {
  if (!sharedInstance) {
    sharedInstance = new BotDatabase(dbPath);
  }
  return sharedInstance;
}

module.exports = {
  BotDatabase,
  getDb,
  LOG_CATEGORIES,
  WHITELIST_TYPES,
  VALID_THRESHOLD_ACTIONS,
};
