import 'leaflet/dist/leaflet.css';
import '@fontsource/ibm-plex-serif/400.css';
import '@fontsource/ibm-plex-serif/400-italic.css';
import '@fontsource/ibm-plex-serif/600.css';
import '@fontsource/ibm-plex-sans-condensed/400.css';
import '@fontsource/ibm-plex-sans-condensed/600.css';
import './style.css';
import L from 'leaflet';
import { census, congeners, englishName, fromCache, recordsUrl, yearsSeen, type Query, type RawCensus } from './gbif/client.ts';
import { judgeAll, type Verdict } from './ui/dev-engine.ts';

import { OLD, PLACES, RECENT } from './places.ts';
const NOW = new Date().getFullYear();

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <header class="mast">
    <h1>Ghost Census</h1>
    <p class="lede">Click anywhere on the map. The drawer fills with species recorded there before ${OLD[1] + 1} and not once since ${RECENT[0]}, though people kept recording their relatives all around them.</p>
  </header>
  <main class="desk">
    <section class="atlas" aria-label="Choose a place">
      <div id="map" class="map" role="application" aria-label="Map: click to census a circle around that point"></div>
      <div class="controls">
        <label class="ctl">Radius
          <select id="radius">
            <option value="1">1 km</option>
            <option value="5" selected>5 km</option>
            <option value="25">25 km</option>
          </select>
        </label>
        <span class="ctl-note">Old ${OLD[0]}–${OLD[1]} · recent ${RECENT[0]}–${RECENT[1]}</span>
      </div>
      <p class="places" aria-label="Example places">
        ${PLACES.map((p) => `<button type="button" class="place" data-id="${p.id}">${p.name}</button>`).join('')}
      </p>
    </section>
    <section class="drawer" aria-live="polite" aria-busy="false">
      <p class="status" id="status">Opening a drawer…</p>
      <ul class="key" aria-label="How to read a label">
        <li><span class="key-card"></span>Ink fades with the years since the last record</li>
        <li><span class="key-card key-faint"></span>Faint: silent for decades</li>
        <li><span class="key-card key-blank"></span>Blank: nobody recorded its relatives lately either</li>
      </ul>
      <div id="labels"></div>
    </section>
  </main>
  <footer class="colophon">
    Occurrence data from <a href="https://www.gbif.org">GBIF.org</a> (records under CC0, CC BY and CC BY-NC licences; see each record).
    Map © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors.
    No record is not the same as no species: a ghost here means people recorded its relatives and not it.
  </footer>
