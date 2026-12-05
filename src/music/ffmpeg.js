const fs = require('node:fs');
const { execFile, execFileSync } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

let cachedFfmpegPath = null;

function findSystemFfmpeg() {
  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['ffmpeg'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    }).trim();
    const first = out.split(/\r?\n/)[0]?.trim();
    if (first && fs.existsSync(first)) {
      return first;
    }
  } catch {
    // System ffmpeg not on PATH
  }
  return null;
}

async function ensureFfmpeg() {
  const sysPath = findSystemFfmpeg();
  if (sysPath) {
    cachedFfmpegPath = sysPath;
    console.log(`[setup] Found system ffmpeg at ${sysPath}`);
    return sysPath;
  }

  let staticPath = null;
  try {
    staticPath = require('ffmpeg-static');
  } catch {
    staticPath = null;
  }

  if (staticPath && fs.existsSync(staticPath)) {
    cachedFfmpegPath = staticPath;
    console.log(`[setup] Found local ffmpeg-static at ${staticPath}`);
    return staticPath;
  }

  if (staticPath) {
    const installScript = require.resolve('ffmpeg-static/install.js');
    console.log('[setup] Downloading ffmpeg-static binary...');
    await execFileAsync(process.execPath, [installScript], {
      timeout: 120_000,
      windowsHide: true,
    });
    if (fs.existsSync(staticPath)) {
      if (process.platform !== 'win32') {
        fs.chmodSync(staticPath, 0o755);
      }
      cachedFfmpegPath = staticPath;
      console.log(`[setup] Downloaded ffmpeg-static binary to ${staticPath}`);
      return staticPath;
    }
  }

  throw new Error('Could not locate or install ffmpeg binary.');
}

function resolveFfmpegBinary() {
  if (cachedFfmpegPath && fs.existsSync(cachedFfmpegPath)) return cachedFfmpegPath;

  const sysPath = findSystemFfmpeg();
  if (sysPath) {
    cachedFfmpegPath = sysPath;
    return sysPath;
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

  return 'ffmpeg';
}

module.exports = { ensureFfmpeg, resolveFfmpegBinary };
