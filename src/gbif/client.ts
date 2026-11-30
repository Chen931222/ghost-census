/**
 * GBIF queries for one circle and two year windows. Runs in the browser: api.gbif.org sends CORS headers
 * and needs no key. Results are counts only (facets), so one census is a handful of requests.
 */

const API = 'https://api.gbif.org/v1';

export type Circle = { lat: number; lon: number; radiusKm: number };
export type Window = [number, number];
export type Query = Circle & { old: Window; recent: Window };

export type SpeciesInfo = {
  key: number;
  scientificName: string;
  canonicalName: string;
  vernacularName: string | null;
  familyKey: number | null;
  family: string | null;
  genusKey: number | null;
  className: string | null;
  kingdom: string | null;
};

export type RawCensus = {
  query: Query;
  /** speciesKey -> records in each window. */
  speciesOld: Map<number, number>;
  speciesRecent: Map<number, number>;
  /** familyKey -> records in each window (all species of the family). */
  familyOld: Map<number, number>;
  familyRecent: Map<number, number>;
  totalOld: number;
  totalRecent: number;
  /** Species details for the species that were looked up (see `lookupLimit`). */
  info: Map<number, SpeciesInfo>;
  /** How many old-window species there were, and how many were looked up. */
  oldSpeciesCount: number;
  lookedUp: number;
  fetchedAt: string;
  /** Filled in later: years with a record in the old window, and English common names. */
  years: Map<number, number[]>;
  english: Map<number, string>;
  /** genusKey -> species of that genus recorded in the recent window, with old and recent counts. */
  congeners: Map<number, Congener[]>;
  /** Set when the census came from the pre-computed demo cache. */
  cachedOn?: string;
};

/** Rebuilds a census saved by tools/build-demo.ts. */
export function fromCache(j: Record<string, unknown>): RawCensus {
  const m = (v: unknown) => new Map((v as [number, number][]) ?? []);
  const info = new Map((j.info as SpeciesInfo[]).map((i) => [i.key, i] as const));
  return {
    query: j.query as Query,
    speciesOld: m(j.speciesOld),
    speciesRecent: m(j.speciesRecent),
    familyOld: m(j.familyOld),
    familyRecent: m(j.familyRecent),
    totalOld: j.totalOld as number,
    totalRecent: j.totalRecent as number,
    info,
    oldSpeciesCount: j.oldSpeciesCount as number,
    lookedUp: j.lookedUp as number,
    fetchedAt: j.fetchedAt as string,
    years: new Map(Object.entries((j.years as Record<string, number[]>) ?? {}).map(([k, v]) => [Number(k), v])),
    english: new Map(Object.entries((j.english as Record<string, string>) ?? {}).map(([k, v]) => [Number(k), v])),
    congeners: new Map(Object.entries((j.congeners as Record<string, Congener[]>) ?? {}).map(([k, v]) => [Number(k), v])),
    cachedOn: (j.fetchedAt as string).slice(0, 10),
  };
}

const baseParams = (q: Circle, years: Window): Record<string, string> => ({
  geo_distance: `${q.lat.toFixed(4)},${q.lon.toFixed(4)},${q.radiusKm}km`,
  year: `${years[0]},${years[1]}`,
  hasCoordinate: 'true',
  hasGeospatialIssue: 'false',
  occurrenceStatus: 'PRESENT',
});

async function getJson<T>(url: URL | string, signal?: AbortSignal): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(url, signal ? { signal } : {});
    if (res.ok) return (await res.json()) as T;
    if (attempt >= 4 || (res.status !== 429 && res.status < 500)) throw new Error(`GBIF answered ${res.status}`);
    // back off: 0.6 s, 1.2 s, 2.4 s, 4.8 s, with jitter so parallel requests do not retry in step
    const wait = Number(res.headers.get('retry-after')) * 1000 || 600 * 2 ** attempt * (0.75 + Math.random() / 2);
    await new Promise((r) => setTimeout(r, wait));
  }
}

type FacetResponse = { count: number; facets?: { field: string; counts: { name: string; count: number }[] }[] };

async function facet(q: Circle, years: Window, field: 'SPECIES_KEY' | 'FAMILY_KEY', signal?: AbortSignal) {
  const u = new URL(`${API}/occurrence/search`);
  for (const [k, v] of Object.entries({ ...baseParams(q, years), facet: field, facetLimit: '20000', limit: '0' })) u.searchParams.set(k, v);
  const j = await getJson<FacetResponse>(u, signal);
  const m = new Map<number, number>();
  for (const b of j.facets?.[0]?.counts ?? []) m.set(Number(b.name), b.count);
  return { total: j.count, counts: m };
}

const infoCache = new Map<number, SpeciesInfo>();

type SpeciesResponse = {
  key: number;
  scientificName?: string;
  canonicalName?: string;
  vernacularName?: string;
  familyKey?: number;
  family?: string;
  genusKey?: number;
  class?: string;
  kingdom?: string;
};

export async function speciesInfo(key: number, signal?: AbortSignal): Promise<SpeciesInfo> {
  const hit = infoCache.get(key);
  if (hit) return hit;
  const s = await getJson<SpeciesResponse>(`${API}/species/${key}`, signal);
  const info: SpeciesInfo = {
    key,
    scientificName: s.scientificName ?? String(key),
    canonicalName: s.canonicalName ?? s.scientificName ?? String(key),
    vernacularName: s.vernacularName ?? null,
    familyKey: s.familyKey ?? null,
    family: s.family ?? null,
    genusKey: s.genusKey ?? null,
    className: s.class ?? null,
    kingdom: s.kingdom ?? null,
  };
  infoCache.set(key, info);
  return info;
}

