-- 005_slim_for_hosting.sql
--
-- Removes storage that costs money and answers no question. Measured on the
-- full 12GB development database:
--
--   public.hpd_violations          5456 MB   raw nycdb table; the API never reads it
--   aptscore.violation_scored      4046 MB   30.7% of rows are outside the scoring window
--   public.hpd_contacts            1201 MB   only two names per building survive into metrics
--   aptscore.building_metrics       607 MB   433 MB of it one JSON blob copied 859,124 times
--   public.hpd_business_addresses   366 MB   never queried
--   public.hpd_corporate_owners      66 MB   never queried
--
-- The application reads exactly three tables: aptscore.building_metrics,
-- aptscore.violation_scored and aptscore.dataset_versions (plus aptscore.pluto
-- during refresh). Everything else exists only to build those.

-- ---------------------------------------------------------------------------
-- 1. The replicated blob.
--
-- source_versions held an identical snapshot of dataset_versions on every row:
-- 433 MB to store one blob's worth of information. The report joins
-- dataset_versions directly, and always did -- nothing ever read this column.
-- ---------------------------------------------------------------------------
ALTER TABLE aptscore.building_metrics DROP COLUMN IF EXISTS source_versions;

-- ---------------------------------------------------------------------------
-- 2. Retention.
--
-- Old CLOSED violations can go. Old OPEN ones cannot, at any age.
--
-- The first version pruned on issue date alone, which deleted 794,821 still-open
-- violations citywide -- 507,248 of them Class B and 130,530 Class C. That is
-- 28% of every open violation in the city, and it made reports understate how
-- hazardous a building is, which is the worst direction for this product to be
-- wrong in. One Manhattan building showed 6 open violations against the city's
-- 10, the difference being unresolved Class B and C citations from 2007.
--
-- An open violation is a present-tense condition a prospective tenant would
-- inherit. Age does not diminish that; a hazard the owner has left unresolved
-- for eighteen years is worse than one raised last month, not stale. Recency
-- decay already handles its weight in the score -- retention should not also be
-- deciding what exists.
--
-- Closed violations are history, and history older than the scoring window
-- genuinely cannot move a score, so those still go.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptscore.prune_violations(p_retain_years int DEFAULT 11)
RETURNS bigint AS $$
DECLARE n bigint;
BEGIN
  DELETE FROM aptscore.violation_scored
   WHERE issued_date < CURRENT_DATE - (p_retain_years || ' years')::interval
     AND outcome <> 'open';
  GET DIAGNOSTICS n = ROW_COUNT;

  -- Non-negotiable. Deleting millions of rows leaves the planner believing the
  -- table is still its old size and shape, and the next step -- aggregating
  -- every violation to compute weighted load -- then picks a catastrophic plan.
  -- Measured: 45 seconds with fresh statistics, still unfinished after fifty
  -- minutes without them.
  ANALYZE aptscore.violation_scored;

  RETURN n;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- 3. Raw source tables.
--
-- Run ONLY on a hosted deployment, and only after building_metrics and
-- violation_scored are populated. A machine that runs `make etl-bootstrap` or
-- `make etl-refresh` needs these tables -- the full rebuild reads them. The
-- daily incremental sync does not: it upserts into aptscore.violation_scored
-- straight from the Socrata API.
--
-- Deliberately a function rather than a bare DROP, so applying migrations can
-- never destroy a developer's source data as a side effect.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptscore.drop_raw_sources()
RETURNS text AS $$
DECLARE freed text;
BEGIN
  SELECT pg_size_pretty(COALESCE(sum(pg_total_relation_size(c.oid)), 0))
    INTO freed
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname = 'public' AND c.relkind = 'r';

  DROP TABLE IF EXISTS
    public.hpd_violations,
    public.hpd_contacts,
    public.hpd_registrations,
    public.hpd_business_addresses,
    public.hpd_corporate_owners,
    public.hpd_registrations_grouped_by_bbl,
    public.hpd_registrations_grouped_by_bbl_with_contacts
  CASCADE;

  RETURN freed;
END;
$$ LANGUAGE plpgsql;
