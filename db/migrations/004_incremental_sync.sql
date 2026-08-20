-- 004_incremental_sync.sql
--
-- Daily incremental sync, so ongoing updates never move the whole corpus.
--
-- THE NUMBERS THAT JUSTIFY THIS:
-- The bootstrap path downloads a 4.9GB CSV and rebuilds 11,175,406 rows, which
-- takes about two hours of downloading and fifteen minutes of refresh. But
-- Socrata exposes a queryable `:updated_at`, and measured against the live API:
--
--     rows changed in the last 1 day   ~101,000   (0.9% of the corpus)
--     rows changed in the last 7 days   156,267   (1.4% of the corpus)
--
-- So a daily job needs roughly one percent of the data. Pulling all 11.2M rows
-- to discover that ~20k changed is the single most wasteful thing this system
-- could do, and it is what a naive scheduled full-reload would do every night.
--
-- This also makes the job fit inside a Vercel Function: a full rebuild cannot
-- run in 300 seconds, and an incremental sync finishes in a fraction of it.

-- ---------------------------------------------------------------------------
-- Where each dataset's sync got to.
--
-- watermark is a Socrata :updated_at value, NOT our own clock. Using our clock
-- would silently skip rows whenever the city publishes late or our job runs
-- early -- the classic incremental-sync data-loss bug.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.sync_state (
  dataset       text        PRIMARY KEY,
  watermark     timestamptz NOT NULL,
  last_run_at   timestamptz NOT NULL DEFAULT now(),
  rows_synced   bigint      NOT NULL DEFAULT 0,
  -- Set when a run stops early against its time budget, so the next run knows
  -- it is catching up rather than idle.
  incomplete    boolean     NOT NULL DEFAULT false
);

-- ---------------------------------------------------------------------------
-- Classify one description against the rules table.
--
-- The bulk path in 003 generates a flat CASE for speed across 11.2M rows; at
-- delta scale (~20k rows) this straightforward lookup is plenty fast and much
-- easier to read. Both apply the same rules in the same priority order, so
-- they cannot disagree about what a description means.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptscore.classify_violation(p_description text)
RETURNS text AS $$
  SELECT r.category
  FROM aptscore.violation_category_rules r
  WHERE p_description ~* r.pattern
  ORDER BY r.priority
  LIMIT 1;
$$ LANGUAGE sql STABLE;

-- ---------------------------------------------------------------------------
-- Upsert a batch of violations straight from the Socrata JSON payload.
--
-- Takes the API response as-is so the caller does no per-row work in
-- JavaScript. Returns the distinct BBLs touched, which is what the caller
-- feeds to refresh_building_metrics -- recomputing only the buildings that
-- actually changed instead of all 859k.
--
-- Outcome derivation is duplicated from the v_violation_outcome view in 003
-- because the view reads public.hpd_violations, which a hosted deployment does
-- not carry (see 005). The logic and its rationale live in 003's header; if
-- you change one, change both.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptscore.upsert_violations(p_rows jsonb)
RETURNS TABLE (affected_bbl char(10)) AS $$
  WITH incoming AS (
    SELECT
      (r->>'violationid')::integer                       AS violationid,
      NULLIF(r->>'buildingid','')::integer               AS buildingid,
      lpad(r->>'bbl', 10, '0')::char(10)                 AS bbl,
      NULLIF(r->>'bin','')::char(7)                      AS bin,
      upper(NULLIF(r->>'class',''))::char(1)             AS violation_class,
      r->>'novdescription'                               AS description,
      r->>'currentstatus'                                AS status,
      NULLIF(r->>'novissueddate','')::date               AS issued_date,
      NULLIF(r->>'apartment','')                         AS apartment,
      (r->>'rentimpairing') IN ('true','Y','y')          AS rentimpairing,
      NULLIF(r->>'nta','')                               AS nta,
      COALESCE(NULLIF(r->>'newcorrectbydate','')::date,
               NULLIF(r->>'originalcorrectbydate','')::date) AS deadline,
      COALESCE(NULLIF(r->>'certifieddate','')::date,
               NULLIF(r->>'currentstatusdate','')::date)     AS closed_on,
      r->>'violationstatus'                              AS violationstatus
    FROM jsonb_array_elements(p_rows) AS r
    WHERE r->>'bbl' IS NOT NULL AND r->>'violationid' IS NOT NULL
  ),
  shaped AS (
    SELECT
      i.*,
      aptscore.classify_violation(i.description) AS cat,
      CASE
        WHEN i.violationstatus ILIKE 'open' THEN 'open'
        WHEN i.status ILIKE '%DISMISS%' THEN 'dismissed'
        WHEN i.status ILIKE '%CERTIFIED LATE%'
          OR i.status ILIKE '%NOT COMPLIED%'
          OR i.status ILIKE '%FALSE CERTIFICATION%'
          OR i.status ILIKE '%INVALID CERTIFICATION%' THEN 'closedLate'
        WHEN i.status ILIKE '%CERTIFIED ON TIME%' THEN 'closedOnTime'
        WHEN i.deadline IS NOT NULL AND i.closed_on IS NOT NULL
          THEN CASE WHEN i.closed_on <= i.deadline
                    THEN 'closedOnTime' ELSE 'closedLate' END
        ELSE 'closedOnTime'
      END AS outcome
    FROM incoming i
  ),
  upserted AS (
    INSERT INTO aptscore.violation_scored (
      violationid, buildingid, bbl, bin, violation_class, category,
      category_matched, outcome, status, description, issued_date,
      deadline, closed_on, apartment, rentimpairing, nta)
    SELECT violationid, buildingid, bbl, bin, violation_class,
           COALESCE(cat,'other'), (cat IS NOT NULL), outcome, status,
           description, issued_date, deadline, closed_on, apartment,
           rentimpairing, nta
    FROM shaped
    ON CONFLICT (violationid) DO UPDATE SET
      buildingid       = EXCLUDED.buildingid,
      bbl              = EXCLUDED.bbl,
      bin              = EXCLUDED.bin,
      violation_class  = EXCLUDED.violation_class,
      category         = EXCLUDED.category,
      category_matched = EXCLUDED.category_matched,
      -- Status is the field that actually churns: violations open, then close,
      -- then get certified late. That churn is the whole reason to re-sync.
      outcome          = EXCLUDED.outcome,
      status           = EXCLUDED.status,
      description      = EXCLUDED.description,
      issued_date      = EXCLUDED.issued_date,
      deadline         = EXCLUDED.deadline,
      closed_on        = EXCLUDED.closed_on,
      apartment        = EXCLUDED.apartment,
      rentimpairing    = EXCLUDED.rentimpairing,
      nta              = EXCLUDED.nta
    RETURNING bbl
  )
  SELECT DISTINCT bbl FROM upserted;
$$ LANGUAGE sql;
