const fs = require('node:fs');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { getLocalBinaryPath, findInPath } = require('../../scripts/setup-ytdlp');

const execFileAsync = promisify(execFile);

let cachedBinaryPath = null;

function resolveYtDlpBinary() {
  if (cachedBinaryPath && fs.existsSync(cachedBinaryPath)) {
    return cachedBinaryPath;
  }
  const local = getLocalBinaryPath();
  if (fs.existsSync(local)) {
    cachedBinaryPath = local;
    return local;
  }
  const inPath = findInPath();
  if (inPath) {
    cachedBinaryPath = inPath;
    return inPath;
  }
  throw new Error('yt-dlp binary not found. Run `npm run setup` to download it.');
}

async function extractInfo(url) {
  const bin = resolveYtDlpBinary();
  const args = [
    '--dump-single-json',
    '--flat-playlist',
    '--no-warnings',
    '--no-check-certificates',
    url,
  ];
  const { stdout } = await execFileAsync(bin, args, {
    maxBuffer: 25 * 1024 * 1024,
    timeout: 30000,
    windowsHide: true,
  });
  return JSON.parse(stdout);
}

async function extractDirectMedia(pageUrl) {
  const bin = resolveYtDlpBinary();
  const args = [
    '--dump-single-json',
    '--no-playlist',
    '--no-warnings',
    '--no-check-certificates',
    '-f',
    'bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio/best',
    pageUrl,
  ];
  const { stdout } = await execFileAsync(bin, args, {
    maxBuffer: 10 * 1024 * 1024,
    timeout: 25000,
    windowsHide: true,
  });
  const info = JSON.parse(stdout);
  return {
    mediaUrl: info.url || null,
    httpHeaders: info.http_headers || null,
    durationSec: Number.isFinite(info.duration) ? Math.floor(info.duration) : null,
  };
}

function spawnYtDlpStream(pageUrl) {
  const bin = resolveYtDlpBinary();
  const proc = spawn(
    bin,
    [
      '-f',
      'bestaudio/best',
      '--no-playlist',
      '--no-warnings',
      '--no-check-certificates',
      '-q',
      '-o',
      '-',
      pageUrl,
    ],
    {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    }
  );
  proc.stdout.on('error', () => {});
  proc.stderr.on('error', () => {});
  return proc;
}

module.exports = {
  resolveYtDlpBinary,
  extractInfo,
  extractDirectMedia,
  spawnYtDlpStream,
};
