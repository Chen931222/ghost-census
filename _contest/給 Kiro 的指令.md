# Spec prompt for Kiro (paste into Kiro, Spec mode)

Create a spec named `ghost-verdict-engine` for `src/engine/verdict.ts`, a pure TypeScript module (no DOM, no network) used by Ghost Census. Follow the steering files, especially data-honesty.md.

Inputs, for one map circle and two year windows (old, recent):
- per species: `speciesKey`, `familyKey` (may be null), `old` = record count in the old window, `recent` = record count in the recent window, `yearsSeen` = number of different years with a record in the old window (null when not fetched yet), `congeners` = the other species of the same genus recorded in the recent window, each with its `old` and `recent` counts (null when not fetched yet);
- per family: `old` and `recent` record counts in the same circle and windows.

For each species with `old > 0`, return a verdict:
- `expected` = (species old / family old) x family recent. If family old is 0 or familyKey is null, use the whole circle's totals instead and mark `effortSource: 'circle'`.
- `pZero` = exp(-expected): the chance of no recent record if the species were still there at the same share.
- kind:
  - `present` if recent > 0 and the Poisson probability of seeing `recent` or fewer given `expected` is >= 0.05;
  - `fading` if recent > 0 and that probability is < 0.05;
  - `ghost` if recent = 0, expected >= 3, old >= 2 and yearsSeen >= 3. One record is never enough (vagrant or misidentification), and records from only one or two years are usually a single visit (e.g. a vagrant Boreal Owl watched by many birders in Central Park in 2004–2005 left 126 records). If yearsSeen is null the species can be at most `uncertain` and is marked `needsYears: true` so the UI can fetch its years and ask again;
  - a species that would be a ghost is `uncertain` with reason 'possible-rename' when some congener looks like its new name: either a newcomer (congener.old = 0 and congener.recent >= 3) or it gained at least half of what this species lost (congener.recent - congener.old x growth >= expected / 2, where growth = family recent / family old, circle totals in the fallback). Rationale: taxonomy changes file old and new records under different names (e.g. Sydney's Grey Fantail was split from the New Zealand Fantail, so old records sit under Rhipidura fuliginosa and new ones under R. albiscapa; Central Park's Common Moorhen became Common Gallinule, Gallinula galeata);
  - a species with recent = 0 and expected >= 1 that fails the old/yearsSeen tests is `uncertain`, with a `reason` saying which test it failed ('single-record', 'few-years', 'years-unknown', 'possible-rename');
  - `uncertain` if recent = 0 and 1 <= expected < 3;
  - `unsurveyed` if recent = 0 and expected < 1.
- Ranking: ghosts first by expected (descending), then uncertain, fading, unsurveyed, present.

Requirements must include property-based tests with fast-check (vitest), at least:
1. Every ghost had old > 0 and recent = 0 (ghosts are a subset of old-only species).
2. Monotonic: adding one recent record to a species never makes its verdict more ghostly (ghost > uncertain > unsurveyed > fading > present is the ghostliness order for recent = 0 vs > 0 cases as defined).
3. Scaling all family recent counts up by k >= 1 never turns a ghost into a non-ghost when recent stays 0 (more effort, same silence = stronger evidence).
4. If family recent = 0 (nobody recorded relatives), a species with recent = 0 is `unsurveyed` (unless the circle fallback applies, which must be marked).
5. Output is deterministic and independent of input order.
6. A ghost always has old >= 2, yearsSeen >= 3, and no newcomer congener or congener that gained half of its expected records.
7. If `congeners` is null, a species that would otherwise be a ghost is `uncertain` with `needsCongeners: true`.
8. The engine never produces the words "extinct", "gone", "lost" or "disappeared" in any label text it returns.
Also a Poisson CDF helper with tests against known values (e.g. P(X<=0; 3) = e^-3).

Tasks: keep them small; write tests first. Do not create UI.
