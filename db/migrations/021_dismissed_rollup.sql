-- 021_dismissed_rollup.sql
--
-- Dismissed violations become a count instead of half a million rows.
--
-- The city withdraws roughly a third of what it issues. Those records score
-- zero, are excluded from the repair rate on both sides of the fraction, and
-- the methodology page has always said they are "not a repair, not a black
-- mark". Storing them in full was costing 130MB to hold data every calculation
-- in the product deliberately ignores.
--
-- Worse than the cost: they were being displayed. Of the 910 records shown for
-- one Manhattan building, 252 were dismissed and rendered as "Closed", which
-- reads as "the landlord fixed it". That overstated both the building's problem
-- history and the owner's diligence at the same time.
--
-- Keeping the count preserves the honest statement. "910 on file, of which the
-- city dismissed 252" is more informative than either showing them as repairs
-- or silently dropping them.

ALTER TABLE aptscore.building_metrics
  ADD COLUMN IF NOT EXISTS dismissed_violations integer;

-- --------------------------------------------------------------------------
-- Roll up, then remove. Ordered so the count is durable before anything is
-- deleted: if this transaction fails halfway the rows are still there.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptscore.compact_dismissed()
RETURNS TABLE (buildings_counted bigint, rows_removed bigint)
LANGUAGE plpgsql AS $$
DECLARE
  v_buildings bigint;
  v_rows      bigint;
BEGIN
  UPDATE aptscore.building_metrics m
     SET dismissed_violations = d.n
    FROM (
      SELECT bbl, count(*)::int AS n
        FROM aptscore.violation_scored
       WHERE outcome = 'dismissed'
       GROUP BY bbl
    ) d
   WHERE d.bbl = m.bbl;
  GET DIAGNOSTICS v_buildings = ROW_COUNT;

  -- Everything else we hold a record for genuinely has none.
  UPDATE aptscore.building_metrics
     SET dismissed_violations = COALESCE(dismissed_violations, 0);

  DELETE FROM aptscore.violation_scored WHERE outcome = 'dismissed';
  GET DIAGNOSTICS v_rows = ROW_COUNT;

  -- Statistics go badly stale after a bulk delete, and a stale plan on this
  -- table is what once turned a 45 second refresh into fifty minutes.
  ANALYZE aptscore.violation_scored;

  RETURN QUERY SELECT v_buildings, v_rows;
END;
$$;

-- --------------------------------------------------------------------------
-- The daily sync would otherwise re-insert them tomorrow morning.
-- --------------------------------------------------------------------------
COMMENT ON COLUMN aptscore.building_metrics.dismissed_violations IS
  'Violations the city withdrew. Counted, not stored: they score zero and are '
  'excluded from the repair rate, so the rows themselves carry no information.';

-- --------------------------------------------------------------------------
-- Keep the daily sync from putting them straight back.
--
-- The incremental sync upserts whatever Socrata hands it, so without this the
-- rows return tomorrow morning and the space with them. Dismissed rows are
-- dropped on the way in and counted instead. A violation that was dismissed
-- AFTER we stored it is deleted on the same pass, because the city changing its
-- mind is exactly the churn this sync exists to track.
-- --------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptscore.absorb_dismissed(p_bbls text[] DEFAULT NULL)
RETURNS bigint LANGUAGE plpgsql AS $$
DECLARE
  v_rows bigint;
BEGIN
  UPDATE aptscore.building_metrics m
     SET dismissed_violations = COALESCE(m.dismissed_violations, 0) + d.n
    FROM (
      SELECT bbl, count(*)::int AS n
        FROM aptscore.violation_scored
       WHERE outcome = 'dismissed'
         AND (p_bbls IS NULL OR bbl = ANY (p_bbls))
       GROUP BY bbl
    ) d
   WHERE d.bbl = m.bbl;

  DELETE FROM aptscore.violation_scored
   WHERE outcome = 'dismissed'
     AND (p_bbls IS NULL OR bbl = ANY (p_bbls));
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;
