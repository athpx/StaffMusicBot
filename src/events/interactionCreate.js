const { Events, MessageFlags } = require('discord.js');
const { errorEmbed } = require('../utils/embeds');
const { musicManager } = require('../music/MusicManager');
const { handleTicketInteraction } = require('../commands/community/ticket');
const { handleSelfRoleInteraction } = require('../commands/community/selfrole');
const { handleHelpInteraction } = require('../commands/general/help');

async function safeErrorReply(interaction, err) {
  console.error('[interaction] Error:', err);
  const payload = {
    embeds: [errorEmbed('Command Error', err?.message || 'An unexpected error occurred.')],
    flags: MessageFlags.Ephemeral,
  };
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp(payload);
    } else {
      await interaction.reply(payload);
    }
  } catch {
    // Ignore already-acknowledged interaction errors
  }
}

module.exports = {
  name: Events.InteractionCreate,
  async execute(interaction) {
    if (!interaction.guild) {
      if (interaction.isRepliable()) {
        await interaction
          .reply({ embeds: [errorEmbed('Server Only', 'Please use bot commands inside a Discord server.')], flags: MessageFlags.Ephemeral })
          .catch(() => {});
      }
      return;
    }

    try {
      if (interaction.isChatInputCommand()) {
        const command = interaction.client.commands.get(interaction.commandName);
        if (!command) return;
        await command.execute(interaction);
        return;
      }

      if (interaction.isButton() || interaction.isStringSelectMenu() || interaction.isModalSubmit()) {
        const id = interaction.customId || '';
        if (id.startsWith('music:')) {
          await musicManager.handleInteraction(interaction);
        } else if (id.startsWith('ticket:')) {
          await handleTicketInteraction(interaction);
        } else if (id.startsWith('selfrole:')) {
          await handleSelfRoleInteraction(interaction);
        } else if (id === 'help:category') {
          await handleHelpInteraction(interaction);
        }
      }
    } catch (err) {
      await safeErrorReply(interaction, err);
    }
  },
};
