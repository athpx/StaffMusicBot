const fs = require('node:fs');
const path = require('node:path');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const config = require('../config');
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

function getCommonYtDlpArgs() {
  const args = [
    '--no-warnings',
    '--no-check-certificates',
    '--js-runtimes',
    'node',
  ];

  const envCookie = (process.env.YOUTUBE_COOKIES_PATH || '').trim();
  const defaultCookie = path.join(config.rootDir, 'cookies.txt');
  const cookiePath = envCookie || (fs.existsSync(defaultCookie) ? defaultCookie : '');
  if (cookiePath && fs.existsSync(cookiePath)) {
    args.push('--cookies', cookiePath);
  }

  return args;
}

async function extractInfo(url) {
  const bin = resolveYtDlpBinary();
  const args = [
    ...getCommonYtDlpArgs(),
    '--dump-single-json',
    '--flat-playlist',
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
    ...getCommonYtDlpArgs(),
    '--dump-single-json',
    '--no-playlist',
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
    protocol: info.protocol || null,
    httpHeaders: info.http_headers || null,
    durationSec: Number.isFinite(info.duration) ? Math.floor(info.duration) : null,
  };
}

async function extractSoundCloudFallback(searchQuery, targetDurationSec = 0) {
  if (!searchQuery) return null;
  const bin = resolveYtDlpBinary();
  const args = [
    ...getCommonYtDlpArgs(),
    '--dump-single-json',
    '-f',
    'bestaudio/best',
    `scsearch8:${searchQuery}`,
  ];
  const { stdout } = await execFileAsync(bin, args, {
    maxBuffer: 20 * 1024 * 1024,
    timeout: 30000,
    windowsHide: true,
  });
  const info = JSON.parse(stdout);
  const entries = (info.entries || []).filter((e) => e && e.url);
  if (entries.length === 0) return null;

  // Exclude 30-second SoundCloud Go+ preview snippets unless target itself is <= 40s
  const fullEntries =
    targetDurationSec > 0 && targetDurationSec <= 40
      ? entries
      : entries.filter((e) => !e.duration || e.duration > 40);

  const candidates = fullEntries.length > 0 ? fullEntries : entries;
  let picked = candidates[0];
  if (targetDurationSec > 40 && candidates.length > 1) {
    picked = [...candidates].sort(
      (a, b) => Math.abs((a.duration || 0) - targetDurationSec) - Math.abs((b.duration || 0) - targetDurationSec)
    )[0];
  }

  return {
    mediaUrl: picked.url,
    protocol: picked.protocol || null,
    httpHeaders: picked.http_headers || null,
    durationSec: Number.isFinite(picked.duration) ? Math.floor(picked.duration) : null,
    title: picked.title || searchQuery,
  };
}

function spawnYtDlpStream(pageUrl) {
  const bin = resolveYtDlpBinary();
  const proc = spawn(
    bin,
    [
      ...getCommonYtDlpArgs(),
      '-f',
      'bestaudio/best',
      '--no-playlist',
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
  getCommonYtDlpArgs,
  extractInfo,
  extractDirectMedia,
  extractSoundCloudFallback,
  spawnYtDlpStream,
};
