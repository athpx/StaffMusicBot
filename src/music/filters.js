const AUDIO_FILTERS = {
  off: {
    key: 'off',
    label: 'Normal (Off)',
    emoji: '🎵',
    description: 'Disable all audio effects',
    ffmpeg: null,
  },
  bassboost: {
    key: 'bassboost',
    label: 'Bassboost',
    emoji: '🔊',
    description: 'Boost low-end bass frequencies',
    ffmpeg: 'bass=g=10:f=110:w=0.6',
  },
  nightcore: {
    key: 'nightcore',
    label: 'Nightcore',
    emoji: '⚡',
    description: 'Higher pitch and faster tempo (1.25x)',
    ffmpeg: 'aresample=48000,asetrate=48000*1.25,aresample=48000',
  },
  vaporwave: {
    key: 'vaporwave',
    label: 'Vaporwave',
    emoji: '🌊',
    description: 'Lower pitch and slower tempo (0.8x)',
    ffmpeg: 'aresample=48000,asetrate=48000*0.8,aresample=48000',
  },
  '8d': {
    key: '8d',
    label: '8D Audio',
    emoji: '🎧',
    description: 'Rotating spatial stereo effect',
    ffmpeg: 'apulsator=hz=0.125',
  },
  karaoke: {
    key: 'karaoke',
    label: 'Karaoke',
    emoji: '🎤',
    description: 'Reduce center-channel vocals',
    ffmpeg: 'stereotools=mlev=0.03',
  },
  normalizer: {
    key: 'normalizer',
    label: 'Normalizer',
    emoji: '🎚️',
    description: 'Dynamic volume normalization',
    ffmpeg: 'dynaudnorm=f=200',
  },
};

const FILTER_CHOICES = Object.values(AUDIO_FILTERS).map((f) => ({
  name: `${f.emoji} ${f.label}`,
  value: f.key,
}));

function getFilter(key) {
  return AUDIO_FILTERS[key] || AUDIO_FILTERS.off;
}

module.exports = {
  AUDIO_FILTERS,
  FILTER_CHOICES,
  getFilter,
};
