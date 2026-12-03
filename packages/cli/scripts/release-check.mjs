#!/usr/bin/env node
/**
 * Release gate: `npm publish` runs this first (prepublishOnly) and stops if any line fails.
 * 𓅝
 *
 * A release moves through these states, each one checked here before the package can be published:
 *
 *   1. versioned   package.json, the Python core and the skill file carry the same version
 *   2. built       dist/ is built from this version (`thoth --version` says so)
 *   3. clean       no core binary is inside the package (0.2.27 shipped an 18 MB one by accident)
 *   4. released    the GitHub release v<version> exists and has the core for every platform
 *                  (pushing the tag builds, smoke-tests and uploads them: .github/workflows/release.yml)
 *   5. published   `npm publish` itself, run by a person
 *
 * 0.2.27 was published while its install step still pointed at the 0.2.17 binaries. Steps 1 and 4 make that
 * impossible: the install step downloads the release named by package.json, and that release must be complete.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const PLATFORMS = ['darwin-arm64', 'darwin-x64', 'linux-x64', 'win32-x64'];
const problems = [];
const check = (name, ok, detail) => { console.log(`${ok ? '✓' : '✗'} ${name}${detail ? `: ${detail}` : ''}`); if (!ok) problems.push(name); };

// 1. versioned
const init = join(root, '..', 'core', 'thoth_core', '__init__.py');
const core = existsSync(init) ? /__version__\s*=\s*"([^"]+)"/.exec(readFileSync(init, 'utf8'))?.[1] : null;
const skillFile = join(root, '..', '..', '.claude', 'skills', 'thoth-cli', 'SKILL.md');
const skill = existsSync(skillFile) ? /^version:\s*(\S+)/m.exec(readFileSync(skillFile, 'utf8'))?.[1] : null;
check('versioned', core === version && skill === version, `package.json ${version}, thoth_core ${core ?? 'not found'}, skill file ${skill ?? 'not found'}`);

// 2. built
let built = null;
try { built = execFileSync(process.execPath, [join(root, 'dist', 'bin.js'), '--version'], { encoding: 'utf8' }).trim().split('\n').pop().trim(); } catch { /* not built */ }
check('built', built === version, built ? `dist says ${built}` : 'dist/bin.js does not run; run npm run build');

// 3. clean
const strays = existsSync(join(root, 'bin')) ? readdirSync(join(root, 'bin'), { recursive: true }).filter((f) => /thoth-core/.test(String(f))) : [];
check('clean', strays.length === 0, strays.length ? `remove bin/ first (${strays.join(', ')})` : 'no binary in the package');

// 4. released
const wanted = PLATFORMS.map((p) => `thoth-core-${p}${p.startsWith('win32') ? '.exe' : ''}.gz`);
let have = [];
try {
  const reply = await fetch(`https://api.github.com/repos/aklo360/thoth-cli/releases/tags/v${version}`, { headers: { 'User-Agent': 'thoth-release-check' } });
  if (reply.ok) have = (await reply.json()).assets.map((a) => a.name);
} catch { /* reported below */ }
const missing = wanted.filter((name) => !have.includes(name));
check('released', missing.length === 0, missing.length ? `release v${version} lacks ${missing.join(', ')}; push the tag v${version} and wait for the workflow` : `release v${version} has all ${wanted.length} cores`);

if (problems.length) { console.error(`\nNot ready to publish thoth-cli ${version}: ${problems.join(', ')}.`); process.exit(1); }
console.log(`\nReady to publish thoth-cli ${version}.`);
