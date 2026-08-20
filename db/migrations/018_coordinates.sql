-- 018_coordinates.sql
--
-- Latitude and longitude per building, so a BBL alone is enough.
--
-- Reports previously needed lat/lon carried in the query string, because the
-- only source of coordinates was the geocoder response held by the browser.
-- That forced URLs like /report?bbl=...&label=...&lat=...&lon=..., which are
-- ugly to share, fragile if edited, and impossible to generate a preview image
-- for: Next builds social cards from the route, and the route knew nothing.
--
-- PLUTO carries coordinates for every tax lot and we were already loading the
-- file, so this is a column projection rather than new data.
ALTER TABLE aptscore.pluto
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lon double precision;

ALTER TABLE aptscore.building_metrics
  ADD COLUMN IF NOT EXISTS lat double precision,
  ADD COLUMN IF NOT EXISTS lon double precision;

CREATE OR REPLACE FUNCTION aptscore.refresh_coordinates()
RETURNS bigint AS $$
DECLARE n bigint;
BEGIN
  UPDATE aptscore.building_metrics bm
     SET lat = p.lat, lon = p.lon
    FROM aptscore.pluto p
   WHERE p.bbl = bm.bbl AND p.lat IS NOT NULL;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql;
