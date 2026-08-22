-- 020_complaints_and_evictions.sql
--
-- Two records that say something violations cannot.
--
-- COMPLAINTS are what tenants reported. VIOLATIONS are what an inspector later
-- confirmed. The gap between them is the interesting part: a building with many
-- complaints and few violations is one where either nobody came, or the
-- condition was patched before the inspection. Neither is visible if you only
-- count violations, and both matter to somebody deciding whether to sign.
--
-- EVICTIONS are marshal-executed residential evictions. A landlord's filing
-- behaviour describes the tenancy you would be entering at least as directly as
-- their paint record does, and it is the one signal here that is about how the
-- owner treats people rather than how they treat the building.
--
-- Both are stored as rollups rather than raw rows. The complaints dataset is
-- 16.2 million problem-level records and we need per-building counts, not the
-- individual reports; keeping the aggregate costs a few megabytes instead of
-- gigabytes we do not have.

-- --------------------------------------------------------------------------
-- Complaints, rolled up per building and category.
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.building_complaints (
  bbl            text    NOT NULL,
  /** HPD's own major category: HEAT/HOT WATER, PLUMBING, PAINT/PLASTER... */
  major_category text    NOT NULL,
  complaints_3yr integer NOT NULL DEFAULT 0,
  /** Those HPD itself classed as EMERGENCY or IMMEDIATE EMERGENCY. */
  emergency_3yr  integer NOT NULL DEFAULT 0,
  open_now       integer NOT NULL DEFAULT 0,
  PRIMARY KEY (bbl, major_category)
);
CREATE INDEX IF NOT EXISTS building_complaints_bbl_idx
  ON aptscore.building_complaints (bbl);

-- --------------------------------------------------------------------------
-- Evictions. Small enough citywide (about 133,000 rows since 2017) that there
-- is no reason to restrict it to the borough we currently score.
-- --------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.evictions (
  id            text NOT NULL PRIMARY KEY,
  bbl           text NOT NULL,
  executed_date date NOT NULL,
  apartment     text,
  /** Residential only. Commercial evictions say nothing about a home. */
  borough       text
);
CREATE INDEX IF NOT EXISTS evictions_bbl_idx  ON aptscore.evictions (bbl);
CREATE INDEX IF NOT EXISTS evictions_date_idx ON aptscore.evictions (executed_date);

-- --------------------------------------------------------------------------
-- Headline figures on the building record itself, so a report needs no extra
-- round trip for the summary line.
-- --------------------------------------------------------------------------
ALTER TABLE aptscore.building_metrics
  ADD COLUMN IF NOT EXISTS complaints_3yr           integer,
  ADD COLUMN IF NOT EXISTS complaints_emergency_3yr integer,
  ADD COLUMN IF NOT EXISTS complaints_open          integer,
  ADD COLUMN IF NOT EXISTS evictions_3yr            integer,
  ADD COLUMN IF NOT EXISTS evictions_total          integer,
  ADD COLUMN IF NOT EXISTS last_eviction_date       date;

-- --------------------------------------------------------------------------
-- Roll the two source tables into building_metrics. Called after either loader
-- runs, and cheap enough to call after both.
-- --------------------------------------------------------------------------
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

  -- A building with no rows in either table has none of these things, which is
  -- a fact worth recording as zero rather than leaving as unknown. Only for
  -- buildings the city has registered, since absence tells us nothing about a
  -- lot we hold no record for at all.
  UPDATE aptscore.building_metrics
     SET complaints_3yr           = COALESCE(complaints_3yr, 0),
         complaints_emergency_3yr = COALESCE(complaints_emergency_3yr, 0),
         complaints_open          = COALESCE(complaints_open, 0),
         evictions_3yr            = COALESCE(evictions_3yr, 0),
         evictions_total          = COALESCE(evictions_total, 0)
   WHERE in_hpd_registration;

  RAISE NOTICE 'refresh_complaints_and_evictions: %', clock_timestamp() - t0;
END;
$$;
