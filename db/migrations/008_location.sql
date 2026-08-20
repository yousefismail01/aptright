-- 008_location.sql
--
-- Transit and parks: "how close, and which trains".
--
-- Both tables are tiny (2,120 entrances, a few thousand parks) so they cost
-- almost nothing to host, and they are static enough to reload by hand rather
-- than on a schedule -- subway entrances do not move.
--
-- NO POSTGIS. Nearest-neighbour over a few thousand points is a bounding-box
-- filter plus haversine, which is fast enough at this size and keeps the
-- extension (and its version-pinning pain) out of the deployment. Revisit if
-- isochrones or polygon containment ever become real requirements.

CREATE TABLE IF NOT EXISTS aptscore.transit_stops (
  id             text PRIMARY KEY,      -- gtfs_stop_id + entrance ordinal
  -- Station identity, and the reason it cannot be the name: "Fordham Rd" is
  -- TWO stations about 800m apart -- B/D on Grand Concourse and 4 on Jerome Av
  -- -- and Manhattan has a "23 St" on six different lines. Grouping entrances
  -- by name merges unrelated stations and reports the nearer one's distance
  -- for all of their trains, which is precisely the fact a renter is relying
  -- on. complex_id groups genuinely connected platforms (Atlantic Av-Barclays
  -- Ctr) while keeping unconnected same-name stations apart.
  complex_id     text,
  stop_name      text NOT NULL,
  -- Trains that serve this entrance during the day, e.g. {2,3,4,5,B,D,N,Q,R}.
  routes         text[] NOT NULL DEFAULT '{}',
  -- Stair / Elevator / Ramp / Escalator. "Elevator" is our only signal for
  -- step-free access; the entrance feed carries no explicit ADA flag, so this
  -- is an inference and the UI must not present it as certified accessibility.
  entrance_type  text,
  lat            double precision NOT NULL,
  lon            double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS transit_stops_latlon_idx ON aptscore.transit_stops (lat, lon);

CREATE TABLE IF NOT EXISTS aptscore.parks (
  id        text PRIMARY KEY,           -- gispropnum
  name      text NOT NULL,
  acres     numeric,
  class     text,                       -- PARK, TRIANGLE/PLAZA, PLAYGROUND, ...
  -- Bounding box, not just a centroid. For anything large -- Central Park,
  -- Prospect Park -- the centroid can sit a mile from the building while the
  -- park boundary is across the street, which would report the exact opposite
  -- of the truth. Distance is measured to the box, and is zero inside it.
  min_lat   double precision NOT NULL,
  max_lat   double precision NOT NULL,
  min_lon   double precision NOT NULL,
  max_lon   double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS parks_latlon_idx ON aptscore.parks (min_lat, min_lon);
