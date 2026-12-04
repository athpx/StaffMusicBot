const { Events } = require('discord.js');
const { musicManager } = require('../music/MusicManager');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    musicManager.handleVoiceStateUpdate(oldState, newState);

    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;

    let title = null;
    let desc = null;
    let color = COLORS.INFO;

    if (!oldState.channelId && newState.channelId) {
      title = '🔊 Voice Channel Joined';
      desc = `<@${member.id}> joined <#${newState.channelId}>`;
      color = COLORS.SUCCESS;
    } else if (oldState.channelId && !newState.channelId) {
      title = '🔇 Voice Channel Left';
      desc = `<@${member.id}> left <#${oldState.channelId}>`;
      color = COLORS.ERROR;
    } else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) {
      title = '🔀 Voice Channel Switched';
      desc = `<@${member.id}> moved from <#${oldState.channelId}> to <#${newState.channelId}>`;
      color = COLORS.INFO;
    } else if (oldState.serverMute !== newState.serverMute) {
      title = newState.serverMute ? '🔇 Server Muted in Voice' : '🔊 Server Unmuted in Voice';
      desc = `<@${member.id}> in <#${newState.channelId}>`;
      color = COLORS.WARNING;
    } else if (oldState.serverDeaf !== newState.serverDeaf) {
      title = newState.serverDeaf ? '🔇 Server Deafened in Voice' : '🔊 Server Undeafened in Voice';
      desc = `<@${member.id}> in <#${newState.channelId}>`;
      color = COLORS.WARNING;
    }

    if (title) {
      await sendAuditLog(newState.guild, 'voice', makeEmbed(color, title, desc).setFooter({ text: `User ID: ${member.id}` }));
    }
  },
};
