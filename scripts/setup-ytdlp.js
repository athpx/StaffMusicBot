const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { Readable } = require('node:stream');
const { finished } = require('node:stream/promises');

const ROOT_DIR = path.resolve(__dirname, '..');
const BIN_DIR = path.join(ROOT_DIR, 'bin');

function getBinaryName() {
  return process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp';
}

function getLocalBinaryPath() {
  return path.join(BIN_DIR, getBinaryName());
}

function getDownloadUrl() {
  if (process.platform === 'win32') {
    return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe';
  }
  if (process.platform === 'darwin') {
    return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_macos';
  }
  if (process.platform === 'linux') {
    if (process.arch === 'arm64') {
      return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux_aarch64';
    }
    return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux';
  }
  return 'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp';
}

function verifyBinary(binPath) {
  const version = execFileSync(binPath, ['--version'], {
    encoding: 'utf8',
    timeout: 15000,
    windowsHide: true,
  }).trim();
  return version;
}

function findInPath() {
  try {
    const cmd = process.platform === 'win32' ? 'where.exe' : 'which';
    const out = execFileSync(cmd, ['yt-dlp'], {
      encoding: 'utf8',
      timeout: 5000,
      windowsHide: true,
    }).trim();
    const first = out.split(/\r?\n/)[0]?.trim();
    if (first && fs.existsSync(first)) return first;
  } catch {
    // Not in PATH
  }
  return null;
}

async function ensureYtDlp({ forceDownload = false } = {}) {
  const localPath = getLocalBinaryPath();

  if (!forceDownload && fs.existsSync(localPath)) {
    try {
      const ver = verifyBinary(localPath);
      console.log(`[setup] Found local yt-dlp (${ver}) at ${localPath}`);
      return localPath;
    } catch {
      console.warn('[setup] Existing local yt-dlp binary failed verification; re-downloading...');
    }
  }

  if (!forceDownload) {
    const systemPath = findInPath();
    if (systemPath) {
      try {
        const ver = verifyBinary(systemPath);
        console.log(`[setup] Found system yt-dlp (${ver}) at ${systemPath}`);
        return systemPath;
      } catch {
        // Fallback to download
      }
    }
  }

  fs.mkdirSync(BIN_DIR, { recursive: true });
  const url = getDownloadUrl();
  console.log(`[setup] Downloading yt-dlp from ${url}...`);

  const response = await fetch(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'StaffMusicBot-Setup/1.0' },
  });

  if (!response.ok || !response.body) {
    throw new Error(`Failed to download yt-dlp: HTTP ${response.status} ${response.statusText}`);
  }

  const tempPath = `${localPath}.tmp`;
  const fileStream = fs.createWriteStream(tempPath);
  await finished(Readable.fromWeb(response.body).pipe(fileStream));

  if (fs.existsSync(localPath)) fs.unlinkSync(localPath);
  fs.renameSync(tempPath, localPath);

  if (process.platform !== 'win32') {
    fs.chmodSync(localPath, 0o755);
  }

  const version = verifyBinary(localPath);
  console.log(`[setup] Successfully installed yt-dlp (${version}) to ${localPath}`);
  return localPath;
}

if (require.main === module) {
  ensureYtDlp({ forceDownload: process.argv.includes('--force') })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('[setup] Error:', err.message);
      process.exit(1);
    });
}

module.exports = { ensureYtDlp, getLocalBinaryPath, findInPath };
