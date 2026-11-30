// TEMPORARY stand-in used only while building the UI on 2026-11-30, before Kiro implements
// src/engine/verdict.ts from the ghost-verdict-engine spec. Deleted once the real engine lands.
export type Kind = 'ghost' | 'uncertain' | 'unsurveyed' | 'fading' | 'present';
export type Verdict = { speciesKey: number; kind: Kind; expected: number; pZero: number; old: number; recent: number; effortSource: 'family' | 'circle' };
export function judgeAll(
  species: { speciesKey: number; familyKey: number | null; old: number; recent: number }[],
  families: Map<number, { old: number; recent: number }>,
  circle: { old: number; recent: number },
): Verdict[] {
  return species.map((s) => {
    const f = s.familyKey === null ? undefined : families.get(s.familyKey);
    const useCircle = !f || f.old === 0;
    const base = useCircle ? circle : f;
    const expected = (s.old / base.old) * base.recent;
    const kind: Kind = s.recent > 0 ? 'present' : expected >= 3 ? 'ghost' : expected >= 1 ? 'uncertain' : 'unsurveyed';
    return { speciesKey: s.speciesKey, kind, expected, pZero: Math.exp(-expected), old: s.old, recent: s.recent, effortSource: useCircle ? 'circle' : 'family' };
  });
}
