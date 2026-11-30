# Data honesty

GBIF records are presence-only and uneven: some groups (birds) are recorded far more than others (fungi, insects), and old records include museum specimens with coarse coordinates.

- Treat "no recent record" as evidence only in proportion to recent search effort. The engine measures effort as the recent record count of the species' family in the same circle.
- Expected recent records for a species = its share of its family's old records x the family's recent records. If the species were still there at the same share, the chance of zero recent records is exp(-expected) (Poisson).
- A species is a **ghost** only when that chance is small (expected >= 3, i.e. under 5%). With expected < 1 it is **unsurveyed**. In between it is **uncertain**.
- Filters for every query: `hasCoordinate=true`, `hasGeospatialIssue=false`, `occurrenceStatus=PRESENT`. Drop records whose coordinate uncertainty is larger than the search radius when the field is present.
- Never round an uncertain verdict up to a ghost to make the list longer.
