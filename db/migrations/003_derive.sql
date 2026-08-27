-- 003_derive.sql
--
-- Turns raw source tables into the two things the API actually serves:
--   (PLUTO lives in aptright.pluto, loaded by etl/load_pluto.sh rather than by
--    nycdb -- see that script's header for why.)
--   aptright.violation_scored  -- one row per violation, classified, indexed by BBL
--   aptright.building_metrics  -- one row per BBL, aggregated
--
-- Classification and outcome derivation live in ONE view so the per-violation
-- rows the report displays and the aggregates the score consumes can never
-- disagree with each other.

-- ---------------------------------------------------------------------------
-- Outcome derivation
--
-- HPD does not publish a "cured on time" flag, so we derive it. Verified
-- against the real status vocabulary in the 2026-08 data (11,175,406 rows):
--
--   VIOLATION CLOSED                      4,988,373
--   VIOLATION DISMISSED                   3,275,574   <- 29% of the corpus
--   NOV SENT OUT                          1,698,466
--   FIRST NO ACCESS TO RE-INSPECT           328,632
--   NOT COMPLIED WITH                       242,084
--   NOV CERTIFIED LATE                       68,049
--   INVALID CERTIFICATION                    48,576
--   FALSE CERTIFICATION                      11,018
--   NOV CERTIFIED ON TIME                     6,724
--
-- Two things this vocabulary forces, which pure date arithmetic gets wrong:
--
-- 1. DISMISSED IS NOT A CURE. A dismissal means HPD withdrew the notice, not
--    that anyone fixed anything. Dismissed rows usually carry a status date
--    before the deadline, so date-only logic would score them as cured on time
--    and hand landlords credit for 3.28M repairs that never happened. They are
--    their own outcome, excluded from the cure rate and weighted 0 in scoring.
--
-- 2. HPD STATES LATENESS DIRECTLY. "NOV CERTIFIED LATE", "NOT COMPLIED WITH",
--    "FALSE CERTIFICATION" and "INVALID CERTIFICATION" are explicit and more
--    reliable than comparing dates, so they are checked first. A false or
--    invalid certification is a claimed repair that was not real -- crediting
--    it as an on-time cure would invert the signal.
--
-- Dates are the fallback:
--   deadline  = NewCorrectByDate if HPD extended it, else OriginalCorrectByDate
--   closed_on = CertifiedDate if the owner certified, else CurrentStatusDate
--
-- An OPEN violation past its deadline is NOT cured and counts against the cure
-- rate; an open violation still inside its correction window is not yet
-- determinable and is excluded from the denominator. Counting a landlord as
-- failing before their legal deadline has passed would be unfair to publish
-- about a named business.
-- ---------------------------------------------------------------------------
DROP VIEW IF EXISTS aptright.v_violation_classified;
DROP VIEW IF EXISTS aptright.v_violation_outcome;

-- Created only when the raw nycdb table is present.
--
-- A hosted database does not carry public.hpd_violations at all: 005 drops it,
-- because the API never reads it and the daily incremental sync writes straight
-- into aptright.violation_scored from the Socrata API. Without this guard the
-- whole migration set is unappliable to the very deployment shape it targets --
-- `CREATE VIEW` validates its FROM clause at creation time, so it aborts, and
-- every later migration cascades.
DO $guard$
BEGIN
  IF to_regclass('public.hpd_violations') IS NULL THEN
    RAISE NOTICE 'public.hpd_violations absent; skipping bulk-rebuild view (expected on a hosted database)';
    RETURN;
  END IF;

  EXECUTE $view$
CREATE VIEW aptright.v_violation_outcome AS
SELECT
  v.violationid,
  v.buildingid,
  v.bbl,
  v.bin,
  upper(v.class)::char(1)                                   AS violation_class,
  v.novdescription                                          AS description,
  v.currentstatus                                           AS status,
  v.novissueddate                                           AS issued_date,
  v.apartment,
  v.rentimpairing,
  -- Neighborhood Tabulation Area, carried for P1 percentile bucketing.
  -- 99.97% of violation rows have one; PLUTO does not publish NTA, so a
  -- building with no violations at all has no NTA here.
  v.nta,
  COALESCE(v.newcorrectbydate, v.originalcorrectbydate)     AS deadline,
  COALESCE(v.certifieddate, v.currentstatusdate)            AS closed_on,
  CASE
    WHEN v.violationstatus ILIKE 'open' THEN 'open'
    -- Withdrawn by HPD. Neither a cure nor a failure; see header note 1.
    WHEN v.currentstatus ILIKE '%DISMISS%' THEN 'dismissed'
    -- HPD's explicit verdicts beat date arithmetic; see header note 2.
    WHEN v.currentstatus ILIKE '%CERTIFIED LATE%'
      OR v.currentstatus ILIKE '%NOT COMPLIED%'
      OR v.currentstatus ILIKE '%FALSE CERTIFICATION%'
      OR v.currentstatus ILIKE '%INVALID CERTIFICATION%' THEN 'closedLate'
    WHEN v.currentstatus ILIKE '%CERTIFIED ON TIME%' THEN 'closedOnTime'
    -- Otherwise compare the correction deadline against the closing date.
    WHEN COALESCE(v.newcorrectbydate, v.originalcorrectbydate) IS NOT NULL
     AND COALESCE(v.certifieddate, v.currentstatusdate) IS NOT NULL
    THEN CASE
      WHEN COALESCE(v.certifieddate, v.currentstatusdate)
           <= COALESCE(v.newcorrectbydate, v.originalcorrectbydate)
      THEN 'closedOnTime' ELSE 'closedLate' END
    ELSE 'closedOnTime'
  END AS outcome
FROM public.hpd_violations v
WHERE v.bbl IS NOT NULL;
  $view$;
END
$guard$;

-- ---------------------------------------------------------------------------
-- Materialized per-violation rows. The report page reads this directly, so the
-- request path never runs a regex over 4M rows.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptright.violation_scored (
  violationid      integer PRIMARY KEY,
  buildingid       integer,
  bbl              char(10) NOT NULL,
  bin              char(7),
  violation_class  char(1),
  category         text     NOT NULL,
  category_matched boolean  NOT NULL,
  outcome          text     NOT NULL,
  status           text,
  description      text,
  issued_date      date,
  deadline         date,
  closed_on        date,
  apartment        text,
  rentimpairing    boolean,
  nta              text
);
CREATE INDEX IF NOT EXISTS violation_scored_bbl_idx ON aptright.violation_scored (bbl, issued_date DESC);

-- ---------------------------------------------------------------------------
-- Per-BBL aggregates.
--
-- p_bbls NULL  => rebuild every building (the nightly/bootstrap path)
-- p_bbls array => rebuild only those buildings (the incremental path)
--
-- Both callers share this one body so the daily delta and the full rebuild can
-- never drift into computing metrics differently.
--
-- Aggregated in CTEs rather than one wide join: joining violation rows directly
-- against hpd_contacts multiplies every violation by the number of contacts on
-- the registration -- a building with 1,000 violations, 3 head officers and 2
-- agents would produce 6,000 intermediate rows, across 11.2M violations.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptright.refresh_building_metrics(
  p_bbls  text[] DEFAULT NULL,
  p_as_of date   DEFAULT CURRENT_DATE
) RETURNS bigint AS $$
DECLARE
  n bigint;
BEGIN
  IF p_bbls IS NULL THEN
    TRUNCATE aptright.building_metrics;
  ELSE
    DELETE FROM aptright.building_metrics WHERE bbl = ANY(p_bbls);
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
      -- Cure rate: violations whose correction deadline has passed. Dismissed
      -- rows are excluded from BOTH halves -- the city withdrew them, so they
      -- say nothing about whether this owner repairs things.
      COUNT(*) FILTER (WHERE deadline IS NOT NULL AND deadline < p_as_of
                         AND outcome <> 'dismissed')::int             AS cure_n,
      COUNT(*) FILTER (WHERE deadline IS NOT NULL AND deadline < p_as_of
                         AND outcome = 'closedOnTime')::int           AS cured
    FROM aptright.violation_scored
    WHERE p_bbls IS NULL OR bbl = ANY(p_bbls)
    GROUP BY bbl
  ),
  reg AS (
    -- One registration per BBL: the most recently expiring. HPD registration
    -- goes stale after a building is sold, so the newest record is the one most
    -- likely to name the current owner.
    SELECT DISTINCT ON (bbl) bbl, registrationid, registrationenddate
    FROM public.hpd_registrations
    WHERE bbl IS NOT NULL AND (p_bbls IS NULL OR bbl = ANY(p_bbls))
    ORDER BY bbl, registrationenddate DESC NULLS LAST
  ),
  reg_contacts AS (
    SELECT
      r.bbl, r.registrationid, r.registrationenddate,
      MAX(NULLIF(trim(COALESCE(c.firstname, '') || ' ' || COALESCE(c.lastname, '')), ''))
        FILTER (WHERE c.type = 'HeadOfficer')                         AS head_officer_name,
      MAX(COALESCE(
            NULLIF(trim(COALESCE(c.firstname, '') || ' ' || COALESCE(c.lastname, '')), ''),
            NULLIF(trim(c.corporationname), '')))
        FILTER (WHERE c.type = 'Agent')                               AS managing_agent_name
    FROM reg r
    LEFT JOIN public.hpd_contacts c ON c.registrationid = r.registrationid
    GROUP BY r.bbl, r.registrationid, r.registrationenddate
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
    registration_id, registration_expiry, head_officer_name, managing_agent_name
  )
  SELECT
    b.bbl, v.bin,
    (p.bbl IS NOT NULL), (rc.registrationid IS NOT NULL),
    p.numbldgs::smallint, now(), v.nta,
    p.unitsres, p.unitstotal, p.yearbuilt, p.bldgclass, p.numfloors,
    COALESCE(v.open_a, 0), COALESCE(v.open_b, 0), COALESCE(v.open_c, 0),
    COALESCE(v.total_3yr, 0),
    -- NULL when we have no unit count: an un-normalized rate punishes big
    -- buildings for being big, and a wrong number is worse than no number.
    CASE WHEN p.unitsres > 0
         THEN ROUND(COALESCE(v.total_3yr, 0)::numeric / p.unitsres / 3.0, 3) END,
    CASE WHEN COALESCE(v.cure_n, 0) > 0
         THEN ROUND(v.cured::numeric / v.cure_n, 3) END,
    COALESCE(v.cure_n, 0),
    rc.registrationid, rc.registrationenddate,
    rc.head_officer_name, rc.managing_agent_name
  FROM candidates b
  LEFT JOIN v_agg        v  ON v.bbl  = b.bbl
  LEFT JOIN aptright.pluto p ON p.bbl = b.bbl
  LEFT JOIN reg_contacts rc ON rc.bbl = b.bbl
  -- Keep only lots a renter could plausibly ask about. 637,096 of 859,124 tax
  -- lots have no violations, no HPD registration and fewer than 3 residential
  -- units -- vacant land, garages, single-family homes. Storing them cost real
  -- money and answered no question: a report for one of them renders "we have
  -- no records for this building" either way.
  WHERE COALESCE(v.total_3yr, 0) > 0
     OR v.bbl IS NOT NULL
     OR rc.registrationid IS NOT NULL
     OR COALESCE(p.unitsres, 0) >= 3;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Refresh. Idempotent: safe to re-run at any time.
