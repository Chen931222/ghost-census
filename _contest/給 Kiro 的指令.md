# Spec prompt for Kiro (paste into Kiro, Spec mode)

Create a spec named `ghost-verdict-engine` for `src/engine/verdict.ts`, a pure TypeScript module (no DOM, no network) used by Ghost Census. Follow the steering files, especially data-honesty.md.

Inputs, for one map circle and two year windows (old, recent):
- per species: `speciesKey`, `familyKey` (may be null), `old` = record count in the old window, `recent` = record count in the recent window;
- per family: `old` and `recent` record counts in the same circle and windows.

For each species with `old > 0`, return a verdict:
- `expected` = (species old / family old) x family recent. If family old is 0 or familyKey is null, use the whole circle's totals instead and mark `effortSource: 'circle'`.
- `pZero` = exp(-expected): the chance of no recent record if the species were still there at the same share.
- kind:
  - `present` if recent > 0 and the Poisson probability of seeing `recent` or fewer given `expected` is >= 0.05;
  - `fading` if recent > 0 and that probability is < 0.05;
  - `ghost` if recent = 0 and expected >= 3;
  - `uncertain` if recent = 0 and 1 <= expected < 3;
  - `unsurveyed` if recent = 0 and expected < 1.
- Ranking: ghosts first by expected (descending), then uncertain, fading, unsurveyed, present.

Requirements must include property-based tests with fast-check (vitest), at least:
1. Every ghost had old > 0 and recent = 0 (ghosts are a subset of old-only species).
2. Monotonic: adding one recent record to a species never makes its verdict more ghostly (ghost > uncertain > unsurveyed > fading > present is the ghostliness order for recent = 0 vs > 0 cases as defined).
3. Scaling all family recent counts up by k >= 1 never turns a ghost into a non-ghost when recent stays 0 (more effort, same silence = stronger evidence).
4. If family recent = 0 (nobody recorded relatives), a species with recent = 0 is `unsurveyed` (unless the circle fallback applies, which must be marked).
5. Output is deterministic and independent of input order.
6. The engine never produces the words "extinct", "gone", "lost" or "disappeared" in any label text it returns.
Also a Poisson CDF helper with tests against known values (e.g. P(X<=0; 3) = e^-3).

Tasks: keep them small; write tests first. Do not create UI.
