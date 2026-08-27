---
name: rescore
description: Apply a change to the scoring model end to end — measure it, sync the weights, rebuild every derived figure, verify SQL and TypeScript still agree, and deploy. Use after editing packages/scoring/src/config.ts.
disable-model-invocation: true
---

# Rescore

Run this after editing `packages/scoring/src/config.ts`. It takes a scoring
change from "the constant is edited" to "production is consistent and deployed."

**Nothing here is optional and the order is not cosmetic.** Skipping a step
leaves the site publishing two numbers that disagree about the same building.

---

## 0. Know which database you are about to rewrite

`apps/web/.env.local` points at **local Postgres**. Production is **Neon**. Both
hold the whole city and the connection strings look alike.

```bash
vercel env pull /tmp/.env.prod --environment=production --yes
node -e "console.log('target:', new URL(require('fs').readFileSync('/tmp/.env.prod','utf8').match(/^DATABASE_URL=\"?([^\"\n]+)/m)[1]).hostname)"
```

Export it explicitly for every command below. Do not rely on an ambient
`DATABASE_URL` — that is how 858,134 rows once went to the wrong database while
the session believed the fix had shipped.

Ask the user whether they want local, production, or both. Default to running
the measurement steps against production (read-only) and confirming before any
write.

---

## 1. Measure before you ship

A weight change is a claim about accuracy. Test it before it reaches anyone.

```bash
DATABASE_URL=<prod> node scripts/backtest-score.mjs
```

Five out-of-time cohorts, predicting a new Class B or C violation in the
following year. Read the **held-out** column on **buildings that already have a
record** — that is the population where discrimination is hard. The current
model sits at **0.80**.

**If the change makes that number worse, stop and report it.** Do not proceed
because the constants "look more sensible." That reasoning is what the backtest
exists to replace.

Note for interpretation: `loadCurveK` cannot affect AUC at all. The score is
strictly decreasing in load, and AUC depends only on ordering. If someone
changed only that constant, the backtest will correctly show no movement and
that is not a bug.

---

## 2. Build the package and push the weights into the database

SQL computes the same load independently, from weight tables that mirror the
TypeScript config. They have to be pushed or the two silently diverge.

```bash
pnpm -C packages/scoring build
DATABASE_URL=<target> node scripts/sync-scoring-weights.mjs
```

Confirm what landed:

```sql
SELECT outcome, mult FROM aptright.scoring_status_mult ORDER BY 1;
SELECT key, value FROM aptright.scoring_scalar ORDER BY 1;
```

---

## 3. Rebuild every derived figure, in this order

```sql
SET statement_timeout='900s';
SELECT aptright.refresh_weighted_load();
SELECT aptright.refresh_percentiles();
SELECT aptright.refresh_portfolios();
```

**`refresh_percentiles` is the one that gets forgotten.** Percentiles are
stored, not computed on read. Skip it and every *"Heavier than 96% of buildings
in Hamilton Heights-Sugar Hill"* line stays frozen at the old model while the
score printed beside it is new. Two numbers about one building, disagreeing, on
the page whose entire value is being right about the record.

`refresh_portfolios` follows because the landlord rollups aggregate from
`building_metrics` and pick `worst_bbl` by weighted load.

`refresh_benchmarks()` counts open violations rather than weighting them, so it
is unaffected. Leave it alone.

---

## 4. Re-fit the curve, and check whether it actually moved

```bash
DATABASE_URL=<target> node scripts/calibrate.mjs
```

This recommends a `loadCurveK`. Compare it to what is in `config.ts`. It may
well not need changing — discounting one thing and shortening another can cancel
at the median. **If it does change, edit `config.ts` and return to step 2**,
because the constant is in the weight tables too.

**Then check the scale did not flatten**, which the calibrator will not tell
you:

```sql
SELECT count(*) FILTER (WHERE weighted_load = 0) AS at_100, count(*) AS total
FROM aptright.building_metrics WHERE weighted_load IS NOT NULL;
```

Around **52%** of buildings sit at a perfect 100. If a change pushes that
sharply up, the score has lost its resolution for most of the city and is worse
however good its AUC looks. Report the number either way.

---

## 5. Verify SQL and TypeScript still agree

```bash
DATABASE_URL=<target> node scripts/verify-scoring-parity.mjs
```

Must print `PASS`. This is the check that catches a weight synced to the
database but not rebuilt in the package, or the reverse.

```bash
pnpm -C apps/web typecheck && pnpm -C apps/web test
```

---

## 6. Find every place that states a constant in prose

A scoring change makes user-facing copy wrong, and nothing will fail.
`apps/web/app/how-it-works/page.tsx` said *"weight halves every two years"* for
hours after it became nine months.

```bash
grep -rn "halves every\|counts triple\|counts nothing\|out of 100" apps/web/app apps/web/components
```

Also check `packages/scoring/src/config.ts` comments — the calibration figures
quoted in them are now stale and should be updated with what step 4 printed.

---

## 7. Deploy, because the cache will not turn over on its own

Building pages hold a 30-day ISR cache. A citywide score change is invisible
until a deployment resets it.

```bash
git push origin main
```

Then confirm the deployment exists — a push has silently failed to build here
before — and check a real page rather than trusting the build:

```bash
curl -s https://www.aptright.com/b/1020780011 | grep -oE '[0-9]+ out of 100|Heavier than [^<]*'
```

---

## What to report back

- The held-out AUC before and after, on buildings with a record
- Whether `loadCurveK` moved, and the share of buildings at 100
- Parity result and test count
- Any prose the change made wrong, and whether it was fixed
- The live figures from one real building

If the model got worse, say so plainly and leave production alone.
