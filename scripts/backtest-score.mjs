#!/usr/bin/env node
/**
 * DOES THE SCORE PREDICT ANYTHING?
 *
 * Every constant in packages/scoring is a judgement call. `vacate: 20` and
 * `lead: 15` are defensible, and no experiment could have falsified them,
 * because the score has never been asked to be right about a future event --
 * only to spread a distribution. This asks it.
 *
 * THE QUESTION. For a building as it stood on 1 January of some year, using
 * only what was knowable that morning: did it receive a new Class B or C
 * violation in the following twelve months? That is a label the database can
 * answer from its own history, so the score can be scored.
 *
 * NO LEAKAGE, WHICH IS THE WHOLE DIFFICULTY. Two mistakes would flatter it:
 *
 *   1. Using today's `outcome`. A violation that reads closedOnTime now may
 *      have been open and overdue on the cohort date. status_mult triples an
 *      open violation, so today's outcome is partly a readout of the future.
 *      closed_on lets the status be rebuilt as of the cohort date instead.
 *   2. A random train/test split. Buildings persist across years, so a random
 *      split puts the same building either side of the line and asks the model
 *      about a building it has already seen. Every cohort here is a clean
 *      out-of-time slice.
 *
 * WHAT IT CANNOT FIX. `dismissed` carries no date, so a violation dismissed
 * later is treated as dismissed all along -- a small optimism, affecting the
 * 29% of the corpus HPD withdrew. And inspection is not random: a violation
 * exists partly because a tenant called. Some of what is measured here is who
 * complains, not what is wrong, which is a fairness problem no AUC will show.
 *
 * AUC IS COMPUTED ON THE LOAD, NOT THE 0-100 SCORE, and they are the same
 * number. score = 100 * (1 + load)^(-1/k) is strictly decreasing in load, and
 * AUC depends only on ordering -- so loadCurveK, the one constant that was
 * fitted, cannot change the answer by a thousandth. It decides presentation,
 * never discrimination. Worth knowing before anybody spends a week tuning it.
 *
 *   DATABASE_URL=... node scripts/backtest-score.mjs
 */
import pg from 'pg';

const COHORTS = ['2021-01-01', '2022-01-01', '2023-01-01', '2024-01-01', '2025-01-01'];
const HORIZON_DAYS = 365;

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
  statement_timeout: 600_000,
});

/**
 * One cohort, entirely in SQL.
 *
 * AUC via the Mann-Whitney identity: the probability that a randomly chosen
 * building that went on to get a hazardous violation carried a heavier load
 * than a randomly chosen one that did not. Average ranks, because a great many
 * buildings share a load of exactly zero and splitting those ties arbitrarily
 * would move the answer.
 */
const COHORT_SQL = `
WITH params AS (
  SELECT
    (SELECT value FROM aptright.scoring_scalar WHERE key = 'recencyHalfLifeYears') AS half_life,
    (SELECT value FROM aptright.scoring_scalar WHERE key = 'lookbackYears')        AS lookback,
    (SELECT value FROM aptright.scoring_scalar WHERE key = 'minUnitsForNormalization') AS min_units
),
-- Status as it stood on the cohort date, not as it stands now.
asof AS (
  SELECT
    v.bbl,
    v.category,
    v.violation_class,
    v.issued_date,
    CASE
      WHEN v.outcome = 'dismissed' THEN 'dismissed'
      WHEN v.closed_on IS NULL OR v.closed_on > $1::date THEN 'open'
      WHEN v.deadline IS NOT NULL AND v.closed_on > v.deadline THEN 'closedLate'
      ELSE 'closedOnTime'
    END AS outcome_asof
  FROM aptright.violation_scored v, params p
  WHERE v.issued_date IS NOT NULL
    AND v.issued_date < $1::date
    AND v.issued_date >= $1::date - (p.lookback || ' years')::interval
),
loads AS (
  SELECT a.bbl,
         SUM(
           COALESCE(cw.weight, (SELECT weight FROM aptright.scoring_category_weight
                                 WHERE category = 'other'))
           * COALESCE(cm.mult, 1)
           * power(0.5, (($1::date - a.issued_date)::numeric / 365.2425) / p.half_life)
           * COALESCE(sm.mult, 1)
         ) AS total_weight,
         -- Open and hazardous on the cohort date, and everything in the window.
         COUNT(*) FILTER (WHERE a.outcome_asof = 'open'
                            AND a.violation_class IN ('B','C'))  AS open_haz,
         COUNT(*)                                                AS any_viol
  -- CROSS JOIN last, not a comma before the LEFT JOINs: a comma join binds
  -- looser than an explicit one, so the ON clauses could not see the alias.
  FROM asof a
  LEFT JOIN aptright.scoring_category_weight cw ON cw.category = a.category
  LEFT JOIN aptright.scoring_class_mult      cm ON cm.violation_class = a.violation_class
  LEFT JOIN aptright.scoring_status_mult     sm ON sm.outcome = a.outcome_asof
  CROSS JOIN params p
  GROUP BY a.bbl, p.half_life
),
-- What happened next. Class B and C only: the hazardous ones, which is what a
-- renter is being warned about.
outcomes AS (
  SELECT DISTINCT bbl
  FROM aptright.violation_scored
  WHERE issued_date >= $1::date
    AND issued_date <  $1::date + ($2 || ' days')::interval
    AND violation_class IN ('B', 'C')
),
panel AS (
  SELECT
    bm.bbl,
    -- The model as shipped.
    COALESCE(l.total_weight, 0)
      / GREATEST(bm.unit_count_effective, p.min_units)
      / (p.half_life / ln(2))                          AS load,
    -- Two baselines, on the same buildings and the same labels. If the
    -- category table, the class multipliers, the recency decay and the status
    -- weights are worth their complexity, they have to beat counting.
    COALESCE(l.open_haz, 0)::numeric
      / GREATEST(bm.unit_count_effective, p.min_units) AS open_haz_per_unit,
    COALESCE(l.any_viol, 0)::numeric
      / GREATEST(bm.unit_count_effective, p.min_units) AS viol_per_unit,
    (o.bbl IS NOT NULL)::int                            AS label,
    (l.bbl IS NOT NULL)::int                            AS had_history
  FROM aptright.building_metrics bm
  LEFT JOIN loads    l ON l.bbl = bm.bbl
  LEFT JOIN outcomes o ON o.bbl = bm.bbl
  CROSS JOIN params p
  WHERE bm.unit_count_effective IS NOT NULL AND bm.unit_count_effective > 0
),
panel_m AS MATERIALIZED (SELECT * FROM panel)
SELECT json_agg(row_to_json(t)) AS results FROM (
  SELECT
    pop.name           AS population,
    risk.name          AS risk,
    stats.n, stats.pos,
    round(auc.v, 4)    AS auc
  FROM (VALUES ('all', 0), ('history', 1)) AS pop(name, only_history)
  CROSS JOIN LATERAL (
    SELECT count(*)::bigint AS n, count(*) FILTER (WHERE label = 1)::bigint AS pos
    FROM panel_m WHERE pop.only_history = 0 OR had_history = 1
  ) stats
  CROSS JOIN (VALUES
    ('weighted load (shipped)', 1),
    ('open hazardous per unit', 2),
    ('all violations per unit', 3)
  ) AS risk(name, which)
  CROSS JOIN LATERAL (
    SELECT CASE WHEN stats.pos = 0 OR stats.n = stats.pos THEN NULL ELSE
      (SELECT (sum(r) FILTER (WHERE label = 1) - stats.pos * (stats.pos + 1) / 2.0)
              / (stats.pos::numeric * (stats.n - stats.pos))
       FROM (
         SELECT label,
                RANK() OVER (ORDER BY k)
                  + (COUNT(*) OVER (PARTITION BY k) - 1) / 2.0 AS r
         FROM (
           SELECT label,
                  CASE risk.which
                    WHEN 1 THEN load
                    WHEN 2 THEN open_haz_per_unit
                    ELSE viol_per_unit
                  END AS k
           FROM panel_m
           WHERE pop.only_history = 0 OR had_history = 1
         ) x
       ) y)
    END AS v
  ) auc
) t
`;

