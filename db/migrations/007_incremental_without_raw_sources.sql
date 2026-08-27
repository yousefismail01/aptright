-- 007_incremental_without_raw_sources.sql
--
-- Makes refresh_building_metrics work on a hosted database.
--
-- THE BUG THIS FIXES: the function joins public.hpd_registrations and
-- public.hpd_contacts for the owner's name and registration expiry. A hosted
-- deployment does not have those tables -- 005 drops them deliberately, since
-- they are 1.3GB that only the full rebuild reads. So the daily sync failed
-- outright with `relation "public.hpd_registrations" does not exist`, meaning
-- the scheduler could never work in production. It passed locally precisely
-- because local still has the raw data.
--
-- The fix carries the existing registration values forward. Registration
-- changes slowly -- an owner re-registers annually, and the data is refreshed
-- wholesale by `make etl-refresh` -- so preserving what we already know is
-- correct between full rebuilds, and far better than dropping an owner's name
-- from the report every time one of their violations changes status.
CREATE OR REPLACE FUNCTION aptright.refresh_building_metrics(
  p_bbls  text[] DEFAULT NULL,
  p_as_of date   DEFAULT CURRENT_DATE
) RETURNS bigint AS $$
DECLARE
  n         bigint;
  has_raw   boolean := to_regclass('public.hpd_registrations') IS NOT NULL
                   AND to_regclass('public.hpd_contacts') IS NOT NULL;
BEGIN
  -- Snapshot what we already know about ownership before the rows are removed.
  CREATE TEMP TABLE prior_reg ON COMMIT DROP AS
  SELECT bbl, registration_id, registration_expiry,
         head_officer_name, managing_agent_name, address
  FROM aptright.building_metrics
  WHERE p_bbls IS NULL OR bbl = ANY(p_bbls);

  IF p_bbls IS NULL THEN
    TRUNCATE aptright.building_metrics;
  ELSE
    DELETE FROM aptright.building_metrics WHERE bbl = ANY(p_bbls);
  END IF;

  IF has_raw THEN
    -- Full-rebuild path: recompute ownership from the source of truth.
    CREATE TEMP TABLE reg_src ON COMMIT DROP AS
    WITH reg AS (
      -- One registration per BBL: the most recently expiring. HPD registration
      -- goes stale after a sale, so the newest record is likeliest to name the
      -- current owner.
      SELECT DISTINCT ON (bbl) bbl, registrationid, registrationenddate,
             NULLIF(trim(COALESCE(housenumber,'') || ' ' || COALESCE(streetname,'')), '') AS address
      FROM public.hpd_registrations
      WHERE bbl IS NOT NULL AND (p_bbls IS NULL OR bbl = ANY(p_bbls))
      ORDER BY bbl, registrationenddate DESC NULLS LAST
    )
    SELECT
      r.bbl,
      r.registrationid                                          AS registration_id,
      r.registrationenddate                                     AS registration_expiry,
      r.address                                                 AS address,
      MAX(NULLIF(trim(COALESCE(c.firstname,'') || ' ' || COALESCE(c.lastname,'')), ''))
        FILTER (WHERE c.type = 'HeadOfficer')                   AS head_officer_name,
      MAX(COALESCE(
            NULLIF(trim(COALESCE(c.firstname,'') || ' ' || COALESCE(c.lastname,'')), ''),
            NULLIF(trim(c.corporationname), '')))
        FILTER (WHERE c.type = 'Agent')                         AS managing_agent_name
    FROM reg r
    LEFT JOIN public.hpd_contacts c ON c.registrationid = r.registrationid
    GROUP BY r.bbl, r.registrationid, r.registrationenddate, r.address;
  ELSE
    -- Hosted path: no raw tables, so carry forward what we already recorded.
    CREATE TEMP TABLE reg_src ON COMMIT DROP AS
    SELECT bbl, registration_id, registration_expiry,
           head_officer_name, managing_agent_name, address
    FROM prior_reg
    WHERE registration_id IS NOT NULL;
  END IF;

  WITH v_agg AS (
    SELECT
      bbl,
      MAX(bin)                                                        AS bin,
      MAX(nta)                                                        AS nta,
      COUNT(*) FILTER (WHERE outcome = 'open' AND violation_class = 'A')::int AS open_a,
      COUNT(*) FILTER (WHERE outcome = 'open' AND violation_class = 'B')::int AS open_b,
      COUNT(*) FILTER (WHERE outcome = 'open' AND violation_class = 'C')::int AS open_c,
      COUNT(*) FILTER (WHERE issued_date >= p_as_of - INTERVAL '3 years')::int AS total_3yr,
      -- Dismissed rows are excluded from both halves of the cure rate: the city
      -- withdrew them, so they say nothing about whether this owner repairs.
      COUNT(*) FILTER (WHERE deadline IS NOT NULL AND deadline < p_as_of
                         AND outcome <> 'dismissed')::int             AS cure_n,
      COUNT(*) FILTER (WHERE deadline IS NOT NULL AND deadline < p_as_of
                         AND outcome = 'closedOnTime')::int           AS cured
    FROM aptright.violation_scored
    WHERE p_bbls IS NULL OR bbl = ANY(p_bbls)
    GROUP BY bbl
  ),
  candidates AS (
    SELECT bbl FROM v_agg
    UNION
    SELECT bbl FROM aptright.pluto
     WHERE bbl IS NOT NULL AND (p_bbls IS NULL OR bbl = ANY(p_bbls))
  )
  INSERT INTO aptright.building_metrics (
    bbl, bin, in_pluto, in_hpd_registration, building_count_on_lot,
    last_refreshed_at, nta,
    unit_count_res, unit_count_total, year_built, building_class, num_floors,
    open_violations_a, open_violations_b, open_violations_c,
    total_violations_3yr, violations_per_unit_per_year,
    cure_rate, cure_rate_n,
    registration_id, registration_expiry, head_officer_name, managing_agent_name,
    address
  )
  SELECT
    b.bbl, v.bin,
    (p.bbl IS NOT NULL), (rc.registration_id IS NOT NULL),
    p.numbldgs::smallint, now(), v.nta,
    p.unitsres, p.unitstotal, p.yearbuilt, p.bldgclass, p.numfloors,
    COALESCE(v.open_a, 0), COALESCE(v.open_b, 0), COALESCE(v.open_c, 0),
    COALESCE(v.total_3yr, 0),
    CASE WHEN p.unitsres > 0
         THEN ROUND(COALESCE(v.total_3yr, 0)::numeric / p.unitsres / 3.0, 3) END,
    CASE WHEN COALESCE(v.cure_n, 0) > 0
         THEN ROUND(v.cured::numeric / v.cure_n, 3) END,
    COALESCE(v.cure_n, 0),
    rc.registration_id, rc.registration_expiry,
    rc.head_officer_name, rc.managing_agent_name, rc.address
  FROM candidates b
  LEFT JOIN v_agg          v  ON v.bbl  = b.bbl
  LEFT JOIN aptright.pluto p  ON p.bbl  = b.bbl
  LEFT JOIN reg_src        rc ON rc.bbl = b.bbl
  -- Keep only lots a renter could plausibly ask about; see 003.
  WHERE COALESCE(v.total_3yr, 0) > 0
     OR v.bbl IS NOT NULL
     OR rc.bbl IS NOT NULL
     OR COALESCE(p.unitsres, 0) >= 3;

  GET DIAGNOSTICS n = ROW_COUNT;
  DROP TABLE IF EXISTS prior_reg;
  DROP TABLE IF EXISTS reg_src;
  RETURN n;
END;
$$ LANGUAGE plpgsql;
