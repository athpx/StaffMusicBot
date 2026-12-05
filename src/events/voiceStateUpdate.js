const { Events } = require('discord.js');
const { getDb } = require('../database/db');
const { musicManager } = require('../music/MusicManager');
const { COLORS, makeEmbed } = require('../utils/embeds');
const { sendAuditLog } = require('../utils/modLogger');
const { voiceAuditTracker } = require('../utils/voiceAudit');

function formatExecutor(executor) {
  const tag = executor.tag || executor.username || 'Unknown';
  return `<@${executor.id}> (\`${tag}\`)`;
}

module.exports = {
  name: Events.VoiceStateUpdate,
  async execute(oldState, newState) {
    musicManager.handleVoiceStateUpdate(oldState, newState);

    const member = newState.member || oldState.member;
    if (!member || member.user.bot) return;

    const guild = newState.guild || oldState.guild;
    if (!guild || !getDb().getLogChannel(guild.id, 'voice')) return;

    const embedsToSend = [];

    if (!oldState.channelId && newState.channelId) {
      embedsToSend.push(
        makeEmbed(
          COLORS.SUCCESS,
          '🔊 Voice Channel Joined',
          `<@${member.id}> joined <#${newState.channelId}>`
        )
      );
    } else if (oldState.channelId && !newState.channelId) {
      const executor = await voiceAuditTracker.findDisconnectExecutor(guild, member.id);
      if (executor) {
        embedsToSend.push(
          makeEmbed(
            COLORS.MOD,
            '👢 Disconnected from Voice',
            `<@${member.id}> was disconnected from <#${oldState.channelId}>\n**By:** ${formatExecutor(executor)}`
          )
        );
      } else {
        embedsToSend.push(
          makeEmbed(
            COLORS.ERROR,
            '🔇 Voice Channel Left',
            `<@${member.id}> left <#${oldState.channelId}>`
          )
        );
      }
    } else if (oldState.channelId && newState.channelId && oldState.channelId !== newState.channelId) {
      const executor = await voiceAuditTracker.findMoveExecutor(guild, member.id, newState.channelId);
      if (executor) {
        embedsToSend.push(
          makeEmbed(
            COLORS.WARNING,
            '🔀 Moved in Voice',
            `<@${member.id}> was moved from <#${oldState.channelId}> to <#${newState.channelId}>\n**By:** ${formatExecutor(executor)}`
          )
        );
      } else {
        embedsToSend.push(
          makeEmbed(
            COLORS.INFO,
            '🔀 Voice Channel Switched',
            `<@${member.id}> switched from <#${oldState.channelId}> to <#${newState.channelId}>`
          )
        );
      }
    }

    if (oldState.serverMute !== newState.serverMute) {
      const executor = await voiceAuditTracker.findVoiceModExecutor(
        guild,
        member.id,
        'mute',
        Boolean(newState.serverMute)
      );
      const channelLabel = newState.channelId ? ` in <#${newState.channelId}>` : '';
      const byLine = executor ? `\n**By:** ${formatExecutor(executor)}` : '';
      embedsToSend.push(
        makeEmbed(
          COLORS.WARNING,
          newState.serverMute ? '🔇 Server Muted in Voice' : '🔊 Server Unmuted in Voice',
          `<@${member.id}> was ${newState.serverMute ? 'server muted' : 'server unmuted'}${channelLabel}${byLine}`
        )
      );
    }

    if (oldState.serverDeaf !== newState.serverDeaf) {
      const executor = await voiceAuditTracker.findVoiceModExecutor(
        guild,
        member.id,
        'deaf',
        Boolean(newState.serverDeaf)
      );
      const channelLabel = newState.channelId ? ` in <#${newState.channelId}>` : '';
      const byLine = executor ? `\n**By:** ${formatExecutor(executor)}` : '';
      embedsToSend.push(
        makeEmbed(
          COLORS.WARNING,
          newState.serverDeaf ? '🔇 Server Deafened in Voice' : '🔊 Server Undeafened in Voice',
          `<@${member.id}> was ${newState.serverDeaf ? 'server deafened' : 'server undeafened'}${channelLabel}${byLine}`
        )
      );
    }

    for (const embed of embedsToSend) {
      await sendAuditLog(guild, 'voice', embed.setFooter({ text: `User ID: ${member.id}` }));
    }
  },
};
