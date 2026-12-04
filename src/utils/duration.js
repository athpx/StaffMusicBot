const UNIT_TO_MS = {
  s: 1000,
  sec: 1000,
  secs: 1000,
  second: 1000,
  seconds: 1000,
  m: 60_000,
  min: 60_000,
  mins: 60_000,
  minute: 60_000,
  minutes: 60_000,
  h: 3_600_000,
  hr: 3_600_000,
  hrs: 3_600_000,
  hour: 3_600_000,
  hours: 3_600_000,
  d: 86_400_000,
  day: 86_400_000,
  days: 86_400_000,
  w: 604_800_000,
  wk: 604_800_000,
  wks: 604_800_000,
  week: 604_800_000,
  weeks: 604_800_000,
};

/**
 * Parses durations like "10m", "2h30m", "7d", "45s" into milliseconds.
 * Returns null if invalid or <= 0.
 */
function parseDuration(input) {
  if (!input || typeof input !== 'string') return null;
  const cleaned = input.trim().toLowerCase();
  if (!cleaned) return null;

  if (/^\d+$/.test(cleaned)) {
    const secs = Number(cleaned);
    return secs > 0 ? secs * 1000 : null;
  }

  const regex = /(\d+)\s*([a-z]+)/g;
  let total = 0;
  let matchedChars = 0;
  let match;

  while ((match = regex.exec(cleaned)) !== null) {
    const value = Number(match[1]);
    const unit = match[2];
    const mult = UNIT_TO_MS[unit];
    if (!mult || !Number.isFinite(value)) return null;
    total += value * mult;
    matchedChars += match[0].length;
  }

  // Ensure no leftover invalid characters (ignoring spaces)
  const stripped = cleaned.replace(/\s+/g, '');
  const matchedNoSpace = cleaned.match(/(\d+)\s*([a-z]+)/g)?.join('').replace(/\s+/g, '') || '';
  if (matchedChars === 0 || stripped !== matchedNoSpace || total <= 0) {
    return null;
  }

  return total;
}

/**
 * Formats milliseconds into human readable text like "2d 4h 10m".
 */
function formatDuration(ms) {
  if (!ms || ms < 1000) return '0s';
  let remaining = Math.floor(ms / 1000);
  const days = Math.floor(remaining / 86400);
  remaining %= 86400;
  const hours = Math.floor(remaining / 3600);
  remaining %= 3600;
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;

  const parts = [];
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  if (seconds && parts.length < 3) parts.push(`${seconds}s`);
  return parts.join(' ') || '0s';
}

/**
 * Formats seconds into mm:ss or hh:mm:ss.
 */
function formatTrackTime(totalSeconds) {
  if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return '0:00';
  const sec = Math.floor(totalSeconds);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/**
 * Parses seek inputs like "1:30", "01:02:15", "90", or "1m30s" into seconds.
 * Returns null if invalid.
 */
function parseSeekTime(input) {
  if (typeof input === 'number' && Number.isFinite(input) && input >= 0) {
    return Math.floor(input);
  }
  if (!input || typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw) return null;

  if (/^\d+$/.test(raw)) {
    return Number(raw);
  }

  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(raw)) {
    const parts = raw.split(':').map(Number);
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
    if (parts.length === 2) {
      if (parts[1] >= 60) return null;
      return parts[0] * 60 + parts[1];
    }
    if (parts[1] >= 60 || parts[2] >= 60) return null;
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }

  const ms = parseDuration(raw);
  return ms !== null ? Math.floor(ms / 1000) : null;
}

module.exports = {
  parseDuration,
  formatDuration,
  formatTrackTime,
  parseSeekTime,
};
