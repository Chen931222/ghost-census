import 'leaflet/dist/leaflet.css';
import '@fontsource/ibm-plex-serif/400.css';
import '@fontsource/ibm-plex-serif/400-italic.css';
import '@fontsource/ibm-plex-serif/600.css';
import '@fontsource/ibm-plex-sans-condensed/400.css';
import '@fontsource/ibm-plex-sans-condensed/600.css';
import './style.css';
import L from 'leaflet';
import { census, englishName, lastYear, recordsUrl, type Query, type RawCensus } from './gbif/client.ts';
import { judgeAll, type Verdict } from './ui/dev-engine.ts';

const OLD: [number, number] = [1900, 2005];
const NOW = new Date().getFullYear();
const RECENT: [number, number] = [2016, NOW];
const PLACES: { id: string; name: string; lat: number; lon: number }[] = [
  { id: 'taichung', name: 'Taichung', lat: 24.1477, lon: 120.6736 },
  { id: 'centralpark', name: 'Central Park', lat: 40.7829, lon: -73.9654 },
  { id: 'kew', name: 'Kew, London', lat: 51.4787, lon: -0.2956 },
  { id: 'sydney', name: 'Sydney', lat: -33.8688, lon: 151.2093 },
  { id: 'hongkong', name: 'Hong Kong', lat: 22.3193, lon: 114.1694 },
];

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `
  <header class="mast">
    <h1>Ghost Census</h1>
    <p class="lede">Pick a place. These species were recorded there before ${OLD[1] + 1} and not once since ${RECENT[0]}, though people kept recording their relatives.</p>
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
      <p class="status" id="status">Click anywhere on the map, or open one of the drawers below it.</p>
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

const fmt = (n: number) => (n >= 10 ? Math.round(n).toLocaleString('en-US') : n.toFixed(1));
const pct = (p: number) => (p < 0.001 ? '<0.1%' : p < 0.01 ? `${(p * 100).toFixed(1)}%` : `${Math.round(p * 100)}%`);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

function verdicts(raw: RawCensus): Verdict[] {
  const species = [...raw.info.values()].map((i) => ({
    speciesKey: i.key,
    familyKey: i.familyKey,
    old: raw.speciesOld.get(i.key) ?? 0,
    recent: raw.speciesRecent.get(i.key) ?? 0,
  }));
  const families = new Map<number, { old: number; recent: number }>();
  for (const [k, n] of raw.familyOld) families.set(k, { old: n, recent: raw.familyRecent.get(k) ?? 0 });
  for (const [k, n] of raw.familyRecent) if (!families.has(k)) families.set(k, { old: 0, recent: n });
  return judgeAll(species, families, { old: raw.totalOld, recent: raw.totalRecent });
}

function labelHtml(raw: RawCensus, v: Verdict): string {
  const i = raw.info.get(v.speciesKey)!;
  const q = raw.query;
  const common = `<span class="common" data-common="${v.speciesKey}"></span>`;
  const where = [i.family, i.className].filter(Boolean).join(' · ');
  return `
    <article class="label label-${v.kind}" data-key="${v.speciesKey}" style="--ink:${v.kind === 'ghost' ? 0.92 : 0.8}">
      <h3><i>${esc(i.canonicalName)}</i>${common}</h3>
      <p class="taxon">${esc(where)}</p>
      <p class="since" data-since="${v.speciesKey}">${v.kind === 'unsurveyed' ? 'Relatives not recorded here lately either' : 'No record here since …'}</p>
      <dl class="figures">
        <div><dt>Records ${q.old[0]}–${q.old[1]}</dt><dd>${v.old}</dd></div>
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
    ${uncertain.length} more are uncertain, ${unsurveyed.length} unsurveyed.`;
  labelsEl.innerHTML = `
    ${ghosts.length ? `<h2 class="tray">Ghosts</h2><div class="tray-grid">${ghosts.map((v) => labelHtml(raw, v)).join('')}</div>` : '<p class="empty">No ghosts: everything recorded here before has been recorded again, or nobody has been looking.</p>'}
    ${uncertain.length ? `<h2 class="tray">Uncertain</h2><div class="tray-grid">${uncertain.slice(0, 24).map((v) => labelHtml(raw, v)).join('')}</div>` : ''}
    ${unsurveyed.length ? `<details class="blank"><summary>${unsurveyed.length} blank labels: nobody recorded their relatives here lately</summary><div class="tray-grid">${unsurveyed.slice(0, 48).map((v) => labelHtml(raw, v)).join('')}</div></details>` : ''}`;
  void fillYears(raw, ghosts.slice(0, 30).concat(uncertain.slice(0, 12)));
}

async function fillYears(raw: RawCensus, vs: Verdict[]) {
  const signal = controller?.signal;
  let i = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (i < vs.length) {
        const v = vs[i++]!;
        const [y, en] = await Promise.all([lastYear(raw.query, v.speciesKey, signal).catch(() => null), englishName(v.speciesKey, signal).catch(() => null)]);
        const commonEl = labelsEl.querySelector<HTMLElement>(`[data-common="${v.speciesKey}"]`);
        if (commonEl && en) commonEl.textContent = en;
        const el = labelsEl.querySelector<HTMLElement>(`[data-since="${v.speciesKey}"]`);
        const card = labelsEl.querySelector<HTMLElement>(`[data-key="${v.speciesKey}"]`);
        if (!el || !card) continue;
        if (y === null) {
          el.textContent = 'Last record year not given';
          continue;
        }
        el.textContent = `No record here since ${y}`;
        // ink fades with time since the last record: 1900 faint, last year dark
        const age = Math.max(0, Math.min(1, (NOW - y) / (NOW - OLD[0])));
        card.style.setProperty('--ink', String(0.95 - age * 0.6));
      }
    }),
  );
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
    render(raw);
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    statusEl.textContent = `GBIF did not answer (${(e as Error).message}). Try again in a moment, or open one of the example drawers.`;
  } finally {
    drawer.setAttribute('aria-busy', 'false');
  }
}

map.on('click', (e: L.LeafletMouseEvent) => void run(e.latlng.lat, e.latlng.lng));
radiusEl.addEventListener('change', () => current && void run(current.lat, current.lon));
document.querySelectorAll<HTMLButtonElement>('.place').forEach((b) =>
  b.addEventListener('click', () => {
    const p = PLACES.find((x) => x.id === b.dataset.id)!;
    map.setView([p.lat, p.lon], 11);
    void run(p.lat, p.lon);
  }),
);