async function run(cohort) {
  // A fresh client per cohort. The pooled Neon endpoint dropped a session
  // partway through the first version of this, which ran thirty separate
  // scans; one connection per cohort with its own timeout is both faster and
  // survives.
  const client = new pg.Client({
    connectionString: url,
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
    statement_timeout: 900_000,
  });
  await client.connect();
  try {
    const { rows: [r] } = await client.query(COHORT_SQL, [cohort, HORIZON_DAYS]);
    return r.results;
  } finally {
    await client.end();
  }
}

/**
 * The three definitions of risk being raced.
 *
 * The point of the last two is not that they might win -- it is that if they
 * do, or come close, then most of config.ts is decoration. A sixteen-entry
 * category table, four class multipliers, an exponential decay and a status
 * weighting all exist on the claim that they beat counting violations. That
 * claim has never been tested.
 */
const RISKS = [
  ['weighted load (shipped)', 'load'],
  ['open hazardous per unit', 'open_haz_per_unit'],
  ['all violations per unit', 'viol_per_unit'],
];

function bar(auc) {
  if (auc === null) return '';
  const filled = Math.round((Number(auc) - 0.5) * 2 * 24);
  return '█'.repeat(Math.max(0, filled));
}

console.log('\nBacktest: does a heavier record predict a NEW Class B or C violation');
console.log(`in the following ${HORIZON_DAYS} days? Five out-of-time cohorts.\n`);

const collected = new Map();
for (const c of COHORTS) {
  process.stdout.write(`  ${c} ...`);
  for (const row of await run(c)) {
    const key = `${row.population}|${row.risk}`;
    if (!collected.has(key)) collected.set(key, { rows: [], n: row.n, pos: row.pos });
    collected.get(key).rows.push({ cohort: c, auc: row.auc === null ? NaN : Number(row.auc) });
  }
  process.stdout.write('\r');
}

for (const [pop, title] of [
  ['all', 'EVERY SCORED BUILDING'],
  ['history', 'ONLY BUILDINGS THAT ALREADY HAD A RECORD'],
]) {
  console.log(`\u2500\u2500 ${title} ${'\u2500'.repeat(Math.max(0, 50 - title.length))}`);
  console.log('  risk definition            ' + COHORTS.map((c) => c.slice(2, 7)).join('   ') + '    mean');
  for (const [, name] of RISKS.entries()) {
    const e = collected.get(`${pop}|${name[0]}`);
    if (!e) continue;
    const aucs = e.rows.map((r) => r.auc);
    const mean = aucs.reduce((a, b) => a + b, 0) / aucs.length;
    console.log(`  ${name[0].padEnd(26)}` + aucs.map((a) => a.toFixed(3)).join('   ')
      + `   ${mean.toFixed(3)}  ${bar(mean)}`);
  }
  const e = collected.get(`${pop}|weighted load (shipped)`);
  if (e) {
    console.log(`  n = ${Number(e.n).toLocaleString()} buildings, `
      + `${((Number(e.pos) / Number(e.n)) * 100).toFixed(1)}% cited in the year after ${COHORTS[0]}\n`);
  }
}

console.log('0.50 is a coin flip. 0.70 is useful. 0.80 is strong for this kind of');
console.log('problem. Read it as: the chance the score ranks a building that went on');
console.log('to be cited above one that did not.\n');

await pool.end();
