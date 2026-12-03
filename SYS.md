
## Engine split (Dec 2-3, 2026, branch `engine-split`, not yet merged or published)

AKLO decided (Telegram, Dec 2-3) that Thoth is the open-source calculation backend (engine, CLI and API) and Ask Sophy is a private front-end app that calls it. Thoth moves to AGPL-3.0-or-later because the official Swiss Ephemeris it uses is AGPL; versions up to 0.2.27 stay MIT.

- `packages/engine/` (`thoth-engine`, private until released): Sophy's TypeScript engine moved here unchanged: official Swiss Ephemeris 2.10.03 C sources compiled to WebAssembly (`src/vendor/`), DE441 files 1800-2399 (`vendor/swisseph/ephe/`), no Moshier fallback; tarot, numerology, gematria and Thoth correspondences. `npm test` in the package compiles the C reference and compares it with the WebAssembly results.
- Next: `packages/api` (a stateless Cloudflare Worker over the engine; Sophy reaches it by service binding), then the CLI switches from the Python core to the engine, then Sophy drops its own `src/engine/`.
- Plan: `notes/Thoth backend split plan.md` in the Thoth Telegram workspace.
