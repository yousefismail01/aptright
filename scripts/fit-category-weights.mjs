#!/usr/bin/env node
/**
 * FIT THE SIXTEEN NUMBERS THAT WERE ALWAYS JUDGEMENT.
 *
 * The sweep changed *when* evidence counts and *whether* it counts. It never
 * touched *what kind* -- lead at 15, pests at 5, administrative at 1 are still
 * exactly as argued in config.ts and never tested. This tests them.
 *
 * IT IS A LINEAR PROBLEM, which is the whole reason this is tractable. A
 * building's load is
 *
 *     sum over categories c of  weight[c] x X[c]
 *
 * where X[c] gathers everything that does not depend on the category weight --
 * the class multiplier, the recency decay, the status multiplier -- summed over
 * that building's violations in c, then divided by units and years. The weights
 * enter linearly, so fitting them is a regression with sixteen coefficients
 * rather than a search over a sixteen-dimensional grid.
 *
 * NON-NEGATIVITY IS ENFORCED, NOT HOPED FOR. A fitted weight below zero would
 * mean a category of violation making a building score *better*, and an
 * unconstrained fit will happily produce several -- a category that is common
 * in buildings which happen not to be cited again looks protective to a
 * regression. Publishing that about named landlords is indefensible however
 * good the AUC is, so the optimiser projects onto w >= 0 at every step.
 *
 * THE SCALE IS PINNED AT THE END. Multiplying every weight by a constant leaves
 * the ranking, and therefore the AUC, untouched -- but it moves the load
 * distribution, which would silently invalidate loadCurveK and every score on
 * the site. The fitted vector is rescaled to reproduce the current median load
 * before it is printed, so the numbers can be pasted into config.ts without
 * recalibrating the curve.
 *
 *   DATABASE_URL=... node scripts/fit-category-weights.mjs
 */
import pg from 'pg';

const TUNE = ['2022-01-01', '2023-01-01', '2024-01-01'];
const HELD_OUT = ['2021-01-01', '2025-01-01'];
const HORIZON_DAYS = 365;
const HALF_LIFE = 0.75;
const STATUS = { open: 3.0, closedLate: 0.25, closedOnTime: 0, dismissed: 0 };

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required');
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: true },
  statement_timeout: 900_000,
  max: 2,
});

const { rows: catRows } = await pool.query(
  `SELECT category, weight FROM aptscore.scoring_category_weight ORDER BY category`);
const CATS = catRows.map((r) => r.category);
const CURRENT = Object.fromEntries(catRows.map((r) => [r.category, Number(r.weight)]));

/** Per building, per category: everything except the category weight itself. */
const SQL = `
WITH params AS (
  SELECT (SELECT value FROM aptscore.scoring_scalar WHERE key = 'lookbackYears') AS lookback,
         (SELECT value FROM aptscore.scoring_scalar WHERE key = 'minUnitsForNormalization') AS min_units
),
asof AS (
  SELECT v.bbl, v.category, v.violation_class, v.issued_date,
    CASE
      WHEN v.outcome = 'dismissed' THEN 'dismissed'
      WHEN v.closed_on IS NULL OR v.closed_on > $1::date THEN 'open'
      WHEN v.deadline IS NOT NULL AND v.closed_on > v.deadline THEN 'closedLate'
      ELSE 'closedOnTime'
    END AS st
  FROM aptscore.violation_scored v, params p
  WHERE v.issued_date IS NOT NULL
    AND v.issued_date < $1::date
    AND v.issued_date >= $1::date - (p.lookback || ' years')::interval
),
x AS (
  SELECT a.bbl, a.category,
         SUM(COALESCE(cm.mult, 1)
             * power(0.5, (($1::date - a.issued_date)::numeric / 365.2425) / $3::numeric)
             * CASE a.st WHEN 'open' THEN $4::numeric WHEN 'closedLate' THEN $5::numeric
                         ELSE 0 END) AS xv
  FROM asof a
  LEFT JOIN aptscore.scoring_class_mult cm ON cm.violation_class = a.violation_class
  GROUP BY a.bbl, a.category
),
outcomes AS (
  SELECT DISTINCT bbl FROM aptscore.violation_scored
  WHERE issued_date >= $1::date AND issued_date < $1::date + ($2 || ' days')::interval
    AND violation_class IN ('B','C')
)
SELECT bm.bbl,
       GREATEST(bm.unit_count_effective, p.min_units)::float8 AS units,
       (o.bbl IS NOT NULL)::int AS label,
       x.category, x.xv::float8
FROM aptscore.building_metrics bm
JOIN x ON x.bbl = bm.bbl
LEFT JOIN outcomes o ON o.bbl = bm.bbl
CROSS JOIN params p
WHERE bm.unit_count_effective IS NOT NULL AND bm.unit_count_effective > 0;
`;

const YEARS = HALF_LIFE / Math.LN2;

