-- 019_places.sql
--
-- Schools, colleges, museums and libraries near an address.
--
-- Transit and parks answer "can I get around and is there anywhere to sit".
-- These answer the questions people actually weigh when choosing a
-- neighborhood: where would a child go to school, is there a library, what is
-- nearby worth walking to.
--
-- One generic table rather than four, because they differ only by label and the
-- query is identical: a bounding box, then haversine, then nearest few.
CREATE TABLE IF NOT EXISTS aptright.places (
  id       text PRIMARY KEY,    -- prefixed by source, so reloads are stable
  category text NOT NULL,       -- school | college | museum | library
  name     text NOT NULL,
  /** Elementary / Middle / High for schools; the OSM tag otherwise. */
  subtype  text,
  lat      double precision NOT NULL,
  lon      double precision NOT NULL
);
CREATE INDEX IF NOT EXISTS places_latlon_idx ON aptright.places (lat, lon);
CREATE INDEX IF NOT EXISTS places_category_idx ON aptright.places (category);
