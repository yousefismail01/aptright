-- 024_refresh_keeps_derived_columns.sql
--
-- The incremental refresh was quietly erasing three columns.
--
-- refresh_building_metrics DELETEs the rows it is about to rebuild and then
-- INSERTs them fresh. That was correct when it was written, but `lat`, `lon`
-- and `unit_count_effective` arrived later, in migrations 015 and 018, and the
-- INSERT column list was never extended to include them. So every building the
-- nightly sync touched came back with those three set to NULL.
--
-- The damage was invisible until a map needed coordinates: 11,370 buildings
-- citywide had lost theirs, which also cost them the whole "Around here"
-- section. Worse, a null unit_count_effective removes the denominator every
-- per-apartment figure divides by, so a touched building could stop being
-- scoreable at all.
--
-- Rather than patch the column list and leave the same trap for the next column
-- somebody adds, the derived values are recomputed at the end of the refresh
-- from the same sources migrations 015 and 018 use. Adding a column to
-- building_metrics can still break this, but it now breaks in one obvious place
-- instead of silently.

CREATE OR REPLACE FUNCTION aptright.refresh_derived_columns(p_bbls text[] DEFAULT NULL)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  -- Coordinates, from PLUTO. See 018.
  UPDATE aptright.building_metrics bm
     SET lat = p.lat, lon = p.lon
    FROM aptright.pluto p
   WHERE p.bbl = bm.bbl
     AND p.lat IS NOT NULL
     AND (p_bbls IS NULL OR bm.bbl = ANY (p_bbls));

  -- The apartment count every per-unit figure divides by. See 015: where the
  -- city's own stabilized count exceeds PLUTO's, the larger figure wins and we
  -- record that it did.
  UPDATE aptright.building_metrics bm
     SET unit_count_effective =
           GREATEST(COALESCE(bm.unit_count_res, 0), COALESCE(rs.latest_units, 0)),
         unit_count_corrected =
           COALESCE(rs.latest_units, 0) > COALESCE(bm.unit_count_res, 0)
    FROM aptright.rent_stabilization rs
   WHERE rs.bbl = bm.bbl
     AND (p_bbls IS NULL OR bm.bbl = ANY (p_bbls));

  UPDATE aptright.building_metrics
     SET unit_count_effective = unit_count_res,
         unit_count_corrected = false
   WHERE unit_count_effective IS NULL
     AND (p_bbls IS NULL OR bbl = ANY (p_bbls));
END;
$$;

COMMENT ON FUNCTION aptright.refresh_derived_columns IS
  'Restores lat, lon and unit_count_effective after refresh_building_metrics '
  'deletes and reinserts a row. Any column added to building_metrics that is '
  'not in that function''s INSERT list belongs here too.';
