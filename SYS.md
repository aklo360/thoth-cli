
## Engine split (Dec 3, 2026, merged to main and live)

AKLO decided (Telegram, Dec 2-3) that Thoth is the open-source calculation backend (engine, CLI and API) and Ask Sophy is a private front-end app that calls it. Thoth moves to AGPL-3.0-or-later because the official Swiss Ephemeris it uses is AGPL; versions up to 0.2.27 stay MIT.

- `packages/engine/` (`thoth-engine`, private until released): Sophy's TypeScript engine moved here unchanged: official Swiss Ephemeris 2.10.03 C sources compiled to WebAssembly (`src/vendor/`), DE441 files 1800-2399 (`vendor/swisseph/ephe/`), no Moshier fallback; tarot, numerology, gematria and Thoth correspondences. `npm test` in the package compiles the C reference and compares it with the WebAssembly results.
- `packages/api/` (`thoth-api`, live at https://thoth-api.aklo.workers.dev since Dec 3): a stateless Cloudflare Worker over the engine. Routes: GET /v1/health, GET /v1/sky?at=, POST /v1/horizon, /v1/natal, /v1/transits, /v1/tarot, /v1/numerology, /v1/gematria, GET /v1/thoth?card=. Rate limit 60/min per IP; Sophy will call it by service binding. Checked locally Dec 3 (Einstein: Pisces Sun, Sagittarius Moon, Cancer rising).
- Ask Sophy now takes its engine from this repo (git submodule pinned to a commit) and has no engine of its own.
- Not done: the `thoth` CLI still runs on the Python core (Kerykeion). The next npm release (first under AGPL) needs AKLO's npm login.

### Every CLI command in the engine and the API (Dec 3, 2026, branch `api-all-commands`, not deployed)

All 26 CLI commands have a TypeScript implementation in the engine and a route in the API. The CLI and its Python core (`packages/core`, called thoth-core below) are as they were. Until this branch is deployed, the live Worker serves only the nine routes listed above.

Level 2, containers: Thoth

```
  +------------------+                   +--------------------+
  | Person or agent  |                   |     Ask Sophy      |
  |     [person]     |                   |   [external app]   |
  +------------------+                   |    [unverified]    |
     |           |                       +--------------------+
     | runs      | calls (HTTPS)            |              |
     v           v                          | calls        | imports
+------------+  +-------------------------+ | (service     | (git
| thoth CLI  |  |        thoth-api        | | binding)     | submodule)
| [Node.js]  |  |   [Cloudflare Worker]   |<+ [planned]    |
| 26 commands|  | a route per CLI command |                |
+------------+  +-------------------------+                |
     |                       |                             |
     | spawns,               | imports                     |
     | reads JSON            v                             v
     v             +------------------------------------------+
+--------------+   |               thoth-engine               |
|  thoth-core  |   |  [TypeScript; Swiss Ephemeris compiled   |
|  [Python,    |   |   to WebAssembly; DE441, 1800-2399]      |
|  Kerykeion]  |   | charts, searches, tarot, gematria,       |
| the CLI's    |   | numerology                               |
| calculations |   +------------------------------------------+
+--------------+
```

The two sides share no code: the CLI computes through thoth-core, the API through thoth-engine. Gematria and numerology exist twice, in `packages/cli/src/lib/` and in `packages/engine/src/`. The files are identical today and nothing keeps them so. The Ask Sophy box and its arrows repeat the bullets above and were not checked against Ask Sophy's code, hence `[unverified]`.

- Engine files, all in `packages/engine/src/`:
  - `subject.ts`: charts, aspects, composites and relationship scores with Kerykeion's rules.
  - `events.ts`: solar and lunar returns, lunar phases, sunrise and sunset, solar and lunar eclipses. The WebAssembly build exports only positions and houses, so these searches are ported from the Swiss Ephemeris C sources and run in TypeScript over `swe_calc_ut`. The WebAssembly file was not rebuilt.
  - `commands.ts`: one function per CLI command, taking the CLI's flags as fields and returning the CLI's JSON.
  - `key.ts`: the `thoth key` reference as data.
- Chiron needs the asteroid file `seas_18.se1` (223 KB, from the same Swiss Ephemeris commit as the other data, hash in `vendor/manifest.json`). It is optional in `createAstrology`; without it charts leave Chiron out. The API loads it.
- The API takes latitude, longitude and an IANA timezone (or a UTC instant) where the CLI takes a city. It makes no network calls. Routes, fields and examples: `packages/api/README.md`.
- Checked against the Python core (Kerykeion 5.10.0, pyswisseph 2.10.3.2) and thoth-cli 0.2.27 with `npm test` in `packages/engine`. The reference output and the scripts that produce it are in `packages/engine/tests/fixtures/`. Planets agree within 0.006°, event times within 2 seconds. The Python core has no planet files and runs on the Moshier fallback; the engine reads DE441.
- Differences from the CLI are listed in `packages/api/README.md` under "Differences from CLI 0.2.27". Several are CLI faults the engine does not copy. The two that change results most: `moon --extended` reports the wrong last phase when it was more than 15 days ago, and coordinates given without `--timezone` are replaced by Greenwich.
- Not in the engine or the API: SVG chart output. A request with `svg` gets an error.
- Heaviest requests, measured in Node on an Apple M4: a one-year daily transit scan about 45 ms of CPU, the largest allowed scan (4000 days) about 430 ms, a year of hourly positions for ten bodies about 180 ms. Cloudflare's free plan allows 10 ms of CPU a request and the paid plan 30 s by default. Which plan this Worker is on was not checked.
- Plan: `notes/Thoth backend split plan.md` in the Thoth Telegram workspace.
