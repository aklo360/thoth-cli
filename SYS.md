# Thoth: how it is built

Thoth is an open-source Hermetic calculation toolkit: astrology, tarot, gematria and numerology. It answers with calculated data and never interprets a person's situation. The one exception is reference text: the tarot card study (`tarot-study.ts`) carries each card's traditional meanings and the symbolism of its image, the same for everyone. This file is the map: what the parts are, how they talk, every state the system can be in, and how to check each feature. Update it in the same commit as the change it describes, and add a line to `CHANGELOG.md`.

- Repository: `github.com/aklo360/thoth-cli`.
- npm package: `thoth-cli`, command `thoth`. The name `thoth` on npm belongs to someone else.
- Licence: AGPL-3.0-or-later from 0.2.28, because the Swiss Ephemeris is AGPL. Versions up to 0.2.27 were MIT.

## 1. Context

Level 1, system context: Thoth

```
   +------------------+     +------------------+     +------------------+
   |   Person         |     |   AI agent       |     |   Ask Sophy      |
   | [terminal user]  |     | [reads SKILL.md] |     | [external app]   |
   | asks for a chart |     | runs the CLI     |     | readings for     |
   | or a card        |     | before it speaks |     | the public       |
   +---------+--------+     +---------+--------+     +---------+--------+
             | runs `thoth`           | runs `thoth`           | imports the
             v                        v                        v engine (git)
   +--------------------------------------------------------------------+
   |                              Thoth                                 |
   |          [CLI, calculation core, engine and public API]            |
   |  calculates charts, transits, tarot draws, gematria, numerology    |
   +------+------------------+------------------+----------------+------+
          | looks up         | downloads        | publishes      | deploys
          | places (HTTP)    | cores (HTTPS)    | (npm publish)  | (wrangler)
          v                  v                  v                v
   +-------------+   +----------------+   +-------------+   +-------------+
   |  GeoNames   |   | GitHub         |   | npm         |   | Cloudflare  |
   | [external]  |   | Releases       |   | registry    |   | Workers     |
   | city and    |   | [external]     |   | [external]  |   | [external]  |
   | zone lookup |   | core binaries  |   | `thoth-cli` |   | hosts the   |
   +-------------+   +----------------+   +-------------+   | API         |
                                                            +-------------+
```

Nothing is collected from users. GeoNames is the only outside service a calculation ever calls, and only to turn a city name or bare coordinates into a time zone.

## 2. Containers

Level 2, containers: Thoth

```
   +---------------------------- user's machine ---------------------------+
   |                                                                       |
   |  +----------------------+  runs, reads   +------------------------+   |
   |  |      thoth CLI       |  JSON (stdio)  |      thoth-core        |   |
   |  | [Node.js, TypeScript]+--------------->| [Python binary,        |   |
   |  | parses commands,     |                |  Kerykeion + pyswisseph|   |
   |  | formats output,      |                | charts, transits,      |   |
   |  | gematria, numerology |                | returns, tarot draws   |   |
   |  +----------+-----------+                +-----------+------------+   |
   |             ^ installs (postinstall)                 | reads, writes  |
   |  +----------+-----------+                +-----------v------------+   |
   |  |    install step      |                |     place cache        |   |
   |  | [Node.js script]     |                | [SQLite file]          |   |
   |  | fetches the core for |                | remembers city lookups |   |
   |  | this platform        |                | for 30 days            |   |
   |  +----------------------+                +------------------------+   |
   +-----------------------------------------------------------------------+

   +------------------------ Cloudflare account -------------------------+
   |  +----------------------+  imports     +------------------------+   |
   |  |      thoth-api       +------------->|     thoth-engine       |   |
   |  | [Worker, TypeScript] |              | [TypeScript + Swiss    |   |
   |  | a JSON route per CLI |              |  Ephemeris WebAssembly]|   |
   |  | command, 60 a minute |              | every CLI command,     |   |
   |  +----------------------+              | charts to numerology   |   |
   |                                        +------------------------+   |
   +---------------------------------------------------------------------+

   +----------------------+  builds and uploads (on a v* tag)
   |   release workflow   +-------------> thoth-core for four platforms,
   | [GitHub Actions]     |               on the GitHub release of that tag
   +----------------------+
```