`;

const map = L.map('map', { zoomControl: true, worldCopyJump: true }).setView([24.1477, 120.6736], 10);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
let circle: L.Circle | null = null;

const statusEl = document.getElementById('status')!;
const labelsEl = document.getElementById('labels')!;
const drawer = document.querySelector<HTMLElement>('.drawer')!;
const radiusEl = document.getElementById('radius') as HTMLSelectElement;
let controller: AbortController | null = null;
let current: { lat: number; lon: number } | null = null;

const REASON: Record<string, string> = {
  'single-record': 'Only one old record: could have been a visitor or a misidentification.',
  'few-years': 'Old records come from only one or two years: probably a single visit.',
  'years-unknown': 'Still reading which years it was recorded.',
  'congeners-unknown': 'Still checking its relatives under other names.',
  'possible-rename': 'A sister species took over its records here: likely renamed or split, not missing.',
};
const fmt = (n: number) => (n >= 10 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1));
const pct = (p: number) => (p < 0.001 ? '<0.1%' : p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function verdicts(raw: RawCensus): Verdict[] {
  const species = [...raw.info.values()].map((i) => ({
    speciesKey: i.key,
    familyKey: i.familyKey,
    old: raw.speciesOld.get(i.key) ?? 0,
    recent: raw.speciesRecent.get(i.key) ?? 0,
    yearsSeen: raw.years.has(i.key) ? raw.years.get(i.key)!.length : null,
    congeners: i.genusKey === null ? [] : (raw.congeners.get(i.genusKey) ?? null),
  }));
  const families = new Map<number, { old: number; recent: number }>();
  for (const [k, n] of raw.familyOld) families.set(k, { old: n, recent: raw.familyRecent.get(k) ?? 0 });
  for (const [k, n] of raw.familyRecent) if (!families.has(k)) families.set(k, { old: 0, recent: n });
  return judgeAll(species, families, { old: raw.totalOld, recent: raw.totalRecent });
}

function labelHtml(raw: RawCensus, v: Verdict): string {
  const i = raw.info.get(v.speciesKey)!;
  const q = raw.query;
  const en = raw.english.get(v.speciesKey);
  const common = `<span class="common">${en ? esc(en) : ''}</span>`;
  const ys = raw.years.get(v.speciesKey);
  const last = ys?.length ? ys[ys.length - 1]! : null;
  // ink fades with time since the last record: 1900 faint, recent dark
  const ink = last === null ? 0.85 : 0.95 - Math.max(0, Math.min(1, (NOW - last) / (NOW - OLD[0]))) * 0.6;
  const since =
    v.kind === 'unsurveyed'
      ? 'Relatives not recorded here lately either'
      : last !== null
        ? `No record here since ${last}`
        : v.needsYears
          ? 'Reading the old ledgers…'
          : 'No recent record here';
  const yearsLine = ys?.length ? `<div><dt>Years with records</dt><dd>${ys.length}</dd></div>` : '';
  const where = [i.family, i.className].filter(Boolean).join(' · ');
  return `
    <article class="label label-${v.kind}" style="--ink:${ink.toFixed(2)}">
      <p class="catalogue">GBIF ${v.speciesKey}</p>
      <h3><i>${esc(i.canonicalName)}</i>${common}</h3>
      <p class="taxon">${esc(where)}</p>
      <p class="since">${since}</p>
      ${v.kind === 'uncertain' && v.reason ? `<p class="why">${REASON[v.reason] ?? ''}</p>` : ''}
      <dl class="figures">
        <div><dt>Records ${q.old[0]}–${q.old[1]}</dt><dd>${v.old}</dd></div>
        ${yearsLine}
        <div><dt>Expected since ${q.recent[0]}</dt><dd>${fmt(v.expected)}</dd></div>
        <div><dt>Chance of none, if still here</dt><dd>${pct(v.pZero)}</dd></div>
      </dl>
      <a class="evidence" href="${recordsUrl(q, v.speciesKey)}" target="_blank" rel="noopener">GBIF records</a>
    </article>`;
}

function render(raw: RawCensus) {
  const vs = verdicts(raw);
  const by = (k: Verdict['kind']) => vs.filter((v) => v.kind === k).sort((a, b) => b.expected - a.expected || a.speciesKey - b.speciesKey);
  const ghosts = by('ghost');
  const uncertain = by('uncertain');
  const unsurveyed = by('unsurveyed');
  const place = PLACES.find((p) => Math.abs(p.lat - raw.query.lat) < 1e-3 && Math.abs(p.lon - raw.query.lon) < 1e-3)?.name;
  statusEl.innerHTML = `
    <b>${ghosts.length}</b> ${ghosts.length === 1 ? 'ghost' : 'ghosts'} within ${raw.query.radiusKm} km of ${place ?? `${raw.query.lat.toFixed(3)}, ${raw.query.lon.toFixed(3)}`}.
    ${raw.oldSpeciesCount.toLocaleString('en-US')} species were recorded here in ${raw.query.old[0]}–${raw.query.old[1]};
    the ${raw.lookedUp} with fewer records now than then were weighed against their families.
    ${uncertain.length} more are uncertain, ${unsurveyed.length} unsurveyed.
    ${raw.cachedOn ? `<span class="cached">Saved drawer, counted on ${raw.cachedOn}.</span>` : ''}`;
  labelsEl.innerHTML = `
    ${ghosts.length ? `<h2 class="tray">Ghosts</h2><div class="tray-grid">${ghosts.map((v) => labelHtml(raw, v)).join('')}</div>` : '<p class="empty">No ghosts: everything recorded here before has been recorded again, or nobody has been looking.</p>'}
    ${uncertain.length ? `<h2 class="tray">Uncertain</h2><div class="tray-grid">${uncertain.slice(0, 24).map((v) => labelHtml(raw, v)).join('')}</div>` : ''}
    ${unsurveyed.length ? `<details class="blank"><summary>${unsurveyed.length} blank labels: nobody recorded their relatives here lately</summary><div class="tray-grid">${unsurveyed.slice(0, 48).map((v) => labelHtml(raw, v)).join('')}</div></details>` : ''}`;
  return vs;
}

/** Live censuses: fetch years and English names for the species that could be ghosts, then judge again. */
async function enrich(raw: RawCensus, vs: Verdict[]) {
  const want = vs
    .filter((v) => v.recent === 0 && v.expected >= 1 && !raw.years.has(v.speciesKey))
    .sort((a, b) => b.expected - a.expected)
    .slice(0, 60);
  if (!want.length) return;
  const signal = controller?.signal;
  let i = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < want.length) {
        const v = want[i++]!;
        const [ys, en] = await Promise.all([yearsSeen(raw.query, v.speciesKey, signal).catch(() => null), englishName(v.speciesKey, signal).catch(() => null)]);
        if (ys) raw.years.set(v.speciesKey, ys);
        if (en) raw.english.set(v.speciesKey, en);
        const g = raw.info.get(v.speciesKey)?.genusKey;
        if (typeof g === 'number' && !raw.congeners.has(g)) {
          const n = await congeners(raw.query, g, raw.speciesOld, signal).catch(() => null);
          if (n) raw.congeners.set(g, n);
        }
      }
    }),
  );
  if (!signal?.aborted) render(raw);
}

async function run(lat: number, lon: number) {
  current = { lat, lon };
  controller?.abort();
  controller = new AbortController();
  const radiusKm = Number(radiusEl.value);
  circle?.remove();
  circle = L.circle([lat, lon], { radius: radiusKm * 1000, color: '#c9a86a', weight: 1.5, fillOpacity: 0.06 }).addTo(map);
  const q: Query = { lat, lon, radiusKm, old: OLD, recent: RECENT };
  drawer.setAttribute('aria-busy', 'true');
  labelsEl.innerHTML = '';
  try {
    const raw = await census(q, { signal: controller.signal, onProgress: (m) => (statusEl.textContent = m) });
    const vs = render(raw);
    await enrich(raw, vs);
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    statusEl.textContent = `GBIF did not answer (${(e as Error).message}). Try again in a moment, or open one of the example drawers.`;
  } finally {
    drawer.setAttribute('aria-busy', 'false');
  }
}

map.on('click', (e: L.LeafletMouseEvent) => {
  markPlace(null);
  remember({ lat: e.latlng.lat.toFixed(4), lon: e.latlng.lng.toFixed(4), r: radiusEl.value });
  void run(e.latlng.lat, e.latlng.lng);
});
radiusEl.addEventListener('change', () => current && void run(current.lat, current.lon));
const placeButtons = document.querySelectorAll<HTMLButtonElement>('.place');
function markPlace(id: string | null) {
  placeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === id)));
}
function remember(params: Record<string, string>) {
  const u = new URL(location.href);
  u.search = new URLSearchParams(params).toString();
  history.replaceState(null, '', u);
}
placeButtons.forEach((b) =>
  b.addEventListener('click', () => {
    const p = PLACES.find((x) => x.id === b.dataset.id)!;
    markPlace(p.id);
    remember({ place: p.id });
    map.setView([p.lat, p.lon], 11);
    if (radiusEl.value !== '5') return void run(p.lat, p.lon);
    void openCached(p.id, p.lat, p.lon);
  }),
);

/** The example places open from the saved drawers (counted ahead of time), so the demo never waits on GBIF. */
async function openCached(id: string, lat: number, lon: number) {
  controller?.abort();
  controller = new AbortController();
  current = { lat, lon };
  circle?.remove();
  circle = L.circle([lat, lon], { radius: 5000, color: '#c9a86a', weight: 1.5, fillOpacity: 0.06 }).addTo(map);
  try {
    const res = await fetch(`/demo/${id}.json`);
    if (!res.ok) throw new Error(String(res.status));
    render(fromCache((await res.json()) as Record<string, unknown>));
  } catch {
    void run(lat, lon);
  }
}

// open the drawer named in the URL (?place=kew, or ?lat=..&lon=..&r=..), else Kew, so the first view is never empty
{
  const params = new URLSearchParams(location.search);
  const lat = Number(params.get('lat'));
  const lon = Number(params.get('lon'));
  const r = params.get('r');
  if (r && ['1', '5', '25'].includes(r)) radiusEl.value = r;
  if (params.has('lat') && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    map.setView([lat, lon], 11);
    void run(lat, lon);
  } else {
    const p = PLACES.find((x) => x.id === params.get('place')) ?? PLACES.find((x) => x.id === 'kew')!;
    markPlace(p.id);
    map.setView([p.lat, p.lon], 11);
    void openCached(p.id, p.lat, p.lon);
  }
}
