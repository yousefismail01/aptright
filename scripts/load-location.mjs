#!/usr/bin/env node
/**
 * Load subway entrances and parks.
 *
 * Run against any database:
 *   DATABASE_URL=... node scripts/load-location.mjs
 *
 * These datasets are static in practice -- subway entrances do not move and
 * parks change a few times a year -- so this is a manual reload, not a cron.
 * Together they are well under 1MB.
 */
import pg from 'pg';

const ENTRANCES = 'https://data.ny.gov/resource/i9wp-a4ja.json';
const PARKS = 'https://data.cityofnewyork.us/resource/enfh-gkve.json';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL?.includes('localhost') ||
       process.env.DATABASE_URL?.includes('127.0.0.1')
    ? false
    : { rejectUnauthorized: false },
});

async function fetchAll(url, extra = '') {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const res = await fetch(`${url}?$limit=1000&$offset=${offset}${extra}`, {
      headers: { accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`${url} responded ${res.status}`);
    const page = await res.json();
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

async function loadTransit() {
  const rows = await fetchAll(ENTRANCES);
  const seen = new Map();
  for (const r of rows) {
    const lat = Number(r.entrance_latitude);
    const lon = Number(r.entrance_longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    // One row per physical entrance; the feed has no entrance id, so the stop
    // id plus a counter keeps reloads stable and idempotent.
    const base = r.gtfs_stop_id ?? r.station_id ?? r.stop_name;
    let i = 0;
    let id = `${base}-${i}`;
    while (seen.has(id)) id = `${base}-${++i}`;
    seen.set(id, {
      id,
      // Fall back to station_id so a missing complex never collapses distinct
      // stations together.
      complex_id: String(r.complex_id ?? r.station_id ?? base),
      stop_name: r.stop_name ?? r.constituent_station_name ?? 'Unknown',
      routes: String(r.daytime_routes ?? '').trim().split(/\s+/).filter(Boolean),
      entrance_type: r.entrance_type ?? null,
      lat,
      lon,
    });
  }
  const list = [...seen.values()];
  await pool.query('TRUNCATE aptright.transit_stops');
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    const vals = [];
    const params = [];
    chunk.forEach((s, n) => {
      const b = n * 7;
      vals.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7})`);
      params.push(s.id, s.complex_id, s.stop_name, s.routes, s.entrance_type, s.lat, s.lon);
    });
    await pool.query(
      `INSERT INTO aptright.transit_stops
         (id, complex_id, stop_name, routes, entrance_type, lat, lon)
       VALUES ${vals.join(',')} ON CONFLICT (id) DO NOTHING`,
      params,
    );
  }
  return list.length;
}

/** Bounding box over every vertex of a (Multi)Polygon. */
function bbox(geom) {
  let minLat = 90, maxLat = -90, minLon = 180, maxLon = -180, seen = false;
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    if (typeof node[0] === 'number' && typeof node[1] === 'number') {
      const [lon, lat] = node;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
      minLat = Math.min(minLat, lat); maxLat = Math.max(maxLat, lat);
      minLon = Math.min(minLon, lon); maxLon = Math.max(maxLon, lon);
      seen = true;
      return;
    }
    for (const child of node) walk(child);
  };
  walk(geom?.coordinates);
  return seen ? { minLat, maxLat, minLon, maxLon } : null;
}

async function loadParks() {
  const rows = await fetchAll(
    PARKS,
    `&$select=${encodeURIComponent('gispropnum,name311,acres,class,multipolygon')}`,
  );
  const list = [];
  const seen = new Set();
  for (const r of rows) {
    const box = bbox(r.multipolygon);
    if (!box || !r.gispropnum || seen.has(r.gispropnum)) continue;
    seen.add(r.gispropnum);
    list.push({
      id: r.gispropnum,
      name: r.name311 || r.gispropnum,
      acres: Number(r.acres) || null,
      cls: r.class ?? null,
      ...box,
    });
  }
  await pool.query('TRUNCATE aptright.parks');
  for (let i = 0; i < list.length; i += 500) {
    const chunk = list.slice(i, i + 500);
    const vals = [];
    const params = [];
    chunk.forEach((p, n) => {
      const b = n * 8;
      vals.push(`($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5},$${b + 6},$${b + 7},$${b + 8})`);
      params.push(p.id, p.name, p.acres, p.cls, p.minLat, p.maxLat, p.minLon, p.maxLon);
    });
    await pool.query(
      `INSERT INTO aptright.parks (id, name, acres, class, min_lat, max_lat, min_lon, max_lon)
       VALUES ${vals.join(',')} ON CONFLICT (id) DO NOTHING`,
      params,
    );
  }
  return list.length;
}

const t = await loadTransit();
console.log(`transit_stops: ${t} entrances`);
const p = await loadParks();
console.log(`parks: ${p} properties`);
await pool.end();
