import { query } from './db';

/**
 * Nearby transit and parks.
 *
 * WALK TIMES ARE ESTIMATES, NOT ROUTES. We measure straight-line distance and
 * apply a detour factor for the street grid; we do not route around buildings,
 * one-way stairs, or a park you have to walk the long way around. The UI says
 * "about N min walk" for that reason. Real routing needs an isochrone service
 * and is a later phase.
 */

/** Manhattan-grid detour: streets rarely let you walk the hypotenuse. */
const DETOUR_FACTOR = 1.3;
/** ~4.8 km/h, an unhurried adult pace. */
const METRES_PER_MINUTE = 80;
/** Beyond this, "nearby" stops being a useful word. */
const SEARCH_RADIUS_M = 1_600;

export interface NearbyStation {
  stopName: string;
  routes: string[];
  distanceM: number;
  walkMinutes: number;
  /** Any entrance of this station is an elevator. An inference, not certified ADA. */
  hasElevatorEntrance: boolean;
}

export interface NearbyPark {
  name: string;
  acres: number | null;
  category: string | null;
  distanceM: number;
  walkMinutes: number;
  /** The address falls inside the park's bounding box. */
  adjacent: boolean;
}

export interface NearbyPlace {
  name: string;
  category: string;
  subtype: string | null;
  distanceM: number;
  walkMinutes: number;
}

export interface LocationContext {
  stations: NearbyStation[];
  parks: NearbyPark[];
  /** Distinct trains reachable within the search radius. */
  linesNearby: string[];
  schools: NearbyPlace[];
  colleges: NearbyPlace[];
  museums: NearbyPlace[];
  libraries: NearbyPlace[];
}

function walkMinutes(distanceM: number): number {
  return Math.max(1, Math.round((distanceM * DETOUR_FACTOR) / METRES_PER_MINUTE));
}

/**
 * Degrees of latitude/longitude covering the search radius, used to bound the
 * scan before computing exact distances. A degree of longitude shrinks with
 * latitude, hence the cos() term.
 */
function boundingDegrees(lat: number) {
  const dLat = SEARCH_RADIUS_M / 111_320;
  const dLon = SEARCH_RADIUS_M / (111_320 * Math.cos((lat * Math.PI) / 180));
  return { dLat, dLon };
}

export async function nearbyLocation(lat: number, lon: number): Promise<LocationContext> {
  const { dLat, dLon } = boundingDegrees(lat);

  // Haversine in SQL. One row per station (not per entrance): a station with
  // six street stairs should appear once, at its closest entrance.
  const stations = await query<{
    stop_name: string; routes: string[]; distance_m: number; has_elevator: boolean;
  }>(
    `WITH nearby AS (
       SELECT complex_id, stop_name, routes, entrance_type,
              2 * 6371000 * asin(sqrt(
                power(sin(radians(lat - $1) / 2), 2) +
                cos(radians($1)) * cos(radians(lat)) *
                power(sin(radians(lon - $2) / 2), 2)
              )) AS distance_m
       FROM aptscore.transit_stops
       WHERE lat BETWEEN $1 - $3 AND $1 + $3
         AND lon BETWEEN $2 - $4 AND $2 + $4
     )
     SELECT min(stop_name) AS stop_name,
            -- Union routes across this station's entrances; one stairwell may
            -- be signed for fewer trains than the station actually serves.
            -- Grouped by complex_id, never by name -- see db/migrations/008.
            (SELECT array_agg(DISTINCT r ORDER BY r)
               FROM nearby n2, unnest(n2.routes) AS r
              WHERE n2.complex_id = nearby.complex_id) AS routes,
            round(min(distance_m))::int AS distance_m,
            bool_or(entrance_type ILIKE '%elevator%') AS has_elevator
     FROM nearby
     WHERE distance_m <= $5
     GROUP BY complex_id
     ORDER BY min(distance_m)
     LIMIT 6`,
    [lat, lon, dLat, dLon, SEARCH_RADIUS_M],
  );

  // Distance to the park's bounding box, zero when the point is inside it.
  // Using a centroid would report Central Park as far away from a building on
  // Fifth Avenue.
  const parks = await query<{
    name: string; acres: string | null; class: string | null;
    distance_m: number; adjacent: boolean;
  }>(
    `WITH nearby AS (
       SELECT name, acres, class,
              greatest(min_lat - $1, 0, $1 - max_lat) AS dlat,
              greatest(min_lon - $2, 0, $2 - max_lon) AS dlon
       FROM aptscore.parks
       WHERE min_lat - $3 <= $1 AND max_lat + $3 >= $1
         AND min_lon - $4 <= $2 AND max_lon + $4 >= $2
     )
     SELECT name, acres, class,
            round(sqrt(power(dlat * 111320, 2) +
                       power(dlon * 111320 * cos(radians($1)), 2)))::int AS distance_m,
            (dlat = 0 AND dlon = 0) AS adjacent
     FROM nearby
     ORDER BY 4
     LIMIT 5`,
    [lat, lon, dLat, dLon],
  );

  // Schools, colleges, museums and libraries, nearest first within the same
  // radius. One query for all four rather than four round trips.
  const places = await query<{
    category: string; name: string; subtype: string | null; distance_m: number;
  }>(
    `SELECT category, name, subtype,
            round(2 * 6371000 * asin(sqrt(
              power(sin(radians(lat - $1) / 2), 2) +
              cos(radians($1)) * cos(radians(lat)) *
              power(sin(radians(lon - $2) / 2), 2)
            )))::int AS distance_m
       FROM aptscore.places
      WHERE lat BETWEEN $1 - $3 AND $1 + $3
        AND lon BETWEEN $2 - $4 AND $2 + $4
      ORDER BY distance_m
      LIMIT 60`,
    [lat, lon, dLat, dLon],
  );

  const byCategory = (c: string): NearbyPlace[] =>
    places
      .filter((p) => p.category === c && Number(p.distance_m) <= SEARCH_RADIUS_M)
      .slice(0, 5)
      .map((p) => ({
        name: p.name,
        category: p.category,
        subtype: p.subtype,
        distanceM: Number(p.distance_m),
        walkMinutes: walkMinutes(Number(p.distance_m)),
      }));

  const lines = new Set<string>();
  for (const s of stations) for (const r of s.routes ?? []) lines.add(r);

  return {
    stations: stations.map((s) => ({
      stopName: s.stop_name,
      routes: s.routes ?? [],
      distanceM: Number(s.distance_m),
      walkMinutes: walkMinutes(Number(s.distance_m)),
      hasElevatorEntrance: Boolean(s.has_elevator),
    })),
    parks: parks.map((p) => ({
      name: p.name,
      acres: p.acres === null ? null : Number(p.acres),
      category: p.class,
      distanceM: Number(p.distance_m),
      walkMinutes: walkMinutes(Number(p.distance_m)),
      adjacent: Boolean(p.adjacent),
    })),
    linesNearby: [...lines].sort(),
    schools: byCategory('school'),
    colleges: byCategory('college'),
    museums: byCategory('museum'),
    libraries: byCategory('library'),
  };
}
