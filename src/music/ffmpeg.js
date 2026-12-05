const fs = require('node:fs');
const { execFileSync } = require('node:child_process');

let cachedFfmpegPath = null;

function resolveFfmpegBinary() {
  if (cachedFfmpegPath) return cachedFfmpegPath;

  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['ffmpeg'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    }).trim();
    const first = out.split(/\r?\n/)[0]?.trim();
    if (first && fs.existsSync(first)) {
      cachedFfmpegPath = first;
      return first;
    }
  } catch {
    // System ffmpeg not on PATH; fall back to ffmpeg-static
  }

  try {
    const staticPath = require('ffmpeg-static');
    if (staticPath && fs.existsSync(staticPath)) {
      cachedFfmpegPath = staticPath;
      return staticPath;
    }
  } catch {
    // ffmpeg-static unavailable
  }

  cachedFfmpegPath = 'ffmpeg';
  return cachedFfmpegPath;
}

module.exports = { resolveFfmpegBinary };
