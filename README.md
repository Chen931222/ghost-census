# Ghost Census

**Click anywhere on Earth. Ghost Census opens a specimen drawer of the species recorded there before 2006 and not once since 2016 — but only those whose relatives people kept recording, so the silence means something.**

Live: https://ghost-census-ashy.vercel.app · Kiroween 2026, Costume Contest

![A drawer of specimen labels for Kew, London](docs/drawer.png)

## Who it is for

People who already record wildlife: iNaturalist and eBird observers, field-course students, and the volunteers who go out to fill gaps on the map. A ghost is a lead: a species someone found here, that the crowds of recent observers around it have not reported. Go and look.

We have no evidence yet that these observers want this list (see Limits).

## What already exists, and what this adds

Lists of "longest since last seen" are not new:

- **eBird** region bird lists can be sorted by last observation. Birds only, and by county or region.
- **[gbif-extinct](https://github.com/HannesOberreiter/gbif-extinct)** shows the latest GBIF record of each taxon, per country.
- **[WildGap](https://devpost.com/software/wildgap)** (a 2026 hackathon project) compares the last 12 months of GBIF records with the 36 before, by group of organisms, to plan a field hour.
- **Taiwan's TBN gap map** shows which grid cells have no records at all, and asks people to go and fill them.
- Ecologists compare two time periods with Telfer's index or Frescalo (the R package `sparta`).

A plain last-seen list fills up with one-off visitors and renamed species. Ghost Census adds the sorting-out: any group of organisms, a circle of 1 to 25 km anywhere, and three tests that remove false ghosts, with the reason printed on each label. No R, no account; it runs in the browser when you click.

## What it does

- Pick a place (or one of five saved drawers: Taichung, Central Park, Kew, Sydney, Hong Kong) and a radius (1, 5 or 25 km).
- It counts every GBIF occurrence record in the circle for an old window (1900–2005) and a recent one (2016–now), by species and by family.
- Each species with fewer records now than before is weighed against its family:
  **expected recent records = its share of the family's old records × the family's recent records.**
  If it were still there at the same share, the chance of seeing it zero times is e^-expected (Poisson).
- Labels:
  - **Ghost**: no recent record, at least 3 expected, recorded in 3+ different years, and no sister species that looks like its new name.
  - **Uncertain**: the silence is suspicious but one test fails, and the label says which.
  - **Blank**: nobody recorded its relatives here lately either. Unsurveyed, not missing.
- The ink on a label fades with the years since its last record. Every number behind a verdict is on the label, and every label links to the GBIF records.
- It never says *extinct*. No record is not no species.

## The false ghosts we had to exorcise

The first version found 112 ghosts within 5 km of central Taichung. Most of them were not real. Each fix below is a rule in the engine and a property test:

1. **Nobody was looking.** Sydney had 4,946 "missing" species: fungi and insects that simply were not recorded recently. Fix: weigh each species by its family's recent records; if relatives are not recorded either, the label is blank.
2. **One famous visitor.** Central Park's top ghost was a Boreal Owl with 126 old records — all from 2004–2005, one vagrant watched by many birders. Fix: a ghost needs records from at least 3 different years, and more than one record.
3. **Renamed, not missing.** Sydney's "New Zealand Fantail" stopped being recorded because Australia's Grey Fantail was split off as *Rhipidura albiscapa*; Taichung's Western Yellow Wagtail because Eastern Yellow Wagtail was split off. Fix: if a sister species in the same genus is new in the area, or gained at least half the records the ghost lost, the ghost is downgraded to "possibly renamed".

After the fixes: Taichung 5, Central Park 5, Kew 24, Sydney 55, Hong Kong 2 (saved drawers, counted 2026-11-30). Kew's list includes the Garden Tiger moth, recorded in 13 different years before 1995 and not since.

## How it was built with Kiro

<!-- filled in on 2026-12-01 after the Kiro spec runs -->
- **Steering** (`.kiro/steering/`): `product.md` (never say extinct; every verdict shows its evidence), `data-honesty.md` (effort-weighted verdicts, what counts as a ghost), `tech.md`, `structure.md`.
- **Spec** `ghost-verdict-engine` (`.kiro/specs/`): requirements, design and tasks for the pure verdict engine, with property-based tests (fast-check) for the rules above.
- **Hooks**: _to be listed_.
- **Who wrote what**: _to be listed honestly: Kiro wrote the engine and its tests from the spec; Claude Code (another AI agent) wrote the GBIF client, the map and label UI and the demo cache, because the free Kiro plan has 50 credits a month._

## Data and credit

Occurrence data from [GBIF.org](https://www.gbif.org) via the public API (no key), filtered to records with coordinates, no geospatial issues and status PRESENT. Records are under CC0, CC BY and CC BY-NC; follow the GBIF links for each record's licence and citation. Map © OpenStreetMap contributors.

## Limits

- GBIF is presence-only and uneven. A ghost is a reason to look, not a finding.
- Only the 300 species with the most old records among those rarer now are weighed (to keep it quick in a browser).
- Old specimens can carry coarse coordinates; the radius filter cannot catch all of them.
- Family effort is a rough proxy: within a family, some species are far easier to notice than others. This is a browser-sized relative of Telfer's two-period comparison, not an occupancy model.
- GBIF does not hold everything. In Taiwan the national network (TBN) holds more records than GBIF does, and eBird data reaches GBIF about a year late (none for 2026 on 2026-11-30). A ghost here may have recent records elsewhere: check the local database before you go.
- Tested by the author only.

## Run it

```
npm install
npm run dev      # http://localhost:5192
npm test         # engine unit and property tests
node --experimental-strip-types tools/build-demo.ts   # rebuild the saved drawers
```

MIT licence.
