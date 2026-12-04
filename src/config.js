const path = require('node:path');
require('dotenv').config({ quiet: true });

const ROOT_DIR = path.resolve(__dirname, '..');

function parseBool(value, defaultValue) {
  if (value === undefined || value === null || value === '') return defaultValue;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function parseIntClamped(value, defaultValue, min, max) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return defaultValue;
  return Math.max(min, Math.min(max, n));
}

module.exports = {
  rootDir: ROOT_DIR,
  dataDir: path.join(ROOT_DIR, 'data'),
  binDir: path.join(ROOT_DIR, 'bin'),
  token: (process.env.DISCORD_TOKEN || '').trim(),
  clientId: (process.env.CLIENT_ID || '').trim(),
  guildId: (process.env.GUILD_ID || '').trim(),
  autoDeployCommands: parseBool(process.env.AUTO_DEPLOY_COMMANDS, true),
  spotifyClientId: (process.env.SPOTIFY_CLIENT_ID || '').trim(),
  spotifyClientSecret: (process.env.SPOTIFY_CLIENT_SECRET || '').trim(),
  defaultVolume: parseIntClamped(process.env.DEFAULT_VOLUME, 80, 1, 150),
  autoLeaveSeconds: parseIntClamped(process.env.AUTO_LEAVE_SECONDS, 180, 10, 86400),
};
