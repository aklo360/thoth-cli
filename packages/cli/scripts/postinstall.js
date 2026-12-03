#!/usr/bin/env node
/**
 * Install step: put the thoth-core binary for this machine in bin/<platform>/.
 * 𓅝
 *
 * The package's own version names the release the binary comes from: thoth-cli X downloads the core built at tag vX.
 * Each run ends in exactly one of these states, printed as its last line:
 *
 *   dev           a source checkout with its own Python core: nothing to download
 *   unsupported   no core is released for this platform
 *   present       the right version is already there
 *   installed     downloaded, unpacked, checked and moved into place
 *   failed        the download or the check failed; nothing half-written is left behind
 *
 * `failed` and `unsupported` do not fail `npm install`: gematria and numerology need no core, and the CLI says
 * plainly that the core is missing when an astrology or tarot command is run (src/lib/core.ts).
 */

import { platform, arch } from 'os';
import { join, dirname } from 'path';
import { existsSync, mkdirSync, createWriteStream, chmodSync, statSync, rmSync, renameSync, readFileSync, writeFileSync } from 'fs';
import { createGunzip } from 'zlib';
import { pipeline } from 'stream/promises';
import { fileURLToPath } from 'url';
import https from 'https';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const VERSION = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version;
const REPO = 'aklo360/thoth-cli';
const PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'win32-x64'];   // src/lib/binary.ts holds the same list
const SMALLEST_REAL_BINARY = 5 * 1024 * 1024;   // a core binary is 18 MB or more; an error page is a few KB

function get(url, redirects = 5) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'thoth-cli-install' } }, (response) => {
      const { statusCode, headers } = response;
      if ([301, 302, 303, 307, 308].includes(statusCode) && headers.location && redirects > 0) {
        response.resume();
        resolve(get(new URL(headers.location, url).href, redirects - 1));
      } else if (statusCode !== 200) {
        response.resume();
        reject(new Error(`the server answered ${statusCode}`));
      } else {
        resolve(response);
      }
    }).on('error', reject);
  });
}

async function install() {
  const key = `${platform()}-${arch()}`;
  const windows = platform() === 'win32';
  const name = windows ? 'thoth-core.exe' : 'thoth-core';

  if (existsSync(join(root, '..', 'core', '.venv'))) return ['dev', 'using the Python core in this checkout'];
  if (!PLATFORMS.includes(key)) return ['unsupported', `no core is released for ${key} (supported: ${PLATFORMS.join(', ')})`];

  const folder = join(root, 'bin', key);
  const binary = join(folder, name);
  const stamp = join(folder, 'VERSION');
  const part = `${binary}.part`;

  if (existsSync(binary) && existsSync(stamp) && readFileSync(stamp, 'utf8').trim() === VERSION) {
    return ['present', `thoth-core ${VERSION} for ${key}`];
  }

  const url = `https://github.com/${REPO}/releases/download/v${VERSION}/thoth-core-${key}${windows ? '.exe' : ''}.gz`;
  console.log(`Downloading thoth-core ${VERSION} for ${key}...`);
  mkdirSync(folder, { recursive: true });
  try {
    // Unpack beside the target and move it into place only once it is whole: an interrupted
    // download can never be mistaken for an installed core.
    await pipeline(await get(url), createGunzip(), createWriteStream(part));
    const size = statSync(part).size;
    if (size < SMALLEST_REAL_BINARY) throw new Error(`the file is only ${size} bytes`);
    if (!windows) chmodSync(part, 0o755);
    rmSync(binary, { force: true });
    renameSync(part, binary);
    writeFileSync(stamp, `${VERSION}\n`);
    return ['installed', `thoth-core ${VERSION} for ${key} (${(size / 1024 / 1024).toFixed(1)} MB)`];
  } catch (error) {
    rmSync(part, { force: true });
    return ['failed', `could not download ${url}: ${error.message}. Astrology and tarot commands will not run until the core is installed; run "npm rebuild thoth-cli" to try again.`];
  }
}

install()
  .catch((error) => ['failed', error.message])
  .then(([state, detail]) => console.log(`thoth-core: ${state} (${detail})`));