Two calculators exist side by side. The CLI uses the Python core. The engine is a library, bundled into the Worker and imported by Ask Sophy; it is the newer one: the official Swiss Ephemeris 2.10.03 C sources compiled to WebAssembly, with DE441 data for 1800 to 2399 and no fallback. Ask Sophy and the API use the engine. Since 3 December 2026 the engine has every CLI command and the API has a route for each (section 6). The two sides share no code: the CLI still computes through the Python core. Switching the CLI to the engine is open work (section 8).

## 3. Folders

```
.
|-- SYS.md  CHANGELOG.md  README.md  LICENSE
|-- package.json               the engine's export map, for installs from git
|-- .github/workflows/
|   |-- ci.yml                 tests on every push to main and pull request
|   `-- release.yml            on a v* tag: build, smoke-test, release cores
|-- .claude/skills/thoth-cli/SKILL.md   command reference for AI agents
`-- packages/
    |-- cli/                   npm package `thoth-cli`
    |   |-- src/bin.ts         every command: options, call, print
    |   |-- src/lib/binary.ts  where the core is (dev, bundled, path)
    |   |-- src/lib/core.ts    runs the core; the four call outcomes
    |   |-- src/lib/format.ts  terminal output
    |   |-- src/lib/gematria.ts, numerology.ts   pure TypeScript
    |   |-- scripts/postinstall.js      the install step
    |   `-- scripts/release-check.mjs   the gate before `npm publish`
    |-- core/                  Python package `thoth-core`
    |   |-- thoth_core/subject.py   place and clock: inputs to a chart
    |   |-- thoth_core/cli.py       one function per command, JSON out
    |   |-- thoth_core/tarot.py     the deck and the draw
    |   `-- tests/
    |-- engine/                `thoth-engine`
    |   |-- src/astrology.ts, tarot.ts, tarot-study.ts, numerology.ts, gematria.ts, thoth.ts
    |   |-- src/subject.ts     charts, aspects, composites, scores
    |   |-- src/events.ts      returns, lunar phases, eclipses, sunrise
    |   |-- src/commands.ts    one function per CLI command
    |   |-- src/svg.ts         chart wheels as SVG text
    |   |-- src/key.ts         the `thoth key` reference as data
    |   |-- src/shared/timezone.mjs   wall-clock time to UTC, 1800 onward
    |   |-- src/vendor/        Swiss Ephemeris as WebAssembly
    |   |-- vendor/swisseph/   the C sources and DE441 data files
    |   `-- tests/             compares WebAssembly with the compiled C,
    |                          and each command with the CLI's output
    `-- api/                   Cloudflare Worker `thoth-api`
        |-- README.md          routes, fields, differences from the CLI
        `-- src/index.ts       routes, rate limit, error mapping
