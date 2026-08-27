#!/usr/bin/env node
/**
 * Load schools, colleges, museums and libraries.
 *
 * Schools come from the city, which publishes every DOE location with grade
 * levels. The rest come from OpenStreetMap, because the city does not publish
 * usable museum or college point data: its "colleges" dataset is actually
 * construction projects, and there is no museums dataset at all.
 *
 * Static enough to reload by hand. Together they are well under a megabyte.
 *
 *   DATABASE_URL=... node scripts/load-places.mjs
 */
import pg from 'pg';

const SCHOOLS = 'https://data.cityofnewyork.us/resource/wg9x-4ke6.json';
const OVERPASS = 'https://overpass-api.de/api/interpreter';
// Greater New York, comfortably outside the five boroughs.
const BBOX = '40.49,-74.27,40.92,-73.68';

const url = process.env.DATABASE_URL;
const pool = new pg.Pool({
  connectionString: url,
  ssl: /localhost|127\.0\.0\.1/.test(url ?? '') ? false : { rejectUnauthorized: false },
});

const rows = [];

// --- schools -------------------------------------------------------------
for (let offset = 0; ; offset += 1000) {
  const res = await fetch(`${SCHOOLS}?$limit=1000&$offset=${offset}`);
  if (!res.ok) throw new Error(`schools responded ${res.status}`);
  const page = await res.json();
  for (const s of page) {
    const lat = Number(s.latitude);
    const lon = Number(s.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !s.location_name) continue;
    rows.push({
      id: `doe:${s.location_code ?? `${lat},${lon}`}`,
      category: 'school',
      name: titleCase(s.location_name),
      subtype: s.location_category_description ?? null,
      lat, lon,
    });
  }
  if (page.length < 1000) break;
}
console.log(`schools: ${rows.length}`);

// --- everything else -----------------------------------------------------
const query = `[out:json][timeout:180];
(
  nwr["amenity"~"^(university|college)$"](${BBOX});
  nwr["tourism"="museum"](${BBOX});
  nwr["amenity"="library"](${BBOX});
);
out center tags;`;

// The query goes in the raw body, and a User-Agent is required: Overpass
// answers 406 to requests without one, which reads like a malformed query but
// is bot filtering.
const osmRes = await fetch(OVERPASS, {
  method: 'POST',
  headers: {
    'content-type': 'text/plain',
    'user-agent': 'AptRight/1.0 (+https://aptright.com) NYC housing records',
  },
  body: query,
});
if (!osmRes.ok) throw new Error(`overpass responded ${osmRes.status}`);
const osm = await osmRes.json();

let osmCount = 0;
for (const e of osm.elements ?? []) {
  const t = e.tags ?? {};
  const name = t.name;
  if (!name) continue;
  const c = e.center ?? e;
  const lat = Number(c.lat);
  const lon = Number(c.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;

  const amenity = t.amenity;
  const category =
    amenity === 'university' || amenity === 'college' ? 'college'
      : amenity === 'library' ? 'library'
        : t.tourism === 'museum' ? 'museum'
          : null;
  if (!category) continue;

  rows.push({
    id: `osm:${e.type}:${e.id}`,
    category,
    name,
    subtype: amenity === 'university' ? 'University' : amenity === 'college' ? 'College' : null,
    lat, lon,
  });
  osmCount += 1;
}
console.log(`osm places: ${osmCount}`);

await pool.query('TRUNCATE aptright.places');
for (let i = 0; i < rows.length; i += 500) {
  const chunk = rows.slice(i, i + 500);
  const vals = [];
  const params = [];
  chunk.forEach((p, n) => {
    const b = n * 6;
    vals.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6})`);
    params.push(p.id, p.category, p.name, p.subtype, p.lat, p.lon);
  });
  await pool.query(
    `INSERT INTO aptright.places (id, category, name, subtype, lat, lon)
     VALUES ${vals.join(',')} ON CONFLICT (id) DO NOTHING`,
    params,
  );
}

const { rows: [summary] } = await pool.query(
  `SELECT string_agg(category || ': ' || n, ', ' ORDER BY category) AS s
     FROM (SELECT category, count(*) n FROM aptright.places GROUP BY 1) t`,
);
console.log(`loaded — ${summary.s}`);
await pool.end();

/** DOE publishes names in caps; sentence-case them for display. */
function titleCase(s) {
  return s.replace(/\w\S*/g, (w) =>
    /^(P\.S\.|I\.S\.|M\.S\.|J\.H\.S\.|H\.S\.|PS|IS|MS)$/i.test(w)
      ? w.toUpperCase()
      : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
}
