# Working in this repo

Read `README.md` first. It has the product principles, the layout, and the
scoring trap. This file is the operational half: the things that have actually
gone wrong here, and the habits that catch them.

## The one that costs the most: there are two databases

`apps/web/.env.local` points at **local Postgres**. Production is **Neon**. The
connection strings look alike, both hold the whole city, and 16 files read
`DATABASE_URL`.

A migration and an 858,134-row load were once applied to local in the belief
they were production. The bug being fixed stayed live, the fix was reported as
shipped, and nothing looked wrong from inside the session.

**Before any command that writes to a database, know which one it is:**

```bash
node -e "console.log(new URL(process.env.DATABASE_URL).hostname)"
```

Production comes from Vercel, never from a file in the repo:

```bash
vercel env pull /tmp/.env.prod --environment=production --yes
```

Anything applied to production should usually be applied to local too, or the
next local run of the scoring parity check compares two different worlds.

## Never build while the dev server is running

`next build` overwrites `.next`, which the dev server is serving from. The page
then 404s its own JS chunks and never hydrates, so **every interaction silently
does nothing** — buttons that do not open, state that does not change. It reads
exactly like a React bug and is not one. This has happened twice.

Stop the dev server, `rm -rf apps/web/.next`, then build.

## Changing a scoring constant is five steps, in order

`packages/scoring/src/config.ts` is the source of truth, and the database keeps
its own copy of the weights so SQL can compute the same load. Change one number
and all of this has to follow:

1. `pnpm -C packages/scoring build`
2. `node scripts/sync-scoring-weights.mjs` — pushes weights into the DB tables
3. `SELECT aptright.refresh_weighted_load();`
4. `SELECT aptright.refresh_percentiles();` — **do not skip.** Percentiles are
   stored, not derived on read, so a missed refresh leaves every "heavier than
   96% of buildings in ..." line stale while the score beside it is current
5. `node scripts/calibrate.mjs` and `node scripts/verify-scoring-parity.mjs`

`loadCurveK` decides only how a ranking reads on a 0–100 scale. It cannot change
which building ranks above which, so it has no effect on accuracy, percentiles,
or the backtest. Do not tune it expecting a better score.

**The score is now measured, not argued.** `scripts/backtest-score.mjs` asks
whether a building's record predicts a new Class B or C violation in the
following year, across five out-of-time cohorts. Any proposed change to the
weights should be run through it before it ships. Current held-out AUC is 0.80.

**Fitting the category weights is a trap, and it has been tried.**
`scripts/fit-category-weights.mjs` improves AUC and produces weights that are
unusable: gas 12 → 2.0, electrical 9 → 0.0, pests 5 → 12.8. It is answering
"will this be cited again", not "how bad is it to live here", and those come
apart exactly where it matters. Read the commit that added it before revisiting.

## Verify against production, not against the code

The habit that catches real bugs here is checking the deployed thing:

```bash
curl -s https://www.aptright.com/b/1020780011 | grep -o 'Heavier than [^<]*'
```

Typecheck and tests passing say the code compiles. They do not say the page
renders, the ISR cache turned over, the migration reached the right database, or
that Vercel actually built the commit that was pushed. Each of those has failed
here at least once.

After pushing, confirm the deployment exists. A push has silently not built.

## Data invariants that have already been violated

**A refresh function must preserve every column it deletes.**
`refresh_building_metrics` deletes a building's row and re-inserts it, and its
INSERT predated the `lat`, `lon` and `unit_count_effective` columns. Every run
silently dropped them. 11,370 buildings lost their coordinates before a map made
it visible. Migration 024 exists because of this; add a column to that table and
check every function that rewrites the row.

**Replace a dataset by staging first, never by truncating first.** The eviction
and ownership syncs fetch everything, count it against a floor, and only then
swap inside one transaction. The older scripts truncate before they know the
fetch succeeded, so a network failure empties the table and every report quietly
reports zero. Guard first, write second.

**A stale-data alarm is a claim about the source, and it has to be checked
against the source.** `rent_stabilization` tripped the freshness check at 604
days. The data was not stale: JustFix's doffer extract is the only public
per-BBL series, its file stops at a `uc2024` column, and there is nothing newer
to load. The threshold was a guess at "annual plus slack" and the fix was to set
it from the publisher's measured cadence instead. Before loading anything in
response to a staleness alert, confirm the source has actually published
something newer — the header of the file is the evidence, not the schedule you
assume it keeps.

**Absence must be visible.** `dataset_versions` holds a row per dataset and
`/api/cron/health` alerts when one stops moving. A table added without a row
there is a table whose staleness can only ever be noticed, never detected.
Three tables sat outside it for weeks, one of them behind live report copy with
no date column at all.

## Writing code here

**Comments explain why, and name the failure that motivated the code.** Not
"parse the BBL" but what went wrong when it was not parsed that way. The comment
density in this repo is deliberate and higher than most codebases; a change that
adds logic without adding the reasoning is out of place.

**Say what the code does not do.** Refusals, suppressed figures and known limits
are documented in the same tone as features. `cureRateMinN`, the `null` score
for unregistered buildings, and the dismissed-violation weight of zero are all
load-bearing choices that look like omissions unless they are explained.

**One constant, one home.** `5.2` was hardcoded in `building-summary.ts` while
living in `config.ts`, and would have made share cards disagree with the report
pages they link to the moment the curve moved. If a number appears in two files,
one of them is wrong and nobody knows which yet.

**A user-facing page stating a constant will go stale.** The methodology page
said "weight halves every two years" for several hours after it became nine
months. Change a scoring constant, grep `apps/web/app/how-it-works`.

## Tests

`pnpm -C apps/web test` — 75 tests, fast, no database.

**Do not assert on source order with a bare substring.** A test checking that
`bblExists` runs before `buildReport` matched the *import* line and passed while
the guard was gone. Match the call: `await bblExists(`. This has broken twice.

Several tests read source files rather than behaviour, deliberately: the risk
being guarded is somebody reading the markup and helpfully "improving" it —
`creator` as `Organization` rather than the more accurate
`GovernmentOrganization`, which Google rejects.

## Deploying

Vercel builds on push to `main`. The crons live in `apps/web/vercel.json` and
run production only; `requireCronSecret` refuses any other environment, because
preview deployments inherit the production `DATABASE_URL`.

A deploy resets the ISR cache, which is what makes citywide data changes visible
on 30-day-cached building pages. That is load-bearing: after a scoring change or
a bulk data load, the pages need a deployment or they serve the old numbers for
a month.
