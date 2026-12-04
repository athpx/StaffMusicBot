const { MessageFlags } = require('discord.js');
const { GuildQueue } = require('./GuildQueue');
const { getFilter } = require('./filters');
const { hasDjAccess } = require('../utils/permissions');
const { errorEmbed, musicEmbed, infoEmbed, truncate } = require('../utils/embeds');
const { formatTrackTime } = require('../utils/duration');

class MusicManager {
  constructor() {
    this.queues = new Map();
  }

  getQueue(guildId) {
    return this.queues.get(guildId) || null;
  }

  getOrCreateQueue({ guildId, textChannel, voiceChannel }) {
    let queue = this.queues.get(guildId);
    if (queue && !queue.isDestroyed) {
      if (textChannel) queue.textChannel = textChannel;
      if (voiceChannel) queue.voiceChannel = voiceChannel;
      return queue;
    }
    queue = new GuildQueue({ guildId, textChannel, voiceChannel, manager: this });
    this.queues.set(guildId, queue);
    return queue;
  }

  handleVoiceStateUpdate(oldState, newState) {
    const queue = this.getQueue(oldState.guild.id);
    if (!queue) return;

    const botId = oldState.client.user.id;
    // Bot was disconnected manually by a moderator
    if (oldState.id === botId && oldState.channelId && !newState.channelId) {
      queue.destroy();
      return;
    }
    // Bot was moved to another voice channel
    if (oldState.id === botId && newState.channelId && oldState.channelId !== newState.channelId) {
      queue.voiceChannel = newState.channel;
    }

    // Auto-pause / leave timer when all human listeners leave VC
    const vc = queue.voiceChannel;
    if (vc) {
      const humans = vc.members.filter((m) => !m.user.bot).size;
      if (humans === 0) {
        if (!queue.idleTimer) {
          queue.scheduleIdleLeave();
        }
      } else {
        queue.clearIdleTimer();
      }
    }
  }

  async handleInteraction(interaction) {
    const queue = this.getQueue(interaction.guild.id);
    if (!queue || !queue.current) {
      return interaction.reply({
        embeds: [errorEmbed('Nothing Playing', 'There is no active music session.')],
        flags: MessageFlags.Ephemeral,
      });
    }

    const memberVc = interaction.member?.voice?.channel;
    if (!memberVc || memberVc.id !== queue.voiceChannel.id) {
      return interaction.reply({
        embeds: [errorEmbed('Join Voice Channel', `Join <#${queue.voiceChannel.id}> to control the music player.`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    // Read-only Queue popup allowed for anyone in VC
    if (interaction.isButton() && interaction.customId === 'music:queue') {
      const lines = queue.tracks
        .slice(0, 12)
        .map((t, i) => `**${i + 1}.** [${truncate(t.title, 45)}](${t.url}) \`[${formatTrackTime(t.durationSec)}]\``);
      const embed = musicEmbed(
        `Music Queue (${queue.tracks.length} upcoming)`,
        `**Now Playing:** [${queue.current.title}](${queue.current.url}) \`[${formatTrackTime(queue.current.durationSec)}]\`\n\n${
          lines.length ? lines.join('\n') : '_No upcoming tracks in queue._'
        }`
      );
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({
        embeds: [errorEmbed('DJ Required', 'You need the configured DJ or Staff role to control playback.')],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (interaction.isStringSelectMenu() && interaction.customId === 'music:filter') {
      const selected = interaction.values[0];
      await interaction.deferUpdate();
      await queue.setFilter(selected);
      const f = getFilter(selected);
      await interaction.followUp({
        embeds: [musicEmbed('Audio Filter Updated', `Applied **${f.emoji} ${f.label}** in real time.`)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (!interaction.isButton()) return;

    if (interaction.customId === 'music:pause_resume') {
      if (queue.isPaused()) {
        queue.resume();
      } else {
        queue.pause();
      }
      await interaction.update(queue.buildNowPlayingPayload({ disabled: false }));
      return;
    }

    if (interaction.customId === 'music:skip') {
      await interaction.deferUpdate();
      await queue.skip();
      return;
    }

    if (interaction.customId === 'music:stop') {
      await interaction.deferUpdate();
      await queue.stop();
      await interaction.followUp({
        embeds: [infoEmbed('Playback Stopped', `Stopped playback and cleared the queue (by <@${interaction.user.id}>).`)],
      });
      return;
    }

    if (interaction.customId === 'music:loop') {
      queue.cycleLoop();
      await interaction.update(queue.buildNowPlayingPayload({ disabled: false }));
      return;
    }

    if (interaction.customId === 'music:shuffle') {
      queue.shuffle();
      await interaction.update(queue.buildNowPlayingPayload({ disabled: false }));
      return;
    }

    if (interaction.customId === 'music:vol_down') {
      queue.setVolume(queue.volume - 10);
      await interaction.update(queue.buildNowPlayingPayload({ disabled: false }));
      return;
    }

    if (interaction.customId === 'music:vol_up') {
      queue.setVolume(queue.volume + 10);
      await interaction.update(queue.buildNowPlayingPayload({ disabled: false }));
      return;
    }
  }
}

module.exports = {
  MusicManager,
  musicManager: new MusicManager(),
};
