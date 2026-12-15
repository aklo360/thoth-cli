# Changelog

All notable changes to Thoth are documented in this file, newest first.

## Unreleased

### Fixed

- Horary: the void-of-course Moon and "applying" were wrong. The old rule only asked which body was ahead in the zodiac and ignored the aspect angle, so it misread squares and trines; for example it called the Moon at 29° Taurus on Dec 21, 2026, 3:50 pm New York "applying" to a Jupiter square that had already been exact at about 12:25 pm. Now an aspect is applying when the gap to exact is shrinking (from both bodies' speeds), and the Moon is void of course when it perfects no conjunction, sextile, square, trine or opposition to the Sun, Mercury, Venus, Mars, Jupiter or Saturn before it leaves its sign. Horary output adds `moon.next_aspect` (planet, aspect, hours until exact; null when void). Same rule in the Python core (`thoth_core/cli.py`) and the engine (`commands.ts`).
- Engine electional: `vocMoon` for each day now uses the same rule at the sample instant (00:00 UTC) instead of "no Moon aspect within 3°". The CLI's own electional (`packages/cli/src/bin.ts`) still uses the old guess: its daily rows carry no speeds.

### Changed (engine and API)

- A date without a time means noon UTC on that date, as in thoth-cli 0.2.29 (AKLO, 3 December 2026: one source of truth). `/v1/ephemeris`, `/v1/moon` and `/v1/transit`'s `transit_date` used the current time of day, so a dated answer changed through the day; the Moon could differ from the CLI by several degrees. `/v1/transit-scan` reads each day at noon UTC, not noon on the natal zone's clock. `/v1/horary` still takes a missing part from the present moment at its place, as the CLI does. Checked against the CLI: the same Moon to 0.0003°, the same 44 transit aspects, 206 scan hits each for March 2026.

### Added

- Tarot card study (`packages/engine/src/tarot-study.ts`, data in `tarot-study.json`): for each of the 78 cards, the Rider-Waite-Smith image described symbol by symbol with its meaning (written from the deck art, 462 notes), the upright and reversed meanings, and computed correspondences from fixed Golden Dawn tables: number and its reduction, element, astrology (the decan for small cards 2 to 10), Hebrew letter with its meaning, class and value, path on the Tree of Life and the two sephiroth it joins (trumps) or sephira (small and court cards), Kabbalistic world, and Crowley's Thoth title. `GET /v1/tarot/card` now includes `study` (add `reversed=true` for the reversed reading); `POST /v1/tarot` adds it to every card with `study: true`.

Engine and API (not part of the `thoth-cli` npm package).

### Added

- Engine (`packages/engine`): every CLI command in TypeScript on the Swiss Ephemeris WebAssembly build. New files `subject.ts` (charts, aspects, composite, score), `events.ts` (returns, lunar phases, sunrise and sunset, eclipses), `commands.ts` (one function per command) and `key.ts`.
- API (`packages/api`): one route per CLI command: `/v1/chart`, `/v1/transit`, `/v1/transit-scan`, `/v1/solar-return`, `/v1/lunar-return`, `/v1/synastry`, `/v1/composite`, `/v1/score`, `/v1/progressions`, `/v1/solar-arc`, `/v1/horary`, `/v1/electional`, `/v1/ephemeris`, `/v1/ephemeris-range`, `/v1/ephemeris-multi`, `/v1/moon`, `/v1/tarot/card`, `/v1/tarot/deck`, `/v1/tarot/spreads`, `/v1/gematria/lookup`, `/v1/numerology/year`, `/v1/key`, `/v1/version`. `/v1/tarot` takes `count` and `/v1/gematria` takes `compare`. Documented in `packages/api/README.md`.
- Chiron in the engine, from the Swiss Ephemeris asteroid file `seas_18.se1`.
- Engine tests that compare each command with output of the Python core and of thoth-cli 0.2.27 (`packages/engine/tests/commands.test.mjs`, reference data in `tests/fixtures/`).
- SYS.md: container diagram.
- Engine: chart images. New file `svg.ts` draws a chart as an SVG string: one wheel, or two for a pair of charts. `chart`, `transit`, `solar-return`, `lunar-return`, `synastry`, `composite` and `progressions` return it in a new `svg` field when called with `svg: true`. These are the seven commands that take `--svg` in the CLI. The drawing is the engine's own, in plain shapes and Unicode astrological characters; it is not Kerykeion's.
- API: `"svg": true` on those seven routes adds `svg` to the JSON. `Accept: image/svg+xml` returns the image alone. Documented in `packages/api/README.md` under Chart images.
- Engine tests for the image (`packages/engine/tests/svg.test.mjs`).

### Changed

- Engine: the new commands refuse instants before 06:00 UT on 1 January 1800, where the planet data does not reach. `sky`, `horizon`, `natal` and `transits` behave as before.
- Engine and API: `svg` no longer fails on the seven chart commands. `svg_file` still fails, on every command. `svg: true` on a command with no chart image (`moon`, `score`, `horary` and the rest) is now refused with `400`; before, those commands ignored it. `svg` must be true or false.
- API: a request with `Accept: image/svg+xml` to a route with no chart image gets `400`. Before, the header was ignored.

### Fixed

- Engine commands and API: a birth given as a clock time before the zone had standard time is read on the birthplace's own local mean time, as thoth-cli 0.2.28 does (Ulm, 14 March 1879, 11:30 is 10:50:03 UTC). `utcToZoned` takes an optional fixed offset for this.
- Engine: `zonedTimeToUtc(date, time, timeZone, longitude)` takes the birthplace's longitude. For a date before the zone had standard time it then uses the place's own local mean time; without it the zone's reference city is used, as before. Einstein in Ulm, 1879: 10:50:03 UTC with the longitude, 10:36:32 without. Callers (Ask Sophy) must pass the longitude to get the corrected time.

## [0.2.29] - 2026-12-03

An audit of every place the code kept state without naming it. Each is now explicit, documented in `SYS.md` section 4, and tested.

### Fixed

- **Coordinates without `--timezone` gave a chart for Greenwich.** `thoth chart --lat 40.7128 --lng -74.0060`, the form the README recommended, ignored the coordinates. This affected every astrology command, since only `chart` has `--timezone`. The zone is now looked up from the coordinates, and the chart is the same whether the place is given as a city, as coordinates, or as coordinates with a zone.
- `score` read birth times as UTC when given coordinates, so the same couple scored 12 by coordinates and 8 by city. Both now give 8.
- "Now" was the machine's wall clock read in another place's zone. `moon` and `ephemeris` were off by the machine's UTC offset (measured in New York: the Moon at Libra 5.03° when it was at 7.71°); `transit` and `horary` were off whenever the machine was in a different zone from the place. "Now" is the present instant in UTC.
- A date without a time (`moon --date`, `ephemeris --date`, `transit --transit-date`) used the current clock time, so the answer changed through the day. It now means noon UTC.
- `ephemeris-range` stopped at the 28th of the end month.
- An error inside a command printed two JSON objects (the second was `{"error": "1"}`), and library warnings were mixed into stderr, so the CLI showed raw text. A failure is now one JSON line.
- `thoth core-version` crashed in the released binaries (a relative import). Fixed, and the release smoke test now runs it.
- An interrupted download during `npm install` left a partial file that later installs took for a complete core. The install step now writes to a temporary file and moves it into place only when whole.
- City lookups were cached in a `cache/` folder inside whatever directory the command was run from. They now go to the user's cache folder (`THOTH_CACHE_DIR` overrides it).
- API: a bad request recognised only by its error name got status 500 with a 400-style message. It is now 400.

### Added

- `packages/core/thoth_core/subject.py`: one resolver for place and clock, used by every astrology command. `chart --json` reports `location.source`, `location.timezone` and `clock`.
- `thoth core-version` says which core is in use (a checkout's own, the downloaded one, or one on the PATH) and warns when its version differs from the CLI's.
- A missing core is reported as such, with how to install it or the list of supported platforms.
- `npm run release-check`, run automatically before `npm publish`: the version files agree, `dist/` is built from this version, no binary is inside the package, and the GitHub release has a core for every platform.
- `.github/workflows/ci.yml`: the three test suites on every push and pull request.
- `SYS.md` rewritten: context and container diagrams, the folder map, seven state machines, a feature table with a check for each.

### Changed

- The version is written in `packages/cli/package.json` and `packages/core/thoth_core/__init__.py` only; `thoth --version`, the install step and the Python package read it from there. The install step downloads the cores of the release with the package's own version.
- The core's dependencies are pinned: `kerykeion>=5.10,<6`.
- Local Cloudflare state (`packages/api/.wrangler/`) is no longer tracked.

## [0.2.28] - 2026-12-03

The npm package now downloads core binaries built from this release (0.2.27 still used the 0.2.17 binaries).

First release under AGPL-3.0-or-later; versions up to 0.2.27 were MIT. The npm package now carries the licence text.

### Fixed

- Births before standard time now use the birthplace's own local mean time (four minutes for each degree of longitude) where the zone database only has the zone's reference city. Einstein (Ulm, 14 March 1879, 11:30) had his Ascendant at Cancer 8°55'; it is now Cancer 11°38', against 11°39' in the published chart. Modern births are unchanged. Applies to the Python core that the `thoth` CLI runs.

### Changed

- Synced `packages/cli/package-lock.json` root metadata to package version `0.2.27` during Mini setup.
- Made linked development checkouts prefer the local Python core virtualenv before the packaged PyInstaller binary, keeping source-only commands available during local setup.
- Single-sourced the CLI version displayed by `thoth --version` and the startup banner.

## [0.2.1] - 2026-03-02

### Added

- **`thoth composite`** — Composite (midpoint) charts for relationships
  - Creates a single "relationship entity" chart
  - Each planet is the midpoint between both people's placements
  - SVG output support

- **`thoth solar-arc`** — Solar arc directions
  - All planets move forward by the Sun's arc (~1°/year)
  - Directed-to-natal aspect detection
  - Naibod method (1°/year)

- **`thoth horary`** — Horary astrology for divination
  - Cast a chart for the moment a question is asked
  - Traditional house rulership system
  - Moon void-of-course detection
  - Strictures against judgment (early/late ASC, Saturn positions, Via Combusta)
  - Planetary hour calculation
  - Moon aspects with applying/separating detection
  - Guidance for reading the chart

---

## [0.2.0] - 2026-03-02

### 🌟 Major Feature Release

#### New Commands

- **`thoth solar-return`** — Calculate annual solar return charts
  - Full chart for when Sun returns to natal position
  - Year-ahead forecasting
  - Location override support

- **`thoth lunar-return`** — Calculate lunar return charts
  - Full chart for when Moon returns to natal position (~monthly)
  - Month-ahead emotional weather forecasting
  - Search from any date

- **`thoth synastry`** — Relationship chart analysis
  - Inter-chart aspects between two people
  - Key position comparison
  - Configurable orb

- **`thoth progressions`** — Secondary progressions
  - Day-for-a-year method
  - Progressed-to-natal aspects
  - Age calculation

- **`thoth ephemeris-range`** — Track planetary positions over time
  - Sign ingress detection
  - Retrograde station detection
  - Configurable step (day/week/month)

#### New Features

- **SVG Chart Generation** — Beautiful wheel charts via Kerykeion
  - All chart commands now support `--svg` flag
  - `--svg-file <path>` to save directly to file
  - Natal, Transit, Synastry, and Return charts

#### Technical

- Python core updated to v0.2.0
- Improved TypeScript type definitions
- Better error handling

---

## [0.1.0] - 2026-02-27

### 🌟 Initial Release

The first public release of thoth-cli — a Hermetic astrology CLI built on Kerykeion and Swiss Ephemeris.

### Features

#### Commands
- **`thoth chart`** — Calculate comprehensive natal charts
  - All 10 planets + Chiron, Lilith, North/South Nodes
  - All 12 houses (Placidus)
  - Natal aspects between all bodies
  - Element balance (Fire/Earth/Air/Water)
  - Modality balance (Cardinal/Fixed/Mutable)
  - Lunar phase at birth
  - City geocoding (no coordinates needed)

- **`thoth transit`** — Calculate transits to natal chart
  - Current sky positions with house placements
  - Transit-to-natal aspects with configurable orb
  - Side-by-side house comparison (transit vs natal)
  - Current lunar phase
  - Retrograde indicators

- **`thoth moon`** — Current moon phase and position
  - Phase name and illumination percentage
  - Sign and degree

- **`thoth ephemeris`** — Ephemeris for any body
  - Position by sign and degree
  - Absolute zodiacal position
  - Retrograde status

- **`thoth key`** — Complete symbol reference guide
  - All planets with meanings, rulerships, and Sephirotic correspondences
  - All zodiac signs with element, modality, ruler, and mantra
  - All 12 houses with life areas
  - All aspects with degrees and Hermetic interpretations
  - Elements with temperaments and Jungian functions
  - Modalities with seasonal correspondences
  - Dignities (Domicile, Exaltation, Detriment, Fall)

#### Design
- **Kabbalistic color system** — Colors mapped to Sephirotic correspondences:
  - ☉ Sun = Gold (Tiphareth)
  - ☽ Moon = Silver (Yesod)
  - ☿ Mercury = Orange (Hod)
  - ♀ Venus = Green (Netzach)
  - ♂ Mars = Red (Geburah)
  - ♃ Jupiter = Royal Blue (Chesed)
  - ♄ Saturn = Indigo (Binah)
  - ♅ Uranus = Cyan (Chokmah)
  - ♆ Neptune = Sea Green
  - ♇ Pluto = Dark Red

- **Consistent notation throughout**
  - Zodiac: ♈♉♊♋♌♍♎♏♐♑♒♓
  - Planets: ☉☽☿♀♂♃♄♅♆♇
  - Points: ⚷ (Chiron), ⚸ (Lilith), ☊☋ (Nodes)
  - Aspects: ☌ (CNJ), ☍ (OPP), △ (TRI), □ (SQR), ⚹ (SXT), ⍟ (QNT), ⚻ (QCX)
  - Elements: 🜂 (Fire), 🜃 (Earth), 🜁 (Air), 🜄 (Water)

- **Clean, lean output** — Information-dense without clutter
- **JSON output** — `--json` flag for programmatic use

#### Technical
- Python core using Kerykeion + Swiss Ephemeris
- TypeScript CLI wrapper with Commander.js
- City geocoding via Geonames (built into Kerykeion)
- Cross-platform: macOS, Linux, Windows

### Architecture

```
thoth-cli/
├── packages/
│   ├── core/          # Python (Kerykeion calculations)
│   │   └── thoth_core/
│   │       └── cli.py
│   └── cli/           # TypeScript (user interface)
│       └── src/
│           ├── bin.ts
│           └── lib/
│               ├── core.ts
│               └── format.ts
```

---

### Privacy

**No data collection. Ever.** All calculations run locally. No analytics, no telemetry, no tracking.

### License

MIT — Free for any use.

---

*"As above, so below; as the universe, so the soul."*
