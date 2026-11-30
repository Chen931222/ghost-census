// Day-1 probe: can the browser-side approach work? Times GBIF facet queries for a few demo places.
const API = 'https://api.gbif.org/v1/occurrence/search';
const places = { taichung: [24.1477, 120.6736], centralpark: [40.7829, -73.9654], kew: [51.4787, -0.2956], sydney: [-33.8688, 151.2093], hongkong: [22.3193, 114.1694] };
const R = '5km';
async function facet(lat, lon, years, field) {
  const u = new URL(API);
  Object.entries({ geo_distance: `${lat},${lon},${R}`, year: years, facet: field, facetLimit: '20000', limit: '0', hasGeospatialIssue: 'false', hasCoordinate: 'true', occurrenceStatus: 'PRESENT' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const t = performance.now();
  const r = await fetch(u);
  const j = await r.json();
  return { ms: Math.round(performance.now() - t), count: j.count, buckets: j.facets?.[0]?.counts ?? [], cors: r.headers.get('access-control-allow-origin') };
}
for (const [name, [lat, lon]] of Object.entries(places)) {
  const [old, recent, oldFam, recFam] = await Promise.all([
    facet(lat, lon, '1900,2005', 'speciesKey'), facet(lat, lon, '2016,2026', 'speciesKey'),
    facet(lat, lon, '1900,2005', 'familyKey'), facet(lat, lon, '2016,2026', 'familyKey')]);
  const rec = new Set(recent.buckets.map((b) => b.name));
  const gone = old.buckets.filter((b) => !rec.has(b.name));
  console.log(name, { oldSpecies: old.buckets.length, recentSpecies: recent.buckets.length, gone: gone.length, oldRecords: old.count, recentRecords: recent.count, families: [oldFam.buckets.length, recFam.buckets.length], ms: [old.ms, recent.ms, oldFam.ms, recFam.ms], cors: old.cors });
  if (name === 'taichung') {
    const keys = gone.sort((a, b) => b.count - a.count).slice(0, 120).map((b) => b.name);
    const t = performance.now();
    const sp = await Promise.all(keys.map((k) => fetch(`https://api.gbif.org/v1/species/${k}`).then((r) => r.json())));
    console.log('species lookups', keys.length, Math.round(performance.now() - t), 'ms');
    const recFamCount = Object.fromEntries(recFam.buckets.map((b) => [b.name, b.count]));
    console.log(sp.slice(0, 12).map((s) => `${s.scientificName} | ${s.kingdom}/${s.class}/${s.family} | famRecent=${recFamCount[String(s.familyKey)] ?? 0} | oldN=${gone.find((g) => g.name == String(s.key))?.count}`).join('\n'));
  }
}
