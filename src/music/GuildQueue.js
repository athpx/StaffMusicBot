const { spawn } = require('node:child_process');
const {
  joinVoiceChannel,
  createAudioPlayer,
  createAudioResource,
  AudioPlayerStatus,
  VoiceConnectionStatus,
  NoSubscriberBehavior,
  StreamType,
  entersState,
} = require('@discordjs/voice');
const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  StringSelectMenuBuilder,
} = require('discord.js');
const config = require('../config');
const { AUDIO_FILTERS, getFilter } = require('./filters');
const { extractDirectMedia, extractSoundCloudFallback, spawnYtDlpStream } = require('./ytdlp');
const { resolveFfmpegBinary } = require('./ffmpeg');
const { searchYouTube } = require('./resolver');
const { musicEmbed, errorEmbed, buildProgressBar, truncate } = require('../utils/embeds');
const { formatTrackTime } = require('../utils/duration');

class GuildQueue {
  constructor({ guildId, textChannel, voiceChannel, manager }) {
    this.guildId = guildId;
    this.textChannel = textChannel;
    this.voiceChannel = voiceChannel;
    this.manager = manager;

    this.tracks = [];
    this.current = null;
    this.volume = config.defaultVolume;
    this.loopMode = 'off'; // 'off' | 'track' | 'queue'
    this.filterKey = 'off';

    this.connection = null;
    this.player = createAudioPlayer({
      behaviors: {
        noSubscriber: NoSubscriberBehavior.Pause,
      },
    });
    this.currentResource = null;
    this.activeChildren = [];
    this.lastStreamError = null;
    this.isReplacingStream = false;
    this.isDestroyed = false;

    this.seekOffsetSec = 0;
    this.playbackStartedAt = 0;
    this.pausedAt = 0;
    this.totalPausedMs = 0;

    this.nowPlayingMessage = null;
    this.idleTimer = null;

    this.bindPlayerEvents();
  }

  bindPlayerEvents() {
    this.player.on(AudioPlayerStatus.Playing, () => {
      if (this.current) {
        console.log(`[music:${this.guildId}] Playing: ${this.current.title}`);
      }
    });

    this.player.on(AudioPlayerStatus.Idle, async () => {
      if (this.isDestroyed || this.isReplacingStream) return;
      const playedMs = this.currentResource?.playbackDuration ?? null;
      const failedTrack = this.current;
      this.cleanupActiveProcesses();

      if (failedTrack && playedMs === 0) {
        console.warn(
          `[music:${this.guildId}] Stream ended with 0ms played for "${failedTrack.title}": ${this.lastStreamError || 'unknown error'}`
        );
        await this.textChannel
          .send({
            embeds: [
              errorEmbed(
                'Audio Stream Empty',
                `Could not stream **${failedTrack.title}** (${this.lastStreamError ? this.lastStreamError.slice(-180) : 'Source produced no audio'}).`
              ),
            ],
          })
          .catch(() => {});
      }

      await this.handleTrackEnd();
    });

    this.player.on('error', async (err) => {
      console.error(`[music:${this.guildId}] AudioPlayer error:`, err.message);
      if (this.isDestroyed || this.isReplacingStream) return;
      this.cleanupActiveProcesses();
      await this.textChannel
        .send({ embeds: [errorEmbed('Playback Error', `Skipped **${this.current?.title || 'track'}**: ${err.message}`)] })
        .catch(() => {});
      await this.handleTrackEnd();
    });
  }

  async connect(voiceChannel) {
    this.voiceChannel = voiceChannel || this.voiceChannel;

    if (
      this.connection &&
      this.connection.state.status !== VoiceConnectionStatus.Destroyed &&
      this.connection.joinConfig.channelId === this.voiceChannel.id
    ) {
      return this.connection;
    }

    if (this.connection && this.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      this.connection.destroy();
    }

    this.connection = joinVoiceChannel({
      channelId: this.voiceChannel.id,
      guildId: this.guildId,
      adapterCreator: this.voiceChannel.guild.voiceAdapterCreator,
      selfDeaf: true,
    });

    this.connection.on('error', (err) => {
      console.error(`[voice:${this.guildId}] Connection error:`, err.message);
    });

    this.connection.on('stateChange', async (_, newState) => {
      if (newState.status === VoiceConnectionStatus.Disconnected) {
        try {
          await Promise.race([
            entersState(this.connection, VoiceConnectionStatus.Signalling, 5000),
            entersState(this.connection, VoiceConnectionStatus.Connecting, 5000),
          ]);
        } catch {
          this.destroy();
        }
      } else if (newState.status === VoiceConnectionStatus.Destroyed) {
        if (!this.isDestroyed) this.destroy();
      }
    });

    await entersState(this.connection, VoiceConnectionStatus.Ready, 20_000);
    this.connection.subscribe(this.player);

    if (this.voiceChannel.type === ChannelType.GuildStageVoice) {
      await this.voiceChannel.guild.members.me?.voice?.setSuppressed(false).catch(() => {});
    }

    return this.connection;
  }