```

## 4. State machines

Each one names its states, what moves it between them, where the state lives and how to see it. If you add a state, add it here.

### 4.1 Place: how a location was given

Lives in `packages/core/thoth_core/subject.py` (`resolve_place`, `PlaceMode`). Every astrology command goes through it, so the same inputs give the same chart in every command. First match wins:

| Mode | Given | What happens |
|---|---|---|
| `coordinates-and-zone` | `--lat --lng --timezone` | nothing is looked up; works offline |
| `city` | `--city [--nation]` | coordinates and zone looked up online, then cached |
| `coordinates` | `--lat --lng` | the zone is looked up online from the coordinates |
| `default` | nothing | only where a command states one: `horary` uses New York, `score` uses Greenwich; every other command refuses |

A place always ends as latitude, longitude and an IANA zone; charts are then calculated offline. `thoth chart --json` shows the mode as `location.source` and the zone as `location.timezone`. Only `chart` takes `--timezone` today (section 8).

Refusals, each one line: one of `--lat`/`--lng` without the other; `--timezone` without both; coordinates out of range; an unknown zone; a city GeoNames cannot find; a zone lookup that gets no answer (the message says to add `--timezone`).

### 4.2 Clock: how a time was read

Same file (`read_clock`, `Clock`, `moment`).

| Clock | When | Meaning |
|---|---|---|
| `standard-time` | a wall-clock time on a date when the zone had standard time | the zone's standard or daylight time |
| `local-mean-time` | a wall-clock time before the zone had standard time | the place's own local mean time, four minutes per degree of longitude |
| `utc` | no birthplace clock applies | now, or noon UTC on a given date |

- `thoth chart --json` shows it as `clock`.
- "Now" is the present instant in UTC. The machine's own zone plays no part.
- A date with no time (`moon --date`, `ephemeris --date`, `transit --transit-date`, each step of `ephemeris-range` and `transit-scan`) means noon UTC, so a dated question has one answer whenever it is asked.
- `horary` reads a given time as wall-clock time at the place of the question; parts left out come from the present moment at that place.
- The engine has the same rule in `zonedTimeToUtc(date, time, zone, longitude)`; the longitude is optional and callers must pass it to get local mean time for the birthplace.

### 4.3 Core: where the calculator is

Lives in `packages/cli/src/lib/binary.ts` (`resolveCore`). First match wins:

| State | Condition | Runs |
|---|---|---|
| `dev` | `packages/core/.venv` exists beside the CLI | the checkout's own Python core |
| `bundled` | `bin/<platform>/thoth-core` exists in the package | the downloaded binary; `bin/<platform>/VERSION` names its release |
| `path` | neither | `thoth-core` from the PATH if there is one, else the call ends `core-missing` |

See it with `thoth core-version`: it prints the core's version, the state and the path, and warns when the core's version differs from the CLI's.

### 4.4 Install: what `npm install` leaves behind

Lives in `packages/cli/scripts/postinstall.js`. Each run prints its final state as the last line.

```
              a checkout with its own core --------------> dev
              platform has no released core -------------> unsupported
   start ---> binary present, VERSION matches -----------> present
              otherwise: download to thoth-core.part
                 |-- whole, 5 MB or more: move into place,
                 |   write VERSION ----------------------> installed
                 `-- any failure: delete the .part file --> failed
```

`thoth-cli` X always downloads the cores of release `vX`: the version is read from `package.json`. `failed` and `unsupported` do not fail `npm install`, because gematria and numerology need no core. `npm rebuild thoth-cli` runs the step again. Platforms: `darwin-arm64`, `darwin-x64`, `linux-x64`, `win32-x64`.

### 4.5 Call: how one core command ends

Lives in `packages/cli/src/lib/core.ts` (`execute`). The error object carries `kind`.

| Outcome | Condition | The user sees |
|---|---|---|
| data | exit 0, JSON on stdout | the result |
| `calculation` | the core refused and said why | its one-line message |
| `core-missing` | the core is not installed | how to install it, or that the platform is unsupported |
| `bad-output` | the core ran but did not answer in JSON | the raw output (a crash) |

The core's side of the contract (`packages/core/thoth_core/cli.py`): success is JSON on stdout and exit 0; failure is exactly one `{"error": "..."}` line on stderr, nothing on stdout, exit 1. The library's own logging is silenced so stderr holds nothing else.

### 4.6 Release: from a change to an installable version

The version is written in two places, `packages/cli/package.json` and `packages/core/thoth_core/__init__.py` (plus the `version:` line of the skill file). The gate checks they agree.

| # | State | Moves on when | Checked by |
|---|---|---|---|
| 1 | merged | the change is on `main` and CI is green | `ci.yml` |
| 2 | versioned | the version files and `CHANGELOG.md` carry the new number | `release-check` |
| 3 | tagged | `git tag vX && git push --tags` | |
| 4 | built | the workflow built a core on each of four platforms | `release.yml` |
| 5 | smoke-tested | each core, on its own platform: reports version X, puts Einstein's Ascendant in Cancer, draws a card | `release.yml` |
| 6 | released | the GitHub release `vX` holds all four cores | `release-check` |
| 7 | published | a person runs `npm publish --access public` in `packages/cli` | `prepublishOnly` runs the gate first |
| 8 | verified | `npx thoth-cli@X chart ...` gives the expected chart | by hand |

`npm run release-check` in `packages/cli` prints one line per check: versioned, built, clean (no core binary inside the package), released. `npm publish` refuses while any line fails. Publishing needs the npm account's second factor, so it is never automated.

