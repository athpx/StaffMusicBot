const fs = require('node:fs');
const path = require('node:path');
const { Client, Collection, GatewayIntentBits, Partials } = require('discord.js');
const config = require('./config');
const { getDb } = require('./database/db');
const { loadAllCommands } = require('./deploy-commands');
const { musicManager } = require('./music/MusicManager');
const { ensureYtDlp } = require('../scripts/setup-ytdlp');
const { ensureFfmpeg } = require('./music/ffmpeg');

async function main() {
  if (!config.token) {
    console.error('[startup] Missing DISCORD_TOKEN. Copy .env.example to .env and fill in your bot credentials.');
    process.exit(1);
  }

  // Initialize SQLite database on startup
  getDb();

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildModeration,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildVoiceStates,
    ],
    partials: [Partials.Message, Partials.Channel, Partials.GuildMember],
  });

  client.commands = new Collection();
  for (const cmd of loadAllCommands()) {
    client.commands.set(cmd.data.name, cmd);
  }

  // Load event handlers
  const eventsDir = path.join(__dirname, 'events');
  for (const file of fs.readdirSync(eventsDir).filter((f) => f.endsWith('.js'))) {
    const exported = require(path.join(eventsDir, file));
    const list = Array.isArray(exported) ? exported : [exported];
    for (const evt of list) {
      if (!evt?.name || typeof evt.execute !== 'function') continue;
      if (evt.once) {
        client.once(evt.name, (...args) => evt.execute(...args));
      } else {
        client.on(evt.name, (...args) => evt.execute(...args));
      }
    }
  }

  const shutdown = async () => {
    console.log('\n[bot] Shutting down gracefully...');
    if (typeof client.stopScheduler === 'function') client.stopScheduler();
    for (const queue of musicManager.queues.values()) {
      queue.destroy();
    }
    try {
      await client.destroy();
    } catch {
      // Ignore
    }
    try {
      getDb().close();
    } catch {
      // Ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.on('unhandledRejection', (err) => {
    console.error('[process] Unhandled rejection:', err);
  });

  // Ensure yt-dlp and ffmpeg binaries are available (auto-downloads on first container boot)
  await ensureYtDlp().catch((err) => {
    console.warn('[startup] yt-dlp setup warning:', err.message);
  });
  await ensureFfmpeg().catch((err) => {
    console.warn('[startup] ffmpeg setup warning:', err.message);
  });

  client.login(config.token).catch((err) => {
    console.error('[startup] Discord login failed:', err.message);
    process.exit(1);
  });
}

main();
