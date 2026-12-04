const config = require('../config');

const SPOTIFY_URL_REGEX = /^https?:\/\/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist)\/([A-Za-z0-9]+)/i;

let cachedToken = null;
let cachedTokenExpiresAt = 0;

function parseSpotifyUrl(url) {
  if (!url || typeof url !== 'string') return null;
  const match = url.trim().match(SPOTIFY_URL_REGEX);
  if (!match) return null;
  return { type: match[1].toLowerCase(), id: match[2] };
}

async function getSpotifyApiToken() {
  if (!config.spotifyClientId || !config.spotifyClientSecret) return null;
  if (cachedToken && Date.now() < cachedTokenExpiresAt - 15_000) {
    return cachedToken;
  }

  const creds = Buffer.from(`${config.spotifyClientId}:${config.spotifyClientSecret}`).toString('base64');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  if (!res.ok) return null;
  const data = await res.json();
  cachedToken = data.access_token;
  cachedTokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
  return cachedToken;
}

async function resolveViaSpotifyApi(type, id, token) {
  const headers = { Authorization: `Bearer ${token}` };
  if (type === 'track') {
    const res = await fetch(`https://api.spotify.com/v1/tracks/${id}`, { headers });
    if (!res.ok) throw new Error(`Spotify API error (${res.status})`);
    const t = await res.json();
    const artist = t.artists?.map((a) => a.name).join(', ') || 'Unknown Artist';
    return {
      playlistTitle: null,
      tracks: [
        {
          title: t.name,
          author: artist,
          durationSec: Math.floor((t.duration_ms || 0) / 1000),
          url: t.external_urls?.spotify || `https://open.spotify.com/track/${id}`,
          thumbnail: t.album?.images?.[0]?.url || null,
          source: 'spotify',
          searchQuery: `${artist} - ${t.name} audio`,
        },
      ],
    };
  }

  if (type === 'album') {
    const res = await fetch(`https://api.spotify.com/v1/albums/${id}`, { headers });
    if (!res.ok) throw new Error(`Spotify API error (${res.status})`);
    const album = await res.json();
    const cover = album.images?.[0]?.url || null;
    const tracks = (album.tracks?.items || []).map((t) => {
      const artist = t.artists?.map((a) => a.name).join(', ') || 'Unknown Artist';
      return {
        title: t.name,
        author: artist,
        durationSec: Math.floor((t.duration_ms || 0) / 1000),
        url: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id}`,
        thumbnail: cover,
        source: 'spotify',
        searchQuery: `${artist} - ${t.name} audio`,
      };
    });
    return { playlistTitle: album.name, tracks };
  }

  if (type === 'playlist') {
    const res = await fetch(`https://api.spotify.com/v1/playlists/${id}?fields=name,images,tracks.items(track(id,name,duration_ms,external_urls,artists,album.images))`, {
      headers,
    });
    if (!res.ok) throw new Error(`Spotify API error (${res.status})`);
    const pl = await res.json();
    const tracks = [];
    for (const item of pl.tracks?.items || []) {
      const t = item.track;
      if (!t || !t.name) continue;
      const artist = t.artists?.map((a) => a.name).join(', ') || 'Unknown Artist';
      tracks.push({
        title: t.name,
        author: artist,
        durationSec: Math.floor((t.duration_ms || 0) / 1000),
        url: t.external_urls?.spotify || `https://open.spotify.com/track/${t.id || id}`,
        thumbnail: t.album?.images?.[0]?.url || pl.images?.[0]?.url || null,
        source: 'spotify',
        searchQuery: `${artist} - ${t.name} audio`,
      });
    }
    return { playlistTitle: pl.name, tracks };
  }

  throw new Error(`Unsupported Spotify type: ${type}`);
}

function extractNextDataEntity(html) {
  const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/i);
  if (!match) return null;
  const parsed = JSON.parse(match[1]);
  return parsed?.props?.pageProps?.state?.data?.entity || null;
}

async function resolveViaEmbed(type, id) {
  const embedUrl = `https://open.spotify.com/embed/${type}/${id}`;
  const res = await fetch(embedUrl, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0.0.0 Safari/537.36',
    },
  });

  if (res.ok) {
    const html = await res.text();
    const entity = extractNextDataEntity(html);
    if (entity) {
      const cover = entity.visualIdentity?.image?.[0]?.url || entity.coverArt?.sources?.[0]?.url || null;
      if (entity.type === 'track' || type === 'track') {
        const artist = entity.artists?.map((a) => a.name).join(', ') || entity.subtitle || 'Unknown Artist';
        const title = entity.name || entity.title || 'Spotify Track';
        return {
          playlistTitle: null,
          tracks: [
            {
              title,
              author: artist,
              durationSec: Math.floor((entity.duration || 0) / 1000),
              url: `https://open.spotify.com/track/${id}`,
              thumbnail: cover,
              source: 'spotify',
              searchQuery: `${artist} - ${title} audio`,
            },
          ],
        };
      }

      if (Array.isArray(entity.trackList) && entity.trackList.length > 0) {
        const tracks = entity.trackList.map((item) => {
          const artist = item.subtitle || 'Unknown Artist';
          const title = item.title || 'Spotify Track';
          const itemId = item.uri ? item.uri.split(':').pop() : id;
          return {
            title,
            author: artist,
            durationSec: Math.floor((item.duration || 0) / 1000),
            url: `https://open.spotify.com/track/${itemId}`,
            thumbnail: cover,
            source: 'spotify',
            searchQuery: `${artist} - ${title} audio`,
          };
        });
        return {
          playlistTitle: entity.name || entity.title || `Spotify ${type}`,
          tracks,
        };
      }
    }
  }

  // Fallback to Spotify oEmbed for single tracks
  const oembedRes = await fetch(`https://open.spotify.com/oembed?url=https://open.spotify.com/${type}/${id}`);
  if (!oembedRes.ok) {
    throw new Error('Could not fetch Spotify metadata. Ensure the link is public.');
  }
  const oembed = await oembedRes.json();
  const title = oembed.title || 'Spotify Track';
  return {
    playlistTitle: null,
    tracks: [
      {
        title,
        author: 'Spotify',
        durationSec: 0,
        url: `https://open.spotify.com/${type}/${id}`,
        thumbnail: oembed.thumbnail_url || null,
        source: 'spotify',
        searchQuery: `${title} audio`,
      },
    ],
  };
}

async function resolveSpotify(url) {
  const parsed = parseSpotifyUrl(url);
  if (!parsed) return null;

  const token = await getSpotifyApiToken().catch(() => null);
  if (token) {
    try {
      return await resolveViaSpotifyApi(parsed.type, parsed.id, token);
    } catch {
      // Fallback to embed scraper
    }
  }
  return resolveViaEmbed(parsed.type, parsed.id);
}

module.exports = {
  parseSpotifyUrl,
  resolveSpotify,
};
