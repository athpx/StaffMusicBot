const { Events, ActivityType } = require('discord.js');
const config = require('../config');
const { deployCommands } = require('../deploy-commands');
const { startScheduler } = require('../utils/scheduler');

module.exports = {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    console.log(`[bot] Logged in as ${client.user.tag} across ${client.guilds.cache.size} server(s).`);

    client.user.setPresence({
      activities: [{ name: '/help • Staff & Music', type: ActivityType.Listening }],
      status: 'online',
    });

    if (config.autoDeployCommands && config.clientId) {
      try {
        const res = await deployCommands({ token: config.token, clientId: config.clientId, guildId: config.guildId });
        console.log(`[bot] Auto-deployed ${res.count} slash commands (${res.scope}).`);
      } catch (err) {
        console.warn('[bot] Auto-deploy skipped/failed:', err.message);
      }
    }

    client.stopScheduler = startScheduler(client);
  },
};
