const fs = require('node:fs');
const path = require('node:path');
const { REST, Routes } = require('discord.js');
const config = require('./config');

function loadAllCommands(commandsRoot = path.join(__dirname, 'commands')) {
  const commands = [];
  const categories = fs.readdirSync(commandsRoot, { withFileTypes: true }).filter((d) => d.isDirectory());

  for (const dir of categories) {
    const dirPath = path.join(commandsRoot, dir.name);
    const files = fs.readdirSync(dirPath).filter((f) => f.endsWith('.js'));
    for (const file of files) {
      const mod = require(path.join(dirPath, file));
      if (mod?.data && typeof mod.execute === 'function') {
        commands.push(mod);
      }
    }
  }
  return commands;
}

async function deployCommands({ token = config.token, clientId = config.clientId, guildId = config.guildId } = {}) {
  if (!token || !clientId) {
    throw new Error('DISCORD_TOKEN and CLIENT_ID must be set to deploy slash commands.');
  }

  const commands = loadAllCommands();
  const payload = commands.map((c) => c.data.toJSON());
  const rest = new REST({ version: '10' }).setToken(token);

  if (guildId) {
    await rest.put(Routes.applicationGuildCommands(clientId, guildId), { body: payload });
    return { scope: 'guild', guildId, count: payload.length };
  }

  await rest.put(Routes.applicationCommands(clientId), { body: payload });
  return { scope: 'global', count: payload.length };
}

if (require.main === module) {
  deployCommands()
    .then((res) => {
      console.log(
        `[deploy] Successfully registered ${res.count} slash commands (${res.scope}${res.guildId ? ` ${res.guildId}` : ''}).`
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('[deploy] Failed to deploy commands:', err);
      process.exit(1);
    });
}

module.exports = { loadAllCommands, deployCommands };
