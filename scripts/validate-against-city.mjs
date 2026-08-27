#!/usr/bin/env node
/**
 * Compare what we hold against what the city currently publishes.
 *
 * Internal consistency checks cannot catch a system that is confidently wrong
 * about itself -- the sync reported "caught up" while missing 95,000 rows, and
 * only asking Socrata directly exposed it. This samples real buildings and
 * checks our stored figures against the live API, per building.
 *
 *   DATABASE_URL=... node scripts/validate-against-city.mjs [sampleSize]
 */
import pg from 'pg';

const SODA = 'https://data.cityofnewyork.us/resource/wvxf-dwi5.json';
const SAMPLE = Number(process.argv[2] ?? 25);
const RETAIN_YEARS = 11;

const url = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url ?? '') ? false : { rejectUnauthorized: false },
});

async function soda(params) {
  const qs = new URLSearchParams(params);
  const res = await fetch(`${SODA}?${qs}`, {
    headers: {
      accept: 'application/json',
      ...(process.env.SOCRATA_APP_TOKEN ? { 'X-App-Token': process.env.SOCRATA_APP_TOKEN } : {}),
    },
  });
  if (!res.ok) throw new Error(`Socrata ${res.status}`);
  return res.json();
}

const cutoff = new Date();
cutoff.setFullYear(cutoff.getFullYear() - RETAIN_YEARS);
const cutoffIso = cutoff.toISOString().slice(0, 10);

const { rows: sample } = await pool.query(
  `SELECT bbl, open_violations_a, open_violations_b, open_violations_c
     FROM aptright.building_metrics
    WHERE total_violations_3yr > 0
    ORDER BY random() LIMIT $1`,
  [SAMPLE],
);

let openMismatch = 0;
let countMismatch = 0;
const problems = [];

for (const b of sample) {
  // Open violations, by class, as the city reports them right now.
  const cityOpen = await soda({
    $select: 'class,count(1)',
    $where: `bbl='${b.bbl}' AND violationstatus='Open'`,
    $group: 'class',
  });
  const city = { A: 0, B: 0, C: 0, I: 0 };
  for (const r of cityOpen) city[r.class] = Number(r.count_1);

  const ours = {
    A: Number(b.open_violations_a),
    B: Number(b.open_violations_b),
    C: Number(b.open_violations_c),
  };

  if (city.A !== ours.A || city.B !== ours.B || city.C !== ours.C) {
    openMismatch += 1;
    problems.push(
      `  ${b.bbl} open A/B/C ours ${ours.A}/${ours.B}/${ours.C} ` +
      `city ${city.A}/${city.B}/${city.C}`,
    );
  }

  // Total rows inside our retention window.
  const [{ count_1: cityTotal }] = await soda({
    $select: 'count(1)',
    $where: `bbl='${b.bbl}' AND novissueddate >= '${cutoffIso}'`,
  });
  const { rows: [{ n: ourTotal }] } = await pool.query(
    `SELECT count(*)::int AS n FROM aptright.violation_scored
      WHERE bbl = $1 AND issued_date >= $2::date`,
    [b.bbl, cutoffIso],
  );
  if (Number(cityTotal) !== Number(ourTotal)) {
    countMismatch += 1;
    problems.push(`  ${b.bbl} rows in window: ours ${ourTotal}, city ${cityTotal}`);
  }
}

console.log(`checked ${sample.length} buildings against the live city API\n`);
console.log(`  open-violation class counts disagreeing: ${openMismatch}`);
console.log(`  in-window row counts disagreeing:        ${countMismatch}`);
if (problems.length) {
  console.log('\ndetail:');
  for (const p of problems.slice(0, 12)) console.log(p);
}
process.exitCode = openMismatch + countMismatch > 0 ? 1 : 0;
await pool.end();
