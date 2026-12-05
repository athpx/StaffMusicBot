const { Events } = require('discord.js');
const { getDb } = require('../database/db');
const { musicManager } = require('../music/MusicManager');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');
const { voiceAuditTracker } = require('../utils/voiceAudit');

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    musicManager.handleVoiceStateUpdate(oldState, newState);

    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;

    const guild = newState.guild || oldState.guild;
    if (!guild || !getDb().getLogChannel(guild.id, 'voice')) return;

    let title = null;
    let desc = null;
    let color = COLORS.INFO;

    if (!oldState.channelId && newState.channelId) {
      title = '🔊 Voice Channel Joined';
      desc = `<@${member.id}> joined <#${newState.channelId}>`;
      color = COLORS.SUCCESS;
    } else if (oldState.channelId && !newState.channelId) {
      const executor = await voiceAuditTracker.findDisconnectExecutor(guild, member.id);
      if (executor) {
        const execTag = executor.tag || executor.username || 'Unknown';
        title = '👢 Member Disconnected from Voice';
        desc = `<@${member.id}> was disconnected from <#${oldState.channelId}>\n**Disconnected by:** <@${executor.id}> (\`${execTag}\`)`;
        color = COLORS.MOD;
      } else {
        title = '🔇 Voice Channel Left';
        desc = `<@${member.id}> left <#${oldState.channelId}>`;
        color = COLORS.ERROR;
      }
    } else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) {
      const executor = await voiceAuditTracker.findMoveExecutor(guild, member.id, newState.channelId);
      if (executor) {
        const execTag = executor.tag || executor.username || 'Unknown';
        title = '🔀 Member Moved in Voice';
        desc = `<@${member.id}> was moved from <#${oldState.channelId}> to <#${newState.channelId}>\n**Moved by:** <@${executor.id}> (\`${execTag}\`)`;
        color = COLORS.WARNING;
      } else {
        title = '🔀 Voice Channel Switched';
        desc = `<@${member.id}> moved from <#${oldState.channelId}> to <#${newState.channelId}>`;
        color = COLORS.INFO;
      }
    } else if (oldState.serverMute !== newState.serverMute) {
      const executor = await voiceAuditTracker.findVoiceModExecutor(guild, member.id, 'mute');
      const byLine = executor ? `\n**By:** <@${executor.id}> (\`${executor.tag || executor.username}\`)` : '';
      title = newState.serverMute ? '🔇 Server Muted in Voice' : '🔊 Server Unmuted in Voice';
      desc = `<@${member.id}> in <#${newState.channelId}>${byLine}`;
      color = COLORS.WARNING;
    } else if (oldState.serverDeaf !== newState.serverDeaf) {
      const executor = await voiceAuditTracker.findVoiceModExecutor(guild, member.id, 'deaf');
      const byLine = executor ? `\n**By:** <@${executor.id}> (\`${executor.tag || executor.username}\`)` : '';
      title = newState.serverDeaf ? '🔇 Server Deafened in Voice' : '🔊 Server Undeafened in Voice';
      desc = `<@${member.id}> in <#${newState.channelId}>${byLine}`;
      color = COLORS.WARNING;
    }

    if (title) {
      await sendAuditLog(guild, 'voice', makeEmbed(color, title, desc).setFooter({ text: `User ID: ${member.id}` }));
    }
  },
};