/** Runs `fn` over `items` with at most `n` in flight. */
async function pool<T, R>(items: T[], n: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out = new Array<R>(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (i < items.length) {
        const j = i++;
        out[j] = await fn(items[j]!);
      }
    }),
  );
  return out;
}

/**
 * The census: species and family counts in both windows, and details for the `lookupLimit` species with the
 * most old records among those that are rarer now than before (the only ones that can become ghosts or fade).
 */
export async function census(q: Query, opts: { lookupLimit?: number; signal?: AbortSignal; onProgress?: (msg: string) => void } = {}): Promise<RawCensus> {
  const { lookupLimit = 300, signal, onProgress } = opts;
  onProgress?.('Counting records in both windows…');
  const [so, sr, fo, fr] = await Promise.all([
    facet(q, q.old, 'SPECIES_KEY', signal),
    facet(q, q.recent, 'SPECIES_KEY', signal),
    facet(q, q.old, 'FAMILY_KEY', signal),
    facet(q, q.recent, 'FAMILY_KEY', signal),
  ]);
  // candidates: recorded in the old window, and fewer recent records than old ones
  const candidates = [...so.counts.entries()]
    .filter(([k, n]) => (sr.counts.get(k) ?? 0) < n)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .slice(0, lookupLimit)
    .map(([k]) => k);
  onProgress?.(`Reading ${candidates.length} specimen labels…`);
  const infos = await pool(candidates, 6, (k) => speciesInfo(k, signal).catch(() => null));
  const info = new Map<number, SpeciesInfo>();
  for (const x of infos) if (x) info.set(x.key, x);
  return {
    query: q,
    speciesOld: so.counts,
    speciesRecent: sr.counts,
    familyOld: fo.counts,
    familyRecent: fr.counts,
    totalOld: so.total,
    totalRecent: sr.total,
    info,
    oldSpeciesCount: so.counts.size,
    lookedUp: info.size,
    fetchedAt: new Date().toISOString(),
    years: new Map(),
    english: new Map(),
    congeners: new Map(),
  };
}

/** Years a species was recorded in the circle within the old window (ascending); `lastYear` gives the latest. */
export async function yearsSeen(q: Query, speciesKey: number, signal?: AbortSignal): Promise<number[]> {
  const u = new URL(`${API}/occurrence/search`);
  for (const [k, v] of Object.entries({ ...baseParams(q, q.old), speciesKey: String(speciesKey), facet: 'YEAR', facetLimit: '300', limit: '0' })) u.searchParams.set(k, v);
  const j = await getJson<FacetResponse>(u, signal);
  return (j.facets?.[0]?.counts ?? []).map((b) => Number(b.name)).filter(Number.isFinite).sort((a, b) => a - b);
}

export type Congener = { key: number; old: number; recent: number };

/**
 * The species of a genus recorded in the recent window, with their old counts. The engine uses them to spot
 * renames and splits: a ghost whose records reappear under a sibling name.
 */
export async function congeners(q: Query, genusKey: number, speciesOld: Map<number, number>, signal?: AbortSignal): Promise<Congener[]> {
  const u = new URL(`${API}/occurrence/search`);
  for (const [k, v] of Object.entries({ ...baseParams(q, q.recent), genusKey: String(genusKey), facet: 'SPECIES_KEY', facetLimit: '200', limit: '0' })) u.searchParams.set(k, v);
  const j = await getJson<FacetResponse>(u, signal);
  return (j.facets?.[0]?.counts ?? []).map((b) => ({ key: Number(b.name), old: speciesOld.get(Number(b.name)) ?? 0, recent: b.count }));
}

/** Family growth factor (recent / old records), falling back to the whole circle. */
export function growthOf(raw: Pick<RawCensus, 'familyOld' | 'familyRecent' | 'totalOld' | 'totalRecent'>, familyKey: number | null): number {
  const fo = familyKey === null ? 0 : (raw.familyOld.get(familyKey) ?? 0);
  const fr = familyKey === null ? 0 : (raw.familyRecent.get(familyKey) ?? 0);
  return fo > 0 ? fr / fo : raw.totalRecent / Math.max(1, raw.totalOld);
}

/** Last year a species was recorded in the circle within the old window (null if none). */
export async function lastYear(q: Query, speciesKey: number, signal?: AbortSignal): Promise<number | null> {
  const ys = await yearsSeen(q, speciesKey, signal);
  return ys.length ? ys[ys.length - 1]! : null;
}

/** An English common name, if GBIF has one (the species record's own vernacularName can be in any language). */
export async function englishName(speciesKey: number, signal?: AbortSignal): Promise<string | null> {
  const j = await getJson<{ results: { vernacularName: string; language?: string }[] }>(`${API}/species/${speciesKey}/vernacularNames?limit=200`, signal);
  const en = j.results.filter((r) => r.language === 'eng').map((r) => r.vernacularName.trim()).filter(Boolean);
  if (!en.length) return null;
  // the most common spelling among sources, then the shortest
  const tally = new Map<string, number>();
  for (const n of en) tally.set(n.toLowerCase(), (tally.get(n.toLowerCase()) ?? 0) + 1);
  const best = [...tally.entries()].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0]![0];
  return en.find((n) => n.toLowerCase() === best) ?? null;
}

/** Link to the GBIF records behind a verdict. */
export function recordsUrl(q: Query, speciesKey: number): string {
  const u = new URL('https://www.gbif.org/occurrence/search');
  u.searchParams.set('taxon_key', String(speciesKey));
  u.searchParams.set('geo_distance', `${q.lat.toFixed(4)},${q.lon.toFixed(4)},${q.radiusKm}km`);
  u.searchParams.set('has_coordinate', 'true');
  u.searchParams.set('has_geospatial_issue', 'false');
  return u.toString();
}
