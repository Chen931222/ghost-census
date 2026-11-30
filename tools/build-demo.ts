// Pre-computes the census for the example places into public/demo/<id>.json, so the demo opens instantly
// and still works if GBIF is slow. Run: node --experimental-strip-types tools/build-demo.ts
import { writeFileSync } from 'node:fs';
import { census, congeners, englishName, yearsSeen, type Congener, type RawCensus } from '../src/gbif/client.ts';
import { PLACES, OLD, RECENT } from '../src/places.ts';

const toJson = (r: RawCensus, extra: { years: Record<number, number[]>; english: Record<number, string>; congeners: Record<number, Congener[]> }) => ({
  ...r,
  speciesOld: [...r.speciesOld],
  speciesRecent: [...r.speciesRecent],
  familyOld: [...r.familyOld],
  familyRecent: [...r.familyRecent],
  info: [...r.info.values()],
  ...extra,
});

for (const p of PLACES) {
  const q = { lat: p.lat, lon: p.lon, radiusKm: 5, old: OLD, recent: RECENT };
  const raw = await census(q, { onProgress: (m) => console.log(p.id, m) });
  // years and English names for every species with no recent record (the only ones that can be ghosts)
  const silent = [...raw.info.keys()].filter((k) => (raw.speciesRecent.get(k) ?? 0) === 0);
  const years: Record<number, number[]> = {};
  const english: Record<number, string> = {};
  let i = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (i < silent.length) {
      const k = silent[i++]!;
      const [ys, en] = await Promise.all([yearsSeen(q, k).catch(() => null), englishName(k).catch(() => null)]);
      await new Promise((r) => setTimeout(r, 60));
      if (Array.isArray(ys)) years[k] = ys;
      if (en) english[k] = en;
    }
  }));
  // congeners (same genus, recorded recently) for the genera of silent species
  const genera = [...new Set(silent.map((k) => raw.info.get(k)?.genusKey).filter((g): g is number => typeof g === 'number'))];
  const cong: Record<number, Congener[]> = {};
  let g = 0;
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (g < genera.length) {
      const key = genera[g++]!;
      const n = await congeners(q, key, raw.speciesOld).catch(() => null);
      if (n) cong[key] = n;
    }
  }));
  writeFileSync(`public/demo/${p.id}.json`, JSON.stringify(toJson(raw, { years, english, congeners: cong })));
  console.log(p.id, 'species', raw.oldSpeciesCount, 'silent', silent.length, 'with years', Object.keys(years).length);
}
