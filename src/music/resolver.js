const ytSearch = require('yt-search');
const { extractInfo } = require('./ytdlp');
const { parseSpotifyUrl, resolveSpotify } = require('./spotify');

const DIRECT_AUDIO_EXT_REGEX = /\.(mp3|ogg|opus|wav|flac|aac|m4a|m3u8)(\?.*)?$/i;

function isHttpUrl(input) {
  return /^https?:\/\/\S+$/i.test(input.trim());
}

function normalizeYtDlpEntry(entry, fallbackUrl = null) {
  const webpageUrl =
    entry.webpage_url ||
    entry.url ||
    (entry.id && (!entry.ie_key || entry.ie_key === 'Youtube')
      ? `https://www.youtube.com/watch?v=${entry.id}`
      : fallbackUrl);

  const thumb =
    entry.thumbnail ||
    (Array.isArray(entry.thumbnails) && entry.thumbnails.length > 0
      ? entry.thumbnails[entry.thumbnails.length - 1].url
      : null);

  return {
    title: entry.title || 'Unknown Title',
    author: entry.uploader || entry.channel || entry.artist || 'Unknown Artist',
    durationSec: Number.isFinite(entry.duration) ? Math.floor(entry.duration) : 0,
    url: webpageUrl,
    streamPageUrl: webpageUrl,
    thumbnail: thumb,
    source: entry.extractor_key?.toLowerCase() || (webpageUrl?.includes('soundcloud') ? 'soundcloud' : 'youtube'),
    isDirectMedia: false,
  };
}

async function searchYouTube(query) {
  const res = await ytSearch(query);
  const video = res?.videos?.[0];
  if (!video) return null;

  return {
    title: video.title,
    author: video.author?.name || 'YouTube',
    durationSec: Number.isFinite(video.seconds) ? video.seconds : 0,
    url: video.url,
    streamPageUrl: video.url,
    thumbnail: video.thumbnail || video.image || null,
    source: 'youtube',
    isDirectMedia: false,
  };
}

/**
 * Resolves a search query or URL (YouTube, Spotify, SoundCloud, or direct audio URL)
 * into { playlistTitle: string|null, tracks: Array<Track> }.
 */
async function resolveQuery(input, requestedByUser) {
  const query = input.trim();
  if (!query) throw new Error('Please provide a song name or URL.');

  const attachRequester = (tracks) =>
    tracks.map((t) => ({
      ...t,
      requestedBy: requestedByUser
        ? { id: requestedByUser.id, tag: requestedByUser.tag || requestedByUser.username }
        : null,
    }));

  // 1. Spotify URL
  if (parseSpotifyUrl(query)) {
    const sp = await resolveSpotify(query);
    if (!sp || sp.tracks.length === 0) {
      throw new Error('No playable tracks found in that Spotify link.');
    }
    return {
      playlistTitle: sp.playlistTitle,
      tracks: attachRequester(sp.tracks),
    };
  }

  // 2. Direct audio URL (.mp3, .ogg, .flac, .m3u8, etc.)
  if (isHttpUrl(query) && DIRECT_AUDIO_EXT_REGEX.test(query)) {
    const fileName = decodeURIComponent(query.split('/').pop().split('?')[0] || 'Direct Audio Stream');
    return {
      playlistTitle: null,
      tracks: attachRequester([
        {
          title: fileName,
          author: 'Direct URL',
          durationSec: 0,
          url: query,
          streamPageUrl: query,
          thumbnail: null,
          source: 'direct',
          isDirectMedia: true,
        },
      ]),
    };
  }

  // 3. YouTube / SoundCloud / yt-dlp supported URL
  if (isHttpUrl(query)) {
    try {
      const info = await extractInfo(query);
      if (info && Array.isArray(info.entries) && info.entries.length > 0) {
        const tracks = info.entries
          .filter((e) => e && (e.id || e.url || e.webpage_url))
          .slice(0, 100)
          .map((e) => normalizeYtDlpEntry(e, query));
        if (tracks.length === 0) {
          throw new Error('That playlist contains no playable tracks.');
        }
        return {
          playlistTitle: info.title || 'Playlist',
          tracks: attachRequester(tracks),
        };
      }

      if (info && (info.title || info.url || info.webpage_url)) {
        return {
          playlistTitle: null,
          tracks: attachRequester([normalizeYtDlpEntry(info, query)]),
        };
      }
    } catch (err) {
      // Fallback for single YouTube video URLs when YouTube blocks yt-dlp metadata extraction on host IP
      if (/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)/i.test(query)) {
        try {
          const oembed = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(query)}&format=json`);
          if (oembed.ok) {
            const meta = await oembed.json();
            return {
              playlistTitle: null,
              tracks: attachRequester([
                {
                  title: meta.title || 'YouTube Track',
                  author: meta.author_name || 'YouTube',
                  durationSec: 0,
                  url: query,
                  streamPageUrl: query,
                  thumbnail: meta.thumbnail_url || null,
                  source: 'youtube',
                  isDirectMedia: false,
                },
              ]),
            };
          }
        } catch {
          // Fall through to original error
        }
      }
      throw err;
    }

    throw new Error('Could not extract media from that URL.');
  }

  // 4. Plain text search via yt-search
  const found = await searchYouTube(query);
  if (!found) {
    throw new Error(`No YouTube results found for "${query}".`);
  }
  return {
    playlistTitle: null,
    tracks: attachRequester([found]),
  };
}

module.exports = {
  resolveQuery,
  searchYouTube,
};
