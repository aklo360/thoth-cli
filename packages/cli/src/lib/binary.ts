/**
 * Where the calculation core is. The astrology commands run `thoth-core`, a separate program.
 * 𓅝
 *
 * The CLI finds it in exactly one of three places, first match wins:
 *
 *   dev      a source checkout's own Python core (packages/core/.venv), so the CLI runs the source beside it
 *   bundled  the binary the install step downloaded into bin/<platform>/ (scripts/postinstall.js writes it)
 *   path     neither exists: a `thoth-core` on the PATH, if the user installed one; otherwise the call fails
 *            and core.ts reports the core as missing
 */

import { platform, arch } from 'os';
import { join, dirname } from 'path';
import { existsSync, readFileSync } from 'fs';
import { fileURLToPath } from 'url';

const here = dirname(fileURLToPath(import.meta.url));

/** The platforms a core binary is released for. scripts/postinstall.js holds the same list. */
export const PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'win32-x64'] as const;

export type Core =
  | { kind: 'dev'; command: string }
  | { kind: 'bundled'; command: string; version: string | null }
  | { kind: 'path'; command: 'thoth-core' };

/** This machine's platform key, such as darwin-arm64. It may be one no binary is released for. */
export function getPlatformKey(): string {
  return `${platform()}-${arch()}`;
}

export function isSupportedPlatform(key: string = getPlatformKey()): boolean {
  return (PLATFORMS as readonly string[]).includes(key);
}

export function getBinaryName(): string {
  return platform() === 'win32' ? 'thoth-core.exe' : 'thoth-core';
}

export function resolveCore(): Core {
  const name = getBinaryName();
  const dev = join(here, '..', '..', 'core', '.venv', platform() === 'win32' ? 'Scripts' : 'bin', name);
  if (existsSync(dev)) return { kind: 'dev', command: dev };

  // dist/ sits one level below the package root in the published package.
  const folder = join(here, '..', 'bin', getPlatformKey());
  const bundled = join(folder, name);
  if (existsSync(bundled)) {
    const stamp = join(folder, 'VERSION');
    return { kind: 'bundled', command: bundled, version: existsSync(stamp) ? readFileSync(stamp, 'utf8').trim() : null };
  }

  return { kind: 'path', command: 'thoth-core' };
}
