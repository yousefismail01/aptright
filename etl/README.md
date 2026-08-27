# ETL

Loads NYC housing data into Postgres. Phase 0 uses three sources.

| Dataset | Table(s) | Loader | Rows |
|---|---|---|---|
| `hpd_violations` | `public.hpd_violations` | nycdb | ~11.2M |
| `hpd_registrations` | `public.hpd_registrations`, `public.hpd_contacts` | nycdb | ~204k + ~810k |
| PLUTO | `aptright.pluto` | `load_pluto.sh` (not nycdb) | ~859k |

`hpd_complaints` is **not** loaded in Phase 0. It is ~13M rows and roughly 70% of
total load time, and nothing in Phase 0 reads it — the Building Condition
sub-score uses violations only. Because it is absent, no `hpd_complaints` row
exists in `aptright.dataset_versions`, and the report renders "not loaded"
rather than implying a building has no complaints.

## Measured cost of a cold bootstrap

Measured on an M-series Mac, home broadband, 2026-08-20.

**Download — 1h50m wall clock**, all four files in parallel:

| File | Size | Lines | Time |
|---|---|---|---|
| `hpd_registrations.csv` | 20 MB | 203,888 | 21s |
| `hpd_contacts.csv` | 68 MB | 810,495 | 65s |
| `pluto_latest.csv` | 319 MB | 858,603 | 81m |
| `hpd_violations.csv` | 4.9 GB | 11,175,407 | 108m |

**Load — roughly 15 minutes:** PLUTO ~20s, registrations + contacts ~2m,
violations ~12m.

**Refresh — 16 minutes** (`make etl-refresh`), with per-step timings printed as
NOTICEs:

| Step | Time |
|---|---|
| classify + insert 11.2M violations | 15m06s |
| rebuild indexes | 21s |
| per-BBL aggregates | 27s |
| coverage report | ~10s |

**Run `make db-tune` first.** Under stock Postgres defaults this refresh
degraded from 11 minutes to over 90, and eventually ordinary queries began
timing out. The cause was checkpoint thrashing, not the SQL: `max_wal_size`
defaults to 1GB and the refresh writes a ~4GB table, forcing a full buffer-pool
flush every gigabyte. See `db/postgresql.tuning.conf`.

**Disk:** ~5.3 GB of CSVs under `etl/data/` (safe to delete after loading) plus
the Postgres database itself.

## Two deviations from the plan, and why

**1. We do not use `nycdb --download`.**
Socrata generates these CSV exports on the fly. They arrive with no
`Content-Length`, they ignore `Range` requests (a byte-range request returns
`200` with the whole file, not `206`, so resume is impossible), and they stall
dead for minutes — a real run stalled at 135 MB into PLUTO and hung indefinitely,
because nycdb's downloader has no stall detection. `download.sh` aborts when
throughput drops below 20 KB/s for 45s and retries the file, and callers run the
four downloads in parallel so one slow file does not serialize the others.

**2. We do not use nycdb for PLUTO.**
DCP changes PLUTO's columns almost every release. nycdb 0.4.1 (the current PyPI
release) predates the version the city now serves: `block` is now `tax block`,
`communityboard` is now `community board`, `censustract2010` is now
`census tract 2010`, and `affresfar`, `mnffar`, `mihopt1`–`mihopt4` and
`transitzone` are new. nycdb aborts the entire load on an unknown column, so
every PLUTO release would break the pipeline.

`load_pluto.sh` stages all 108 columns as text and projects the six we actually
use (`bbl`, `unitsres`, `unitstotal`, `yearbuilt`, `bldgclass`, `numfloors`).
New or renamed columns become a non-event. It is also faster: 20 seconds.

The HPD datasets still load through nycdb, which handles their typing and
cleaning well and has not drifted.

## Updating

```bash
make etl-update      # re-download everything, reload, rebuild derived tables
```

The city publishes HPD violations **daily**, registrations continuously, and
PLUTO **a few times a year**, so weekly is a sensible cadence. There is no
scheduler in the repo — pick cron, a compose service, or CI depending on where
this runs.

Three things make an update safe to repeat, each of which had to be fixed:

**Downloads must be forced.** `download.sh` keeps an existing file by default so
an interrupted cold start can resume without re-fetching 5.3GB. That is exactly
wrong for an update, so `make etl-update` passes `--force`. Reusing a months-old
CSV and stamping the report with today's date is the worst failure this ETL can
have: it looks precisely like a successful update. The new file replaces the old
one only after its header validates, so a failed `--force` leaves the previous
data intact rather than nothing at all.

**`nycdb --load` does not drop and recreate.** It fails with `DuplicateTable` if
the table exists, which makes a plain re-load impossible. `load.sh` therefore
runs `nycdb --drop` first, tolerating failure for the cold-start case.

**Every load records itself.** `load.sh` and `load_pluto.sh` call
`record_version.sh`, which writes `aptright.dataset_versions` — including
`data_as_of` from Socrata's `rowsUpdatedAt`, the date the *city* published the
data, as opposed to the date we pulled it. The report's staleness warning reads
that column, and its freshness budgets are per-dataset (violations 7 days,
registrations 60, PLUTO 270) because one budget would flag PLUTO on every report
forever while letting daily violation data go three weeks unremarked.

`etl-refresh` rebuilds derived tables in a single transaction, so readers keep
seeing the previous data until it commits.

## Commands

```bash
make etl-bootstrap   # migrations + download + load + refresh, from scratch
make etl-update      # refresh from the city (re-downloads, reloads, rebuilds)
make etl-download    # downloads only; skips files already present
make etl-load        # loads only
make etl-refresh     # rebuild derived tables, print the coverage report
```

`etl/datasets.tsv` is the single source of truth for dataset names, Socrata IDs,
and target tables. Adding a dataset means adding a row there.

## Read the coverage report

`make etl-refresh` ends with:

```
 buildings_total     |   859124
 buildings_scoreable |   767871     89% -- the rest have no PLUTO unit count
 violations_total    | 11175406
 category_match_rate |   0.9264
 dismissed_share     |   0.2931
```

**`category_match_rate` is the number to watch.** It is the share of violation
descriptions that matched a rule in `aptright.violation_category_rules`.
Anything unmatched scores as `other` at base weight 2, instead of up to 20.

The first version of the rules scored **0.478** — more than half the corpus fell
through, which meant the category weights were barely affecting anything and the
model had quietly become a violation counter. Reading the unmatched descriptions
revealed whole missing categories (life-safety devices, registration paperwork,
generic disrepair); adding them took it to **0.926**. If you edit the rules and
this number drops, fix it before trusting a single score.

`dismissed_share` is the fraction of violations HPD withdrew — 29%. Those are
excluded from the cure rate and weighted zero in scoring. See
`db/migrations/003_derive.sql`.
