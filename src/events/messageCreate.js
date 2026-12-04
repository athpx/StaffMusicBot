const { Events } = require('discord.js');
const { automodEngine } = require('../automod/engine');

module.exports = {
  name: Events.MessageCreate,
  async execute(message) {
    if (!message.guild || message.author?.bot) return;
    await automodEngine.handleMessage(message).catch((err) => {
      console.error('[automod] Error handling message:', err.message);
    });
  },
};
