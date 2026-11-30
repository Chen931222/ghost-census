# Tech

- Vite + TypeScript, no framework. Leaflet for the map (OpenStreetMap tiles, attribution shown).
- Runs entirely in the browser; GBIF API (`https://api.gbif.org/v1`) is called directly (it sends CORS headers, no key).
- `src/engine/` is pure TypeScript with no DOM or network access: given counts, it returns verdicts. Everything in it must be covered by unit tests and property-based tests (vitest + fast-check).
- `src/gbif/` does the network calls and caching; `src/ui/` renders.
- Demo places are pre-computed into `public/demo/*.json` by `tools/build-demo.mjs`, so the demo works if GBIF is slow; the UI says "cached on DATE" when it uses them.
- Tests: `npm test` (vitest). Kiro's built-in terminal does not start on the author's Windows machine, so tests are run outside Kiro and the results pasted back.
