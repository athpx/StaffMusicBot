const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { musicManager } = require('../../music/MusicManager');
const { resolveQuery } = require('../../music/resolver');
const { hasDjAccess } = require('../../utils/permissions');
const { errorEmbed, musicEmbed } = require('../../utils/embeds');
const { formatTrackTime } = require('../../utils/duration');

module.exports = {
  data: new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play a song or playlist from YouTube, Spotify, SoundCloud, or URL')
    .addStringOption((opt) =>
      opt.setName('query').setDescription('Song name, YouTube/Spotify/SoundCloud link, or direct audio URL').setRequired(true)
    ),

  async execute(interaction) {
    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({
        embeds: [errorEmbed('Join Voice Channel', 'You must be in a voice channel to play music.')],
        flags: MessageFlags.Ephemeral,
      });
    }

    if (!hasDjAccess(interaction.member)) {
      return interaction.reply({
        embeds: [errorEmbed('DJ Required', 'You need the configured DJ or Staff role to queue music.')],
        flags: MessageFlags.Ephemeral,
      });
    }

    const perms = voiceChannel.permissionsFor(interaction.guild.members.me);
    if (!perms || !perms.has([PermissionFlagsBits.Connect, PermissionFlagsBits.Speak])) {
      return interaction.reply({
        embeds: [errorEmbed('Missing Voice Permissions', `I need **Connect** and **Speak** permissions in <#${voiceChannel.id}>.`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    const existingQueue = musicManager.getQueue(interaction.guild.id);
    if (existingQueue && existingQueue.voiceChannel.id !== voiceChannel.id && existingQueue.current) {
      return interaction.reply({
        embeds: [errorEmbed('Different Voice Channel', `I am already playing music in <#${existingQueue.voiceChannel.id}>.`)],
        flags: MessageFlags.Ephemeral,
      });
    }

    const query = interaction.options.getString('query', true);
    await interaction.deferReply();

    try {
      const resolved = await resolveQuery(query, interaction.user);
      const queue = musicManager.getOrCreateQueue({
        guildId: interaction.guild.id,
        textChannel: interaction.channel,
        voiceChannel,
      });

      await queue.connect(voiceChannel);
      const wasIdle = !queue.current;
      await queue.enqueue(resolved.tracks, { textChannel: interaction.channel });

      if (resolved.playlistTitle) {
        return interaction.editReply({
          embeds: [
            musicEmbed(
              'Playlist Queued',
              `Added **${resolved.tracks.length}** tracks from **${resolved.playlistTitle}** to the queue.`
            ),
          ],
        });
      }

      const first = resolved.tracks[0];
      return interaction.editReply({
        embeds: [
          musicEmbed(
            wasIdle ? 'Starting Playback' : 'Added to Queue',
            `[${first.title}](${first.url})\n**Artist:** ${first.author} • **Duration:** \`${
              first.durationSec > 0 ? formatTrackTime(first.durationSec) : 'LIVE'
            }\`${wasIdle ? '' : `\n**Position:** #${queue.tracks.length}`}`
          ).setThumbnail(first.thumbnail || null),
        ],
      });
    } catch (err) {
      return interaction.editReply({
        embeds: [errorEmbed('Failed to Play', err.message || 'Could not load that track.')],
      });
    }
  },
};
