-- 022_complaint_zerofill_scope.sql
--
-- Absence of data is not evidence of absence.
--
-- refresh_complaints_and_evictions zero-filled complaint counts for every
-- registered building, which is right only where complaints have actually been
-- loaded. Going citywide with Manhattan-only complaint data would have written
-- a hard zero onto 190,000 outer-borough buildings and, worse, suppressed the
-- COMPLAINTS_NOT_LOADED notice that exists precisely to say "we do not know".
-- A building would have claimed a clean complaint record on the strength of us
-- never having asked.
--
-- Evictions keep the citywide zero-fill: that dataset is loaded for all five
-- boroughs, so a zero there is a real zero.
CREATE OR REPLACE FUNCTION aptscore.refresh_complaints_and_evictions(
  p_as_of date DEFAULT current_date
) RETURNS void LANGUAGE plpgsql AS $$
DECLARE
  t0 timestamptz := clock_timestamp();
BEGIN
  UPDATE aptscore.building_metrics m
     SET complaints_3yr           = c.total,
         complaints_emergency_3yr = c.emergency,
         complaints_open          = c.open_now
    FROM (
      SELECT bbl,
             sum(complaints_3yr)::int AS total,
             sum(emergency_3yr)::int  AS emergency,
             sum(open_now)::int       AS open_now
        FROM aptscore.building_complaints
       GROUP BY bbl
    ) c
   WHERE c.bbl = m.bbl;

  UPDATE aptscore.building_metrics m
     SET evictions_3yr      = e.recent,
         evictions_total    = e.total,
         last_eviction_date = e.latest
    FROM (
      SELECT bbl,
             count(*) FILTER (
               WHERE executed_date >= p_as_of - INTERVAL '3 years')::int AS recent,
             count(*)::int   AS total,
             max(executed_date) AS latest
        FROM aptscore.evictions
       GROUP BY bbl
    ) e
   WHERE e.bbl = m.bbl;

  -- Complaints: only for boroughs we have actually loaded. Everywhere else the
  -- count stays NULL, which is what makes the report say "not loaded for this
  -- building" instead of "none were filed".
  UPDATE aptscore.building_metrics m
     SET complaints_3yr           = COALESCE(m.complaints_3yr, 0),
         complaints_emergency_3yr = COALESCE(m.complaints_emergency_3yr, 0),
         complaints_open          = COALESCE(m.complaints_open, 0)
   WHERE m.in_hpd_registration
     AND substring(m.bbl, 1, 1) IN (
       SELECT DISTINCT substring(bbl, 1, 1) FROM aptscore.building_complaints
     );

  -- Evictions are loaded citywide, so a zero here is a fact.
  UPDATE aptscore.building_metrics
     SET evictions_3yr   = COALESCE(evictions_3yr, 0),
         evictions_total = COALESCE(evictions_total, 0)
   WHERE in_hpd_registration;

  RAISE NOTICE 'refresh_complaints_and_evictions: %', clock_timestamp() - t0;
END;
$$;

-- --------------------------------------------------------------------------
-- Undo the damage the earlier version already did.
--
-- The previous function zero-filled every registered building, so any borough
-- loaded before this fix is carrying a fabricated zero. Reset those back to
-- unknown so the report says so. Idempotent: a borough with real complaint data
-- is untouched.
-- --------------------------------------------------------------------------
UPDATE aptscore.building_metrics
   SET complaints_3yr = NULL, complaints_emergency_3yr = NULL, complaints_open = NULL
 WHERE substring(bbl, 1, 1) NOT IN (
   SELECT DISTINCT substring(bbl, 1, 1) FROM aptscore.building_complaints
 );