Where each version stands: `CHANGELOG.md`.

### 4.7 API: one request

Lives in `packages/api/src/index.ts`.

```
   request --> OPTIONS? -----------------------------> 200, CORS headers
           --> no such route ------------------------> 404
           --> over 60 a minute from this address ---> 429
           --> body is not JSON, or a value is bad --> 400 with the reason
           --> the calculation throws ---------------> 500, no detail
           --> asked for image/svg+xml: a chart route -> 200 with the SVG alone
                                 any other route -> 400
           --> otherwise ----------------------------> 200 with the data
```

The engine inside the Worker is `not loaded`, `loading` or `ready`. It loads on the first astrology request and a failed load resets it to `not loaded`, so the next request tries again. Nothing is stored between requests.

## 5. Features

| Feature | Starts in | Check | Gotchas |
|---|---|---|---|
| Natal chart | `bin.ts` `chart` -> `cli.py` `chart` | `thoth chart --date 1879-03-14 --time 11:30 --lat 48.4011 --lng 9.9876 --timezone Europe/Berlin --json`: Ascendant Cancer 11°38', `clock` `local-mean-time` | `--city` and bare coordinates need the network; `--nation` defaults to `US`, so `--city London` alone is New London, Connecticut |
| Transits, scan | `transit`, `transit-scan` | `thoth transit --natal-date 1990-06-15 --natal-time 14:30 --city "New York"` | the transit moment is UTC now, or noon UTC on `--transit-date` |
| Returns | `solar-return`, `lunar-return` | `thoth solar-return --natal-date 1990-06-15 --natal-time 14:30 --city "New York" --year 2026` | cast for `--return-city`, else the birthplace |
| Two people | `synastry`, `composite`, `score` | `thoth score` with coordinates and with cities for the same pair gives the same score | `score` with no place falls back to Greenwich |
| Progressions, solar arc | `progressions`, `solar-arc` | `thoth progressions --natal-date ... --target-date 2026-03-01` | day-for-a-year |
| Horary | `horary` | `thoth horary --question "..." --city London --nation GB` | no place means New York |
| Sky | `moon`, `ephemeris`, `ephemeris-range`, `ephemeris-multi`, `electional` | `thoth ephemeris --body moon --date 2027-01-15` is Aries 20°44' every time | a date means noon UTC |
| Tarot | `tarot`, `tarot-card`, `tarot-deck`, `tarot-spreads` -> `tarot.py` | `thoth tarot --spread celtic` | draws use the operating system's random source |
| Gematria | `gematria`, `gematria-lookup` -> `lib/gematria.ts` | `thoth gematria "Love" --compare "Will"` | no core needed |
| Numerology | `numerology`, `numerology-year` -> `lib/numerology.ts` | `thoth numerology --name "John Doe" --date 1991-07-08` | no core needed |
| Symbol key | `key` in `bin.ts` | `thoth key` | |
| Core state | `core-version` | `thoth core-version` | section 4.3 |
| Engine | `packages/engine/src` | `npm test` in `packages/engine` (compiles the C reference and compares; compares each command with reference output of the CLI) | needs Node 22.6 and a C compiler |
| Chart images | `packages/engine/src/svg.ts`, called from `commands.ts` | `curl -X POST .../v1/chart -H 'Accept: image/svg+xml' -d '{...}' -o chart.svg`, then open the file | seven commands only; the symbols are Unicode text, drawn with the viewer's fonts |
| API | `packages/api/src/index.ts` | `curl https://thoth-api.aklo.workers.dev/v1/health` and `/v1/version` | a route per CLI command, listed in `packages/api/README.md`; it takes coordinates and a zone, never a city, and makes no network calls |

## 6. Engine and API

All 26 CLI commands have a TypeScript implementation in the engine and a route in the API (on `main` since 3 December 2026; the live Worker answered `/v1/version` that day).

