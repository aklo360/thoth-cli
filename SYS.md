
## Engine split (Dec 3, 2026, merged to main and live)

AKLO decided (Telegram, Dec 2-3) that Thoth is the open-source calculation backend (engine, CLI and API) and Ask Sophy is a private front-end app that calls it. Thoth moves to AGPL-3.0-or-later because the official Swiss Ephemeris it uses is AGPL; versions up to 0.2.27 stay MIT.

- `packages/engine/` (`thoth-engine`, private until released): Sophy's TypeScript engine moved here unchanged: official Swiss Ephemeris 2.10.03 C sources compiled to WebAssembly (`src/vendor/`), DE441 files 1800-2399 (`vendor/swisseph/ephe/`), no Moshier fallback; tarot, numerology, gematria and Thoth correspondences. `npm test` in the package compiles the C reference and compares it with the WebAssembly results.
- `packages/api/` (`thoth-api`, live at https://thoth-api.aklo.workers.dev since Dec 3): a stateless Cloudflare Worker over the engine. Routes: GET /v1/health, GET /v1/sky?at=, POST /v1/horizon, /v1/natal, /v1/transits, /v1/tarot, /v1/numerology, /v1/gematria, GET /v1/thoth?card=. Rate limit 60/min per IP; Sophy will call it by service binding. Checked locally Dec 3 (Einstein: Pisces Sun, Sagittarius Moon, Cancer rising).
- Ask Sophy now takes its engine from this repo (git submodule pinned to a commit) and has no engine of its own.
- Not done: the `thoth` CLI still uses the Python core (Kerykeion) for astrology. Moving its 26 commands to the TS engine means building synastry, progressions, returns, horary and ephemeris ranges in the engine first. The next npm release (first under AGPL) needs AKLO's npm login.
- Plan: `notes/Thoth backend split plan.md` in the Thoth Telegram workspace.
