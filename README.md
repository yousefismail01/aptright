# AptScore

Enter a NYC address, get a sourced report on what the city's records say about
that building. **Phase 0**: address entry, geocoding to BBL, HPD violations, and
one sub-score (Building Condition).

## What Phase 0 does and does not do

Does: verified address entry, BBL resolution, HPD violation history classified
and weighted, per-unit normalization, cure rate, unit-level violation matching,
nearby subway lines and parks with walk-time estimates, and a report where every
figure links to its source record.

Does not: complaints, litigation, evictions, landlord portfolios, neighborhood
percentiles, price fairness, accounts, or the preference survey. Those are
Phases 1–3.

## Getting around

Every report lists the nearest subway stations — which trains, how far, roughly
how long a walk — and the nearest parks. Two things about the data:

- **Stations are grouped by MTA complex, never by name.** "Fordham Rd" is two
  stations 800m apart (B/D on Grand Concourse, 4 on Jerome Av), and Manhattan
  has a "23 St" on six lines. Grouping by name would report the nearer one's
  distance for all of their trains.
- **Parks use a bounding box, not a centroid.** Central Park's centroid is a
  mile from a building on Fifth Avenue that is across the street from it.

Walk times are straight-line distance with a grid detour factor, not routed
directions, and the UI says so. These are presented as facts and are *not*
folded into the score: a commute that suits one renter is wrong for another,
and weighting it properly needs the preferences survey.

## Setup

Requires Node 20+, Python 3.12+, Homebrew.

```bash
brew install postgresql@16 redis && brew services start postgresql@16 && brew services start redis
corepack enable pnpm && pnpm install
python3 -m venv etl/.venv && ./etl/.venv/bin/pip install nycdb pyyaml
make db-tune            # REQUIRED: stock Postgres defaults cannot do this ETL
make etl-bootstrap      # ~2h cold (download-bound); see etl/README.md
make dev                # api on :4000, web on :3000
```

Fresh data afterwards arrives on its own: a daily Vercel Cron pulls only what
the city changed (~1% of rows) and rebuilds only the buildings it touched —
1.3s when nothing changed. To force a full rebuild locally:

```bash
make etl-update         # re-download, reload, rebuild derived tables
```

PostGIS is not required for Phase 0 — nothing here runs a spatial query. It
arrives with Phase 2. `docker-compose.yml` is the reproducible CI/deploy path;
local development uses Homebrew services directly.

## Layout

```
apps/web           Next.js 14 — pages, API routes, and the daily cron
  app/api/         address autocomplete, report, cron/sync
  lib/             db, cache, geosearch, report assembly, sync
packages/scoring   pure scoring engine: no DB, no network, no clock
packages/contracts zod schemas + shared domain helpers
etl/               bootstrap acquisition and loading (runs on a real machine)
db/migrations/     plain numbered SQL
```

There is deliberately **no separate API service**. The endpoints are Next route
handlers in the same app, so hosting is one Vercel project: one build, one cold
start, and no service-to-service hop on every report. See [DEPLOY.md](DEPLOY.md).

**`nycdb` owns the `public` schema; we own `aptscore`.** `nycdb --load` drops and
recreates its tables, so anything we derive must live outside `public` or it is
destroyed on every refresh.

## Four rules this codebase enforces

**1. Every number traces to a source record.** Each violation row links to HPD
Online. The sources panel lists every dataset with its load date. A scored report
nobody can verify is worth nothing.

**2. Absent data is never a good score.** A building missing from HPD renders as
"we could not find this building," not as 100. `scoreBuilding` returns
`value: null` with a reason rather than inventing a number, and the response
type makes that state impossible to ignore.

**3. We report records, not verdicts.** "HPD issued a Class C violation on
2026-04-12" — never "this landlord is negligent." The facts are public records,
which is strong protection; editorializing on top of them is not. Cure rates
computed from fewer than 10 assessable violations are suppressed rather than
published about a named business.

**4. Scoring stays pure.** `packages/scoring` has no database, no network, and
no clock — `asOf` is a parameter. A recency-decayed score that changes between
two calls in one request is a bug nobody can reproduce.

## The scoring trap, in one paragraph

Under Local Law 55, **all pest violations are Class C** — the same hazard class
as no heat in January. Weighting by hazard class alone makes a mouse sighting as
severe as a winter without heat, and pest citations are common enough to swamp
every other signal. So the model is `base[category] × class_mult[class] ×
recency × status_mult`, where `base` deliberately moderates the class multiplier
(`pests: 5` against `heat: 12` and `lead: 15`). Mold has the mirror-image
problem: it escalates to Class C either by real severity or by the owner failing
to file paperwork, and the record cannot tell you which. `packages/scoring` has
a regression test that fails if anyone collapses this back to a class-only
model.

## Data integrity checks

Two scripts guard the numbers, and both run as part of `make etl-refresh`:

- `scripts/verify-scoring-parity.mjs` recomputes weighted load in both SQL and
  TypeScript over real buildings and fails if they disagree by more than 1%.
  The percentile is produced in SQL and the score beside it in TypeScript; if
  those drift the page contradicts itself and nothing else would notice.
- `aptscore.reconcile_dataset_versions()` restates the sources panel from what
  the database actually holds.

Both have caught real regressions. The parity check failed the moment the
scorer switched to a corrected unit count, which is exactly its job.

## Known limits

- **`nta` covers 222,465 of 859,124 buildings.** It comes from violation
  records (PLUTO does not publish NTA), so a building that has never been cited
  has no neighborhood. Harmless for percentile scoring — those buildings score
  at the top regardless — but it is not a general-purpose geography column.
- **7.4% of violations classify as `other`**, a long tail of distinct citations.
- **PLUTO's apartment count is wrong for about 4% of buildings** — the city's
  own tax records list more rent-stabilized apartments than PLUTO lists
  apartments. Where that happens we use the larger figure and say so on the
  report; see `db/migrations/015`.
- **Class I violations are 9.8% of the corpus** and every one predates 2012, so
  the ten-year scoring window excludes them all. They are modelled anyway:
  an unmodelled class produced `NaN` and voided a whole building's score.
- **Rate limiting is in-process.** 60 req/min per IP, held in memory. It does
  not survive a restart or span instances; move it to Redis before running more
  than one replica.
- **The Docker Compose ETL path is untested.** Development ran on Homebrew
  services throughout.

## Calibration

`packages/scoring` maps weighted violation load to 0-100 through a curve whose
constant is **fitted, not chosen**:

```bash
node scripts/calibrate.mjs
```

It samples real buildings, computes their load with the actual scoring
function, and reports the constant that puts the median building at a target
score. Re-run it after changing base weights or category rules — both move the
distribution, and a stale constant produces scores that look authoritative and
mean nothing. Current fit (2026-08-20, 4,000 buildings): p25 95, p50 75, p75 62,
p90 49, p99 36.

## Verify

```bash
make typecheck && make test
```

22 scoring tests and 8 apartment-normalization tests. Several are regression
guards for specific ways this model can be silently broken — collapsing the
category weights into a class-only model, letting HPD-dismissed violations count
against a building, or scoring an unregistered building as clean.
