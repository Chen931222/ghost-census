// TEMPORARY stand-in used only while building the UI on 2026-11-30, before Kiro implements
// src/engine/verdict.ts from the ghost-verdict-engine spec. Deleted once the real engine lands.
export type Kind = 'ghost' | 'uncertain' | 'unsurveyed' | 'fading' | 'present';
export type Verdict = { speciesKey: number; kind: Kind; expected: number; pZero: number; old: number; recent: number; effortSource: 'family' | 'circle'; needsYears: boolean; reason?: string };
type Sp = { speciesKey: number; familyKey: number | null; old: number; recent: number; yearsSeen: number | null; congeners: { key: number; old: number; recent: number }[] | null };
export function judgeAll(species: Sp[], families: Map<number, { old: number; recent: number }>, circle: { old: number; recent: number }): Verdict[] {
  return species.map((s) => {
    const f = s.familyKey === null ? undefined : families.get(s.familyKey);
    const useCircle = !f || f.old === 0;
    const base = useCircle ? circle : f;
    const growth = base.recent / base.old;
    const expected = s.old * growth;
    let kind: Kind = 'present';
    let reason: string | undefined;
    if (s.recent === 0) {
      if (expected < 1) kind = 'unsurveyed';
      else if (expected < 3) kind = 'uncertain';
      else if (s.old < 2) (kind = 'uncertain'), (reason = 'single-record');
      else if ((s.yearsSeen ?? 0) < 3) (kind = 'uncertain'), (reason = s.yearsSeen === null ? 'years-unknown' : 'few-years');
      else if (s.congeners === null) (kind = 'uncertain'), (reason = 'congeners-unknown');
      else if (s.congeners.some((c) => c.key !== s.speciesKey && ((c.old === 0 && c.recent >= 3) || c.recent - c.old * growth >= expected / 2))) (kind = 'uncertain'), (reason = 'possible-rename');
      else kind = 'ghost';
    }
    return { speciesKey: s.speciesKey, kind, expected, pZero: Math.exp(-expected), old: s.old, recent: s.recent, effortSource: useCircle ? 'circle' : 'family', needsYears: s.recent === 0 && expected >= 3 && s.yearsSeen === null, ...(reason ? { reason } : {}) };
  });
}
