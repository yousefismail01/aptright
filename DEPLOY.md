# Deploying to Vercel

One Vercel project, one managed Postgres, one daily cron. No separate API
service, no always-on worker, no Redis required.

## What runs where, and why

| Piece | Where | Why not Vercel |
|---|---|---|
| Web app + API routes | Vercel Functions | — |
| Daily violation sync | Vercel Cron → `/api/cron/sync` | — |
| **Initial bootstrap** | **Your machine, once** | 4.9GB download, ~2h. Cannot fit in a 300s function, and shouldn't. |
| **PLUTO reload** | **Your machine, ~3×/year** | 858k rows, and DCP only publishes a few times a year. |

The split is the point: the expensive, rare work happens once on a real
machine, and the cheap, frequent work runs serverless.

## Cost shape

**Data transferred per sync: ~1% of the corpus.** Socrata exposes a queryable
`:updated_at`, so the cron pulls only rows the city changed. Measured live:
156,267 rows changed in seven days out of 11,175,406. A nightly full reload
would move 4.9GB to discover that ~20k rows moved.

**Measured runtimes:**

| Scenario | Time |
|---|---|
| Nothing changed | **1.3s** |
| One day of changes | ~10–30s |
| Seven-day catch-up (100k rows) | 88s |
| Budget before it stops and resumes | 240s |

Vercel bills Active CPU, so a run that is mostly waiting on Socrata and
Postgres costs little, and a quiet day costs almost nothing.

**Database: 3.2GB**, down from 12GB, after dropping the raw source tables the
app never reads, one replicated JSON blob, 637k uninteresting tax lots, and
violations outside the scoring window. Comfortably inside a small managed tier.

## Running it free while pre-launch

The full 3.2GB database needs a paid tier. To stay at $0 during development,
load a subset: **Manhattan, the full 10-year scoring window, descriptions kept
only for the 3 years the report actually displays — 354MB** against Neon Free's
0.5GB. Scores inside Manhattan are exactly correct; nothing is approximated.

Two things make that honest rather than misleading:

- `APTSCORE_BOROUGH_ID=1` scopes the daily sync to match. Without it the sync
  pulls all five boroughs, growing past the free tier and adding buildings
  whose PLUTO rows are absent — which makes them unscoreable.
- `APTSCORE_COVERAGE_NOTE` puts a warning on every report saying the dataset is
  partial. Otherwise a building we did not load is indistinguishable from one
  the city has no record of.

Transit and parks are loaded citywide regardless — together they are 848KB, so
even an out-of-coverage address still gets useful travel information.

At launch, drop both variables and restore the full dump.

## Setup

1. **Bootstrap locally** (once):

   ```bash
   make db-tune && make etl-bootstrap
   ```

2. **Slim, then load the hosted database.** `drop_raw_sources()` removes the
   nycdb tables that only the full rebuild needs — the daily sync writes to
   `aptright.violation_scored` directly from the API.

   ```bash
   psql -d aptright -c "SELECT aptright.prune_violations(11);"
   psql -d aptright -c "SELECT aptright.drop_raw_sources();"
   psql -d aptright -c "VACUUM FULL aptright.violation_scored;"
   pg_dump -n aptright aptright | psql "$PRODUCTION_DATABASE_URL"
   ```

3. **Set environment variables** (see `apps/web/.env.example`):
   - `DATABASE_URL` — the provider's **pooled** endpoint. Functions scale out
     horizontally, so many instances each holding a direct connection will
     exhaust the database's slots; the pooler exists for exactly this.
   - `CRON_SECRET` — required. Without it `/api/cron/sync` is world-callable.
   - `SOCRATA_APP_TOKEN` — optional, raises Socrata's anonymous rate limit.
   - `UPSTASH_REDIS_REST_URL` / `_TOKEN` — optional. Without them the app
     serves from Postgres; correct, just warmer.

4. **Deploy.** `vercel.json` registers the cron at `0 9 * * *`.

## Schedule

Daily at 09:00 UTC. HPD publishes violations daily, and the report's freshness
budget for that dataset is 7 days, so daily keeps the badge green with margin.

**Hobby is enough.** Vercel caps Hobby cron at once per day with ±59 minutes of
jitter — exactly what this needs. Pro buys per-minute scheduling, which this
workload has no use for.

Registrations and contacts change slowly and only contribute two names per
building; PLUTO ships ~3×/year. Both are handled by re-running the local
bootstrap, not by a cron.

## Resumability

The sync stops fetching at 240s and records `incomplete: true`, keeping the
watermark where it got to. The next run continues from there. A long backlog
therefore drains over several runs instead of timing out and retrying the same
work forever.

The watermark comes from the data (`:updated_at` on the last row stored), never
from our clock — a local clock silently skips rows whenever the city publishes
late or the job fires early.

## Operations

Watch `rowsSynced` and `incomplete` in `aptright.sync_state`:

```sql
SELECT dataset, watermark, last_run_at, rows_synced, incomplete
FROM aptright.sync_state;
```

- `rows_synced` at 0 for several days running means the sync is not seeing
  changes it should — check the cron ran at all before assuming the city is
  quiet.
- `incomplete = true` repeatedly means each run is hitting its budget; raise
  `maxDuration` (Pro allows 800s) or run the cron more often (Pro).
- A **full** `make etl-refresh` is still worth running occasionally — quarterly
  is plenty. Incremental sync sees rows the city *changed*, so it would not
  notice a row silently deleted upstream, and it uses whatever category rules
  existed at the time. Editing `violation_category_rules` requires a full
  rebuild to reclassify history.