async function panel(cohort) {
  const { rows } = await pool.query(SQL,
    [cohort, HORIZON_DAYS, HALF_LIFE, STATUS.open, STATUS.closedLate]);
  const idx = new Map(CATS.map((c, i) => [c, i]));
  const byBbl = new Map();
  for (const r of rows) {
    let e = byBbl.get(r.bbl);
    if (!e) { e = { x: new Float64Array(CATS.length), label: r.label, units: r.units }; byBbl.set(r.bbl, e); }
    const i = idx.get(r.category);
    if (i !== undefined) e.x[i] += r.xv / r.units / YEARS;
  }
  return [...byBbl.values()];
}

function auc(rows, score) {
  const pts = rows.map((r) => [score(r.x), r.label]).sort((a, b) => a[0] - b[0]);
  let pos = 0; for (const [, l] of pts) pos += l;
  const neg = pts.length - pos;
  if (!pos || !neg) return NaN;
  let sr = 0;
  for (let i = 0; i < pts.length;) {
    let j = i; while (j < pts.length && pts[j][0] === pts[i][0]) j += 1;
    const avg = (i + 1 + j) / 2;
    for (let k = i; k < j; k += 1) if (pts[k][1] === 1) sr += avg;
    i = j;
  }
  return (sr - (pos * (pos + 1)) / 2) / (pos * neg);
}

/**
 * Logistic regression on log1p of the per-category exposure, with the
 * coefficients projected onto w >= 0 after every step.
 *
 * log1p, because the raw exposures run from zero to the high hundreds and a
 * linear fit on that is decided almost entirely by a few extreme buildings --
 * it optimises the tail and gets the middle of the city wrong, which is where
 * nearly every reader is. The compression is monotone, so a weight fitted this
 * way still means "how much this category should count", which is what has to
 * be true for the numbers to be pasted into config.ts at all.
 */
function fit(rows, { steps = 600, lr = 0.5, l2 = 1e-4 } = {}) {
  const d = CATS.length;
  const w = new Float64Array(d).fill(0.5);
  let b = 0;
  const n = rows.length;
  const feat = rows.map((r) => Float64Array.from(r.x, (v) => Math.log1p(v)));
  for (let step = 0; step < steps; step += 1) {
    const g = new Float64Array(d); let gb = 0;
    for (let i = 0; i < n; i += 1) {
      const f = feat[i];
      let z = b; for (let j = 0; j < d; j += 1) z += w[j] * f[j];
      const p = 1 / (1 + Math.exp(-z));
      const e = p - rows[i].label;
      for (let j = 0; j < d; j += 1) g[j] += e * f[j];
      gb += e;
    }
    for (let j = 0; j < d; j += 1) {
      w[j] -= lr * (g[j] / n + l2 * w[j]);
      if (w[j] < 0) w[j] = 0;           // the projection: never protective
    }
    b -= lr * (gb / n);
  }
  return w;
}

console.log('\nLoading panels…');
const tuneRows = [];
for (const c of TUNE) {
  process.stdout.write(`\r  ${c}   `);
  // A loop, not push(...rows): spreading a hundred thousand elements into the
  // argument list overflows the call stack, which is a confusing way for a
  // regression script to die.
  for (const r of await panel(c)) tuneRows.push(r);
}
const heldPanels = [];
for (const c of HELD_OUT) { process.stdout.write(`\r  ${c}   `); heldPanels.push(await panel(c)); }
process.stdout.write('\r'.padEnd(40) + '\r');

const withHistory = tuneRows.filter((r) => r.x.some((v) => v > 0));
console.log(`fitting on ${withHistory.length.toLocaleString()} building-years\n`);

const raw = fit(withHistory);

// Pin the scale so loadCurveK stays valid: reproduce the current median load.
const loadWith = (w) => (x) => { let s = 0; for (let i = 0; i < w.length; i += 1) s += w[i] * x[i]; return s; };
const med = (arr) => { const a = [...arr].sort((p, q) => p - q); return a[Math.floor(a.length / 2)]; };
const curVec = Float64Array.from(CATS, (c) => CURRENT[c]);
const curMed = med(withHistory.map((r) => loadWith(curVec)(r.x)).filter((v) => v > 0));
const rawMed = med(withHistory.map((r) => loadWith(raw)(r.x)).filter((v) => v > 0));
const scale = rawMed > 0 ? curMed / rawMed : 1;
const fitted = Float64Array.from(raw, (v) => v * scale);

console.log('category weights');
console.log('  category          current    fitted');
const order = [...CATS].sort((a, b) => CURRENT[b] - CURRENT[a]);
for (const c of order) {
  const i = CATS.indexOf(c);
  console.log(`  ${c.padEnd(16)}${String(CURRENT[c]).padStart(8)}${fitted[i].toFixed(1).padStart(10)}`);
}

const evalOn = (panelRows, w) => auc(panelRows.filter((r) => r.x.some((v) => v > 0)), loadWith(w));
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;

console.log('\nAUC on buildings that already have a record');
console.log('                        tuned    held-out');
for (const [name, w] of [['current weights', curVec], ['fitted weights', fitted]]) {
  const t = auc(withHistory, loadWith(w));
  const h = mean(heldPanels.map((p) => evalOn(p, w)));
  console.log(`  ${name.padEnd(20)}  ${t.toFixed(3)}     ${h.toFixed(3)}`);
}
console.log();
await pool.end();
