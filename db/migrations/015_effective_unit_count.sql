-- 015_effective_unit_count.sql
--
-- A trustworthy denominator for every per-unit figure.
--
-- THE BUG: PLUTO's unitsres is the divisor behind violations-per-unit, the
-- weighted load, the score and the neighbourhood percentile. For 561 buildings
-- it is demonstrably wrong -- the Department of Finance records MORE
-- rent-stabilized apartments than PLUTO records apartments, which is
-- impossible. 600 West 42nd Street is the extreme case: PLUTO says 3
-- residential units, the 2024 tax bill lists 1,169 stabilized ones.
--
-- The consequence was not cosmetic. That building's 60 violations were divided
-- by 3 instead of ~1,169, producing a weighted load of 175.6 -- among the very
-- worst in Manhattan -- and a published score saying so about a named building
-- with an ordinary record. Dividing by a wrong denominator does not fail
-- loudly; it fails confidently.
--
-- THE FIX: a stabilized-unit count is a hard floor on the number of apartments,
-- because a building cannot contain more regulated apartments than apartments.
-- Where DOF exceeds PLUTO we take DOF and record that we did, so the report can
-- say which figure it used rather than quietly swapping one in.
ALTER TABLE aptright.building_metrics
  ADD COLUMN IF NOT EXISTS unit_count_effective integer,
  ADD COLUMN IF NOT EXISTS unit_count_corrected boolean NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION aptright.refresh_effective_units()
RETURNS bigint AS $$
DECLARE n bigint;
BEGIN
  UPDATE aptright.building_metrics bm
     SET unit_count_effective =
           GREATEST(COALESCE(bm.unit_count_res, 0), COALESCE(rs.latest_units, 0)),
         unit_count_corrected =
           COALESCE(rs.latest_units, 0) > COALESCE(bm.unit_count_res, 0)
    FROM (SELECT bbl, latest_units FROM aptright.rent_stabilization) rs
   WHERE rs.bbl = bm.bbl;

  -- Buildings with no stabilization record keep PLUTO's figure.
  UPDATE aptright.building_metrics
     SET unit_count_effective = unit_count_res,
         unit_count_corrected = false
   WHERE unit_count_effective IS NULL;

  -- Zero is not a unit count, it is an absence. Leave it NULL so the scorer
  -- refuses to score rather than dividing by a floor and inventing a number.
  UPDATE aptright.building_metrics
     SET unit_count_effective = NULL
   WHERE unit_count_effective = 0;

  -- The per-unit violation rate shares the same denominator and so shares the
  -- same bug. It is computed in refresh_building_metrics before this function
  -- knows the corrected figure, so it is restated here.
  UPDATE aptright.building_metrics
     SET violations_per_unit_per_year =
           CASE WHEN unit_count_effective > 0
                THEN ROUND(total_violations_3yr::numeric / unit_count_effective / 3.0, 3) END;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN (SELECT count(*) FROM aptright.building_metrics WHERE unit_count_corrected);
END;
$$ LANGUAGE plpgsql;
