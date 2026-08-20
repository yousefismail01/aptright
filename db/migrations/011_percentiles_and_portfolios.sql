-- 011_percentiles_and_portfolios.sql
--
-- Two additions that both run on data already loaded.
--
-- (A) PERCENTILES. "43 out of 100" is not a fact a renter can act on; "worse
--     than 88% of buildings in Hamilton Heights" is. The plan called for this
--     from the start and it was deferred to P1.
--
-- (B) PORTFOLIOS. 62% of buildings belong to an owner who holds more than one,
--     and 17.9% belong to just 454 owners holding 21+ each. Where an owner's
--     record is consistent across two dozen buildings, it predicts a tenant's
--     experience better than any single building's violation count does.

-- ---------------------------------------------------------------------------
-- Scoring weights, mirrored into SQL.
--
-- packages/scoring is the source of truth and stays pure -- no database, no
-- network. But percentiles require ranking every building by the same weighted
-- load the scorer computes, which means SQL needs the same numbers.
--
-- Rather than hand-copying them (and letting the two drift apart silently,
-- producing a score and a percentile that disagree), these tables are
-- GENERATED from SCORING_CONFIG by scripts/sync-scoring-weights.mjs, and a test
-- asserts the two agree. Never edit them by hand.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.scoring_category_weight (
  category text PRIMARY KEY,
  weight   numeric NOT NULL
);
CREATE TABLE IF NOT EXISTS aptscore.scoring_class_mult (
  violation_class char(1) PRIMARY KEY,
  mult           numeric NOT NULL
);
CREATE TABLE IF NOT EXISTS aptscore.scoring_status_mult (
  outcome text PRIMARY KEY,
  mult    numeric NOT NULL
);
CREATE TABLE IF NOT EXISTS aptscore.scoring_scalar (
  key   text PRIMARY KEY,
  value numeric NOT NULL
);

ALTER TABLE aptscore.building_metrics
  ADD COLUMN IF NOT EXISTS weighted_load          numeric(10,3),
  -- Share of comparable buildings in the same neighbourhood with a LIGHTER
  -- record, i.e. "worse than N% of buildings here". Higher is worse.
  ADD COLUMN IF NOT EXISTS worse_than_pct_nta     smallint,
  ADD COLUMN IF NOT EXISTS nta_sample_size        integer,
  ADD COLUMN IF NOT EXISTS portfolio_id           integer;

CREATE INDEX IF NOT EXISTS building_metrics_portfolio_idx
  ON aptscore.building_metrics (portfolio_id);

-- ---------------------------------------------------------------------------
-- Portfolios.
--
-- Grouped by the Head Officer that Admin Code sec. 27-2098 requires every
-- registration to name -- the loophole that de-anonymises LLC ownership.
--
-- THIS IS A COARSE GROUPING AND THE UI MUST SAY SO. It matches on name alone,
-- so two different people called JOHN SMITH merge into one portfolio, and one
-- person registered under two spellings splits into two. JustFix's Who Owns
-- What does this properly, clustering a graph of registration contacts and
-- business addresses. Until we do the same, a portfolio is "buildings whose
-- HPD filings name this person", which is exactly what we say on the page --
-- not "buildings this person owns".
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.landlord_portfolios (
  id                    serial PRIMARY KEY,
  head_officer_name     text NOT NULL UNIQUE,
  building_count        integer NOT NULL,
  total_units           integer,
  open_hazardous        integer NOT NULL DEFAULT 0,
  -- Portfolio-wide, computed from the totals rather than by averaging each
  -- building's rate: a landlord with one tidy six-unit building and twenty
  -- neglected ones should not be flattered by an unweighted mean.
  cure_rate             numeric(4,3),
  cure_rate_n           integer NOT NULL DEFAULT 0,
  violations_per_unit_per_year numeric(8,3),
  worst_bbl             char(10),
  last_refreshed_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS landlord_portfolios_size_idx
  ON aptscore.landlord_portfolios (building_count DESC);