-- Returns a coverage report -- see the note at the bottom on why.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptright.refresh_all(p_as_of date DEFAULT CURRENT_DATE)
RETURNS TABLE (metric text, value numeric) AS $$
DECLARE
  v_case text;
  t0     timestamptz;
BEGIN
  -- Per-step timings via RAISE NOTICE. This function moves 11.2M rows; when it
  -- runs long you need to know which step, not guess. psql prints these live.
  SET LOCAL synchronous_commit = off;
  -- 1. per-violation ------------------------------------------------------
  -- PERFORMANCE, THE HARD-WON PART:
  -- The obvious way to apply the rules is LEFT JOIN LATERAL against
  -- violation_category_rules, ordered by priority, LIMIT 1. It reads well and
  -- it is unusably slow: Postgres runs that correlated subplan once per row,
  -- 11.2M times. With 7 rules it took 11 minutes; at 16 rules it had not
  -- finished after 85 minutes and was killed.
  --
  -- Instead we generate one flat CASE from the same table and EXECUTE it. A
  -- CASE short-circuits on first match, so a row matching an early rule never
  -- evaluates the rest, and there is no per-row subplan at all. The rules stay
  -- data -- editable and auditable without a redeploy -- which was the whole
  -- point of putting them in a table.
  --
  -- ORDER BY priority here is what makes ordering load-bearing; see
  -- db/migrations/002 for which pairs depend on it and why.
  SELECT string_agg(
           format('WHEN o.description ~* %L THEN %L', pattern, category),
           E'\n         ' ORDER BY priority)
    INTO v_case
    FROM aptright.violation_category_rules;

  IF v_case IS NULL THEN
    RAISE EXCEPTION 'aptright.violation_category_rules is empty; run migration 002';
  END IF;

  t0 := clock_timestamp();
  TRUNCATE aptright.violation_scored;

  -- Drop indexes before the bulk insert and rebuild after. Maintaining the
  -- primary key and the (bbl, issued_date) btree while streaming in 11.2M rows
  -- dominates this step -- the classification SELECT itself measures ~6 min,
  -- but the indexed INSERT had not finished at 21. Building both indexes once,
  -- at the end, over sorted data is far cheaper than 11.2M incremental updates.
  ALTER TABLE aptright.violation_scored DROP CONSTRAINT IF EXISTS violation_scored_pkey;
  DROP INDEX IF EXISTS aptright.violation_scored_bbl_idx;

  EXECUTE format($f$
    INSERT INTO aptright.violation_scored (
      violationid, buildingid, bbl, bin, violation_class, category,
      category_matched, outcome, status, description, issued_date,
      deadline, closed_on, apartment, rentimpairing, nta)
    SELECT violationid, buildingid, bbl, bin, violation_class,
           COALESCE(cat, 'other'), (cat IS NOT NULL), outcome, status,
           description, issued_date, deadline, closed_on, apartment,
           rentimpairing, nta
    FROM (
      SELECT o.*, CASE %s ELSE NULL END AS cat
      FROM aptright.v_violation_outcome o
    ) t
  $f$, v_case);

  RAISE NOTICE 'step 1 classify+insert: %', clock_timestamp() - t0;

  t0 := clock_timestamp();
  ALTER TABLE aptright.violation_scored ADD PRIMARY KEY (violationid);
  CREATE INDEX violation_scored_bbl_idx
    ON aptright.violation_scored (bbl, issued_date DESC);
  RAISE NOTICE 'step 1 reindex: %', clock_timestamp() - t0;

  t0 := clock_timestamp();
  ANALYZE aptright.violation_scored;
  RAISE NOTICE 'step 1 analyze: %', clock_timestamp() - t0;
  t0 := clock_timestamp();

  -- 2. per-BBL aggregates -------------------------------------------------
  PERFORM aptright.refresh_building_metrics(NULL, p_as_of);

  RAISE NOTICE 'step 2 aggregate: %', clock_timestamp() - t0;

  t0 := clock_timestamp();
  ANALYZE aptright.building_metrics;
  RAISE NOTICE 'step 2 analyze: %', clock_timestamp() - t0;
  t0 := clock_timestamp();

  -- 3. coverage report ----------------------------------------------------
  -- The category classifier is the largest single source of scoring error:
  -- a description misrouted from 'lead' to 'other' moves its weight 15x -> 2x.
  -- If match_rate is low the weights are theater, and whoever ran this refresh
  -- needs to see that immediately rather than discovering it from a user.
  RAISE NOTICE 'step 3 coverage starting';

  RETURN QUERY
    SELECT 'violations_total'::text, COUNT(*)::numeric FROM aptright.violation_scored
    UNION ALL
    SELECT 'category_match_rate',
           ROUND(AVG(CASE WHEN category_matched THEN 1 ELSE 0 END), 4)
    FROM aptright.violation_scored
    UNION ALL
    SELECT 'dismissed_share',
           ROUND(AVG(CASE WHEN outcome = 'dismissed' THEN 1 ELSE 0 END), 4)
    FROM aptright.violation_scored
    UNION ALL
    SELECT 'buildings_total', COUNT(*)::numeric FROM aptright.building_metrics
    UNION ALL
    SELECT 'buildings_scoreable',
           COUNT(*) FILTER (WHERE unit_count_res IS NOT NULL AND unit_count_res > 0)::numeric
    FROM aptright.building_metrics;
END;
$$ LANGUAGE plpgsql;
