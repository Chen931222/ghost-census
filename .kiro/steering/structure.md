# Structure

- `src/engine/verdict.ts` — pure verdict engine (Kiro spec `ghost-verdict-engine`).
- `src/engine/*.test.ts` — unit and property-based tests.
- `src/gbif/client.ts` — GBIF queries (facets by species and by family for two year windows; species details; last-record year).
- `src/ui/` — map, label drawer, controls.
- `public/demo/` — cached results for demo places, built by `tools/build-demo.mjs`.
- `_contest/` — contest notes (benchmark, ideas, prompts given to Kiro). Not part of the app.