- Engine files, all in `packages/engine/src/`:
  - `subject.ts`: charts, aspects, composites and relationship scores with Kerykeion's rules.
  - `events.ts`: solar and lunar returns, lunar phases, sunrise and sunset, solar and lunar eclipses. The WebAssembly build exports only positions and houses, so these searches are ported from the Swiss Ephemeris C sources and run in TypeScript over `swe_calc_ut`. The WebAssembly file was not rebuilt.
  - `commands.ts`: one function per CLI command, taking the CLI's flags as fields and returning the CLI's JSON.
  - `svg.ts`: the chart image. One wheel for one chart, two for transit and synastry. It builds an SVG string from plain shapes and Unicode astrological characters, with no dependency and no artwork taken from Kerykeion.
  - `key.ts`: the `thoth key` reference as data.
- Chiron needs the asteroid file `seas_18.se1` (223 KB, from the same Swiss Ephemeris commit as the other data, hash in `vendor/manifest.json`). It is optional in `createAstrology`; without it charts leave Chiron out. The API loads it.
- The API takes latitude, longitude and an IANA timezone (or a UTC instant) where the CLI takes a city. It makes no network calls. Routes, fields and examples: `packages/api/README.md`.
- Checked against the Python core (Kerykeion 5.10.0, pyswisseph 2.10.3.2) and thoth-cli 0.2.27 with `npm test` in `packages/engine`. The reference output and the scripts that produce it are in `packages/engine/tests/fixtures/`. Planets agree within 0.006°, event times within 2 seconds. The Python core has no planet files and runs on the Moshier fallback; the engine reads DE441.
- Differences from the CLI are listed in `packages/api/README.md` under "Differences from CLI 0.2.27". Several are CLI faults the engine does not copy. The two that change results most: `moon --extended` reports the wrong last phase when it was more than 15 days ago, and coordinates given without `--timezone` are replaced by Greenwich.
- SVG chart output: the seven commands that take `--svg` in the CLI (`chart`, `transit`, `solar-return`, `lunar-return`, `synastry`, `composite`, `progressions`) return an `svg` field when the request has `svg: true`. The API also returns the image alone when the request has `Accept: image/svg+xml`. The image is the engine's own drawing and differs from the CLI's, which Kerykeion draws. `svg_file` is refused, and so is `svg` on any other command. Details: `packages/api/README.md`, Chart images.
- Heaviest requests, measured in Node on an Apple M4: a one-year daily transit scan about 45 ms of CPU, the largest allowed scan (4000 days) about 430 ms, a year of hourly positions for ten bodies about 180 ms. Cloudflare's free plan allows 10 ms of CPU a request and the paid plan 30 s by default. Which plan this Worker is on was not checked.
- That list of differences was written against CLI 0.2.27. Version 0.2.29 fixes two of them in the core: coordinates without `--timezone`, and `ephemeris-range` ending on the 28th and reading noon in London. Update the list once 0.2.29 is released.

## 7. Run the checks

```bash
cd packages/core && uv sync && uv run --with pytest pytest -q tests   # 19 tests, offline
cd packages/cli && npm ci && npm run build && npx vitest run          # 3 tests, uses the dev core
cd packages/engine && npm test                                        # 43 tests
cd packages/cli && npm run release-check                              # before a publish
```

A change that crosses the CLI and core boundary also gets one real `thoth` command run end to end. Answers come from calculated output; never write a position, a number or a draw from memory.

## 8. Open work

- The CLI still calculates with the Python core. The engine now has every command; switching the CLI to it is the remaining step.
- Gematria and numerology exist twice, in `packages/cli/src/lib/` and `packages/engine/src/`. The files are identical today and nothing keeps them so.
- The Python core has no planet data files and runs on the Swiss Ephemeris built-in approximation (within 0.006° of the engine, which reads DE441).
- `moon --extended` reports the wrong last phase when it was more than 15 days ago (found by the engine port; not fixed in the core).
- Only `chart` takes `--timezone`. Every other astrology command needs the network once, to look up the zone for a city or for coordinates.
- No core is built for `linux-arm64` or `win32-arm64`.
- Ask Sophy must pass the birthplace's longitude to `zonedTimeToUtc` to get local mean time for births before standard time.
- `thothcli.com` serves its own copy of the skill file and links to the old repository name.
- The repository is public: no personal data, credentials, private notes, binaries or build output are committed.