  getElapsedSeconds() {
    if (!this.current) return 0;
    if (!this.playbackStartedAt) return this.seekOffsetSec;
    const now = this.pausedAt || Date.now();
    const activeMs = Math.max(0, now - this.playbackStartedAt - this.totalPausedMs);
    const total = this.seekOffsetSec + Math.floor(activeMs / 1000);
    if (this.current.durationSec > 0) {
      return Math.min(this.current.durationSec, total);
    }
    return total;
  }

  isPaused() {
    return this.player.state.status === AudioPlayerStatus.Paused || this.player.state.status === AudioPlayerStatus.AutoPaused;
  }

  clearIdleTimer() {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  scheduleIdleLeave() {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      if (!this.current && this.tracks.length === 0 && !this.isDestroyed) {
        this.textChannel
          .send({ embeds: [musicEmbed('Disconnected', 'Left the voice channel due to inactivity.')] })
          .catch(() => {});
        this.destroy();
      }
    }, config.autoLeaveSeconds * 1000);
  }

  cleanupActiveProcesses() {
    for (const child of this.activeChildren) {
      try {
        if (!child.killed) {
          child.kill('SIGKILL');
        }
      } catch {
        // Ignore already-dead child processes
      }
    }
    this.activeChildren = [];
  }

  async resolveSpotifyTrackIfNeeded(track) {
    if (track.streamPageUrl) return track;
    if (track.source === 'spotify' && track.searchQuery) {
      const yt = await searchYouTube(track.searchQuery);
      if (!yt) {
        throw new Error(`No YouTube audio match found for "${track.title}"`);
      }
      track.streamPageUrl = yt.url;
      if (!track.durationSec && yt.durationSec) track.durationSec = yt.durationSec;
      if (!track.thumbnail && yt.thumbnail) track.thumbnail = yt.thumbnail;
      return track;
    }
    track.streamPageUrl = track.url;
    return track;
  }

  async createAudioStreamForTrack(track, seekSec = 0) {
    await this.resolveSpotifyTrackIfNeeded(track);
    const filter = getFilter(this.filterKey);
    const ffmpegArgs = [];
    this.lastStreamError = null;

    if (track.isDirectMedia) {
      ffmpegArgs.push('-reconnect', '1', '-reconnect_delay_max', '5');
      if (!track.streamPageUrl.includes('.m3u8')) {
        ffmpegArgs.push('-reconnect_streamed', '1');
      }
      if (seekSec > 0) ffmpegArgs.push('-ss', String(seekSec));
      ffmpegArgs.push('-i', track.streamPageUrl);
    } else {
      let direct = null;
      let primaryErr = null;
      try {
        direct = await extractDirectMedia(track.streamPageUrl);
        if (!track.durationSec && direct.durationSec) {
          track.durationSec = direct.durationSec;
        }
      } catch (err) {
        primaryErr = err;
        direct = null;
        console.warn(`[music:${this.guildId}] Primary stream extraction failed for "${track.title}": ${err.message}`);
      }

      if ((!direct || !direct.mediaUrl) && (track.source === 'youtube' || track.source === 'spotify')) {
        try {
          const fallbackQuery = `${track.author && track.author !== 'YouTube' ? track.author : ''} ${track.title}`.trim();
          const sc = await extractSoundCloudFallback(fallbackQuery, track.durationSec || 0);
          if (sc && sc.mediaUrl) {
            direct = sc;
            if (!track.durationSec && sc.durationSec) track.durationSec = sc.durationSec;
            console.log(`[music:${this.guildId}] Using SoundCloud fallback stream: ${sc.title}`);
          }
        } catch (scErr) {
          console.warn(`[music:${this.guildId}] SoundCloud fallback failed:`, scErr.message);
        }
      }

      if (direct && direct.mediaUrl) {
        ffmpegArgs.push('-reconnect', '1', '-reconnect_delay_max', '5');
        if (direct.protocol !== 'm3u8_native' && !direct.mediaUrl.includes('.m3u8')) {
          ffmpegArgs.push('-reconnect_streamed', '1');
        }
        if (direct.httpHeaders && typeof direct.httpHeaders === 'object') {
          const headerLines = Object.entries(direct.httpHeaders)
            .map(([k, v]) => `${k}: ${v}`)
            .join('\r\n');
          if (headerLines) {
            ffmpegArgs.push('-headers', `${headerLines}\r\n`);
          }
        }
        if (seekSec > 0) ffmpegArgs.push('-ss', String(seekSec));
        ffmpegArgs.push('-i', direct.mediaUrl);
      } else {
        if (primaryErr && track.source === 'youtube') {
          throw new Error('YouTube blocked stream extraction on this host IP and no SoundCloud fallback matched.');
        }
        // Fallback: pipe yt-dlp output directly into ffmpeg
        const ytdlpProc = spawnYtDlpStream(track.streamPageUrl);
        ytdlpProc.stderr.on('data', (chunk) => {
          this.lastStreamError = `${this.lastStreamError || ''}${chunk.toString()}`.slice(-400);
        });
        this.activeChildren.push(ytdlpProc);
        ffmpegArgs.push('-i', 'pipe:0');
        if (seekSec > 0) ffmpegArgs.push('-ss', String(seekSec));
        if (filter.ffmpeg) ffmpegArgs.push('-af', filter.ffmpeg);
        ffmpegArgs.push('-vn', '-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1');

        const ffmpegProc = spawn(resolveFfmpegBinary(), ffmpegArgs, {
          stdio: ['pipe', 'pipe', 'pipe'],
          windowsHide: true,
        });
        ffmpegProc.stdin.on('error', () => {});
        ffmpegProc.stdout.on('error', () => {});
        ffmpegProc.stderr.on('data', (chunk) => {
          this.lastStreamError = `${this.lastStreamError || ''}${chunk.toString()}`.slice(-400);
        });
        ffmpegProc.stderr.on('error', () => {});
        ytdlpProc.stdout.pipe(ffmpegProc.stdin);
        this.activeChildren.push(ffmpegProc);

        return createAudioResource(ffmpegProc.stdout, {
          inputType: StreamType.Raw,
          inlineVolume: true,
        });
      }
    }

    if (filter.ffmpeg) {
      ffmpegArgs.push('-af', filter.ffmpeg);
    }
    ffmpegArgs.push('-vn', '-f', 's16le', '-ar', '48000', '-ac', '2', 'pipe:1');

    const ffmpegProc = spawn(resolveFfmpegBinary(), ffmpegArgs, {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    ffmpegProc.stdout.on('error', () => {});
    ffmpegProc.stderr.on('data', (chunk) => {
      this.lastStreamError = `${this.lastStreamError || ''}${chunk.toString()}`.slice(-400);
    });
    ffmpegProc.stderr.on('error', () => {});
    this.activeChildren.push(ffmpegProc);

    return createAudioResource(ffmpegProc.stdout, {
      inputType: StreamType.Raw,
      inlineVolume: true,
    });
  }

  async startTrack(track, seekSec = 0, { updateMessage = true } = {}) {
    this.clearIdleTimer();
    this.isReplacingStream = true;
    this.cleanupActiveProcesses();

    try {
      this.current = track;
      const resource = await this.createAudioStreamForTrack(track, seekSec);
      this.currentResource = resource;
      if (resource.volume) {
        resource.volume.setVolume(this.volume / 100);
      }

      this.seekOffsetSec = seekSec;
      this.playbackStartedAt = Date.now();
      this.pausedAt = 0;
      this.totalPausedMs = 0;

      this.player.play(resource);
      if (updateMessage) {
        await this.sendOrUpdateNowPlaying();
      }
    } finally {
      this.isReplacingStream = false;
    }
  }

  async enqueue(tracks, { textChannel } = {}) {
    if (textChannel) this.textChannel = textChannel;
    this.clearIdleTimer();
    this.tracks.push(...tracks);
    if (!this.current) {
      await this.playNext();
    } else {
      await this.refreshNowPlayingCard();
    }
  }

  async playNext() {
    if (this.tracks.length === 0) {
      this.current = null;
      this.currentResource = null;
      await this.disableNowPlayingControls();
      this.scheduleIdleLeave();
      return null;
    }

    const next = this.tracks.shift();
    try {
      await this.startTrack(next, 0, { updateMessage: true });
      return next;
    } catch (err) {
      await this.textChannel
        .send({ embeds: [errorEmbed('Track Failed', `Could not play **${next.title}**: ${err.message}`)] })
        .catch(() => {});
      return this.playNext();
    }
  }

  async handleTrackEnd() {
    const finished = this.current;
    if (finished) {
      if (this.loopMode === 'track') {
        this.tracks.unshift(finished);
      } else if (this.loopMode === 'queue') {
        this.tracks.push(finished);
      }
    }
    await this.playNext();
  }

  async skip() {
    if (!this.current) return null;
    const skipped = this.current;
    this.isReplacingStream = true;
    this.cleanupActiveProcesses();
    this.player.stop(true);
    this.isReplacingStream = false;
    await this.handleTrackEnd();
    return skipped;
  }

  pause() {
    if (!this.current || this.isPaused()) return false;
    const ok = this.player.pause();
    if (ok) {
      this.pausedAt = Date.now();
    }
    return ok;
  }

  resume() {
    if (!this.current || !this.isPaused()) return false;
    const ok = this.player.unpause();
    if (ok && this.pausedAt) {
      this.totalPausedMs += Date.now() - this.pausedAt;
      this.pausedAt = 0;
    }
    return ok;
  }

  setVolume(vol) {
    const clamped = Math.max(1, Math.min(150, Math.round(vol)));
    this.volume = clamped;
    if (this.currentResource?.volume) {
      this.currentResource.volume.setVolume(clamped / 100);
    }
    return clamped;
  }

  cycleLoop() {
    const order = ['off', 'track', 'queue'];
    const idx = order.indexOf(this.loopMode);
    this.loopMode = order[(idx + 1) % order.length];
    return this.loopMode;
  }

  shuffle() {
    for (let i = this.tracks.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [this.tracks[i], this.tracks[j]] = [this.tracks[j], this.tracks[i]];
    }
    return this.tracks.length;
  }

  async seek(targetSec) {
    if (!this.current) throw new Error('Nothing is currently playing.');
    if (this.current.durationSec > 0 && targetSec >= this.current.durationSec) {
      await this.skip();
      return targetSec;
    }
    const wasPaused = this.isPaused();
    await this.startTrack(this.current, Math.max(0, targetSec), { updateMessage: false });
    if (wasPaused) this.pause();
    await this.refreshNowPlayingCard();
    return Math.max(0, targetSec);
  }

  async setFilter(filterKey) {
    if (!AUDIO_FILTERS[filterKey]) {
      throw new Error(`Unknown audio filter: ${filterKey}`);
    }
    this.filterKey = filterKey;
    if (!this.current) return;

    const elapsed = this.getElapsedSeconds();
    const wasPaused = this.isPaused();
    await this.startTrack(this.current, elapsed, { updateMessage: false });
    if (wasPaused) this.pause();
    await this.refreshNowPlayingCard();
  }

  async stop() {
    this.tracks = [];
    this.current = null;
    this.currentResource = null;
    this.isReplacingStream = true;
    this.cleanupActiveProcesses();
    this.player.stop(true);
    this.isReplacingStream = false;
    await this.disableNowPlayingControls();
    this.scheduleIdleLeave();
  }

  destroy() {
    if (this.isDestroyed) return;
    this.isDestroyed = true;
    this.clearIdleTimer();
    this.tracks = [];
    this.current = null;
    this.isReplacingStream = true;
    this.cleanupActiveProcesses();
    try {
      this.player.stop(true);
    } catch {
      // Ignore
    }
    if (this.connection && this.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      try {
        this.connection.destroy();
      } catch {
        // Ignore
      }
    }
    this.disableNowPlayingControls().catch(() => {});
    this.manager.queues.delete(this.guildId);
  }

  buildNowPlayingPayload({ disabled = false } = {}) {
    if (!this.current) {
      return {
        embeds: [musicEmbed('Playback Stopped', 'The queue has ended.')],
        components: [],
      };
    }

    const elapsed = this.getElapsedSeconds();
    const total = this.current.durationSec || 0;
    const bar = buildProgressBar(elapsed, total);
    const timeLabel = total > 0 ? `${formatTrackTime(elapsed)} / ${formatTrackTime(total)}` : `${formatTrackTime(elapsed)} / LIVE`;
    const filter = getFilter(this.filterKey);
    const paused = this.isPaused();

    const loopLabels = { off: 'Off', track: '🔂 Track', queue: '🔁 Queue' };
    const upNext = this.tracks[0] ? truncate(`${this.tracks[0].title} (${this.tracks[0].author})`, 80) : 'Nothing queued';

    const embed = musicEmbed(
      paused ? '⏸️ Now Playing (Paused)' : '🎶 Now Playing',
      `[${this.current.title}](${this.current.url})`
    )
      .addFields(
        { name: 'Artist / Channel', value: this.current.author || 'Unknown', inline: true },
        { name: 'Requested By', value: this.current.requestedBy ? `<@${this.current.requestedBy.id}>` : 'Unknown', inline: true },
        { name: 'Voice Channel', value: `<#${this.voiceChannel.id}>`, inline: true },
        { name: 'Progress', value: `\`${timeLabel}\`\n${bar}`, inline: false },
        { name: 'Volume', value: `${this.volume}%`, inline: true },
        { name: 'Loop', value: loopLabels[this.loopMode], inline: true },
        { name: 'Filter', value: `${filter.emoji} ${filter.label}`, inline: true },
        { name: `Up Next (${this.tracks.length} queued)`, value: upNext, inline: false }
      );

    if (this.current.thumbnail) {
      embed.setThumbnail(this.current.thumbnail);
    }

    const row1 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('music:pause_resume')
        .setLabel(paused ? 'Resume' : 'Pause')
        .setEmoji(paused ? '▶️' : '⏸️')
        .setStyle(paused ? ButtonStyle.Success : ButtonStyle.Secondary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('music:skip')
        .setLabel('Skip')
        .setEmoji('⏭️')
        .setStyle(ButtonStyle.Primary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('music:stop')
        .setLabel('Stop')
        .setEmoji('⏹️')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('music:loop')
        .setLabel(`Loop: ${this.loopMode.toUpperCase()}`)
        .setEmoji('🔁')
        .setStyle(this.loopMode === 'off' ? ButtonStyle.Secondary : ButtonStyle.Success)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('music:shuffle')
        .setLabel('Shuffle')
        .setEmoji('🔀')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled || this.tracks.length < 2)
    );

    const row2 = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('music:vol_down')
        .setLabel('Vol -10%')
        .setEmoji('🔉')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('music:vol_up')
        .setLabel('Vol +10%')
        .setEmoji('🔊')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled),
      new ButtonBuilder()
        .setCustomId('music:queue')
        .setLabel(`Queue (${this.tracks.length})`)
        .setEmoji('📜')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled)
    );

    const filterMenu = new StringSelectMenuBuilder()
      .setCustomId('music:filter')
      .setPlaceholder(`Audio Filter: ${filter.label}`)
      .setDisabled(disabled)
      .addOptions(
        Object.values(AUDIO_FILTERS).map((f) => ({
          label: f.label,
          value: f.key,
          emoji: f.emoji,
          description: f.description,
          default: f.key === this.filterKey,
        }))
      );

    const row3 = new ActionRowBuilder().addComponents(filterMenu);

    return { embeds: [embed], components: [row1, row2, row3] };
  }

  async sendOrUpdateNowPlaying() {
    await this.disableNowPlayingControls();
    const payload = this.buildNowPlayingPayload({ disabled: false });
    this.nowPlayingMessage = await this.textChannel.send(payload).catch(() => null);
    return this.nowPlayingMessage;
  }

  async refreshNowPlayingCard() {
    if (!this.nowPlayingMessage || !this.current) return;
    await this.nowPlayingMessage.edit(this.buildNowPlayingPayload({ disabled: false })).catch(() => {});
  }

  async disableNowPlayingControls() {
    if (!this.nowPlayingMessage) return;
    const msg = this.nowPlayingMessage;
    this.nowPlayingMessage = null;
    try {
      const existingEmbed = msg.embeds?.[0];
      if (existingEmbed) {
        await msg.edit({ embeds: [existingEmbed], components: [] }).catch(() => {});
      }
    } catch {
      // Ignore deleted message
    }
  }
}

module.exports = { GuildQueue };
