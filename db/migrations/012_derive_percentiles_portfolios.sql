-- 012_derive_percentiles_portfolios.sql
--
-- Computes weighted load, neighbourhood percentiles, and landlord portfolios.
-- Weights come from the tables synced by scripts/sync-scoring-weights.mjs, so
-- this ranks buildings by exactly the quantity packages/scoring scores them on.

-- ---------------------------------------------------------------------------
-- Weighted violation load per unit per year -- the same formula as
-- packages/scoring: base[category] x class_mult x recency x status_mult,
-- summed, divided by units and by the decay integral (half-life / ln 2) rather
-- than by the raw lookback window, because recency decay has already
-- discounted the old rows and dividing by the full window would double-count
-- that discount.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptright.refresh_weighted_load(p_as_of date DEFAULT CURRENT_DATE)
RETURNS bigint AS $$
DECLARE
  n         bigint;
  half_life numeric;
  lookback  numeric;
  min_units numeric;
BEGIN
  SELECT value INTO half_life FROM aptright.scoring_scalar WHERE key = 'recencyHalfLifeYears';
  SELECT value INTO lookback  FROM aptright.scoring_scalar WHERE key = 'lookbackYears';
  SELECT value INTO min_units FROM aptright.scoring_scalar WHERE key = 'minUnitsForNormalization';

  IF half_life IS NULL THEN
    RAISE EXCEPTION 'scoring weights not synced; run scripts/sync-scoring-weights.mjs';
  END IF;

  WITH loads AS (
    SELECT
      v.bbl,
      SUM(
        COALESCE(cw.weight, (SELECT weight FROM aptright.scoring_category_weight
                              WHERE category = 'other'))
        * COALESCE(cm.mult, 1)
        -- date minus date yields an integer number of days in Postgres, not
        -- an interval, so age is computed directly in days.
        * power(0.5, ((p_as_of - v.issued_date)::numeric / 365.2425) / half_life)
        * COALESCE(sm.mult, 1)
      ) AS total_weight
    FROM aptright.violation_scored v
    -- LEFT JOIN with fallbacks, not INNER JOIN. An inner join silently DROPS
    -- any violation whose class, category or outcome is not in the weight
    -- tables, so a value the city adds later would quietly stop counting
    -- towards the score while everything appeared to work. HPD's Class I --
    -- 9.8% of the corpus -- was being dropped exactly this way. Mirrors the
    -- fallbacks in packages/scoring.
    LEFT JOIN aptright.scoring_category_weight cw ON cw.category = v.category
    LEFT JOIN aptright.scoring_class_mult      cm ON cm.violation_class = v.violation_class
    LEFT JOIN aptright.scoring_status_mult     sm ON sm.outcome = v.outcome
    WHERE v.issued_date IS NOT NULL
      AND v.issued_date >= p_as_of - (lookback || ' years')::interval
    GROUP BY v.bbl
  )
  UPDATE aptright.building_metrics bm
     -- power() returns double precision, so the sum is cast back to numeric
     -- before rounding; round(double, int) does not exist in Postgres.
     -- unit_count_effective, not unit_count_res: PLUTO's figure is wrong for
     -- 561 buildings and a wrong denominator produces a confidently wrong
     -- score. See db/migrations/015.
     SET weighted_load = ROUND(
           (COALESCE(l.total_weight, 0)
            / GREATEST(bm.unit_count_effective, min_units)
            / (half_life / ln(2)))::numeric, 3)
    FROM (SELECT bbl, total_weight FROM loads) l
   WHERE bm.bbl = l.bbl
     AND bm.unit_count_effective IS NOT NULL AND bm.unit_count_effective > 0;

  GET DIAGNOSTICS n = ROW_COUNT;

  -- A scoreable building with no violations in the window has a load of zero,
  -- not an unknown one -- otherwise the cleanest buildings would be excluded
  -- from the ranking they should top.
  UPDATE aptright.building_metrics
     SET weighted_load = 0
   WHERE weighted_load IS NULL
     AND unit_count_effective IS NOT NULL AND unit_count_effective > 0;

  RETURN n;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Neighbourhood percentiles.
--
-- Ranked within NTA, because a violation rate that is unremarkable in one
-- neighbourhood is an outlier in another, and a renter is choosing between
-- places they can actually afford in areas they are actually looking at.
--
-- Thin neighbourhoods are left NULL rather than ranked against a handful of
-- neighbours: "worse than 80% of buildings here" from a sample of five is a
-- statement the data cannot support.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptright.refresh_percentiles(p_min_sample int DEFAULT 30)
RETURNS bigint AS $$
DECLARE n bigint;
BEGIN
  WITH ranked AS (
    SELECT
      bbl,
      nta,
      -- cume_dist gives the share at or below this load; a building with the
      -- lightest record should read as worse than 0%, so rank strictly below.
      ROUND(100 * PERCENT_RANK() OVER (PARTITION BY nta ORDER BY weighted_load))::smallint AS pct,
      COUNT(*) OVER (PARTITION BY nta)::int AS sample
    FROM aptright.building_metrics
    WHERE nta IS NOT NULL
      AND weighted_load IS NOT NULL
      AND unit_count_effective >= 3
  )
  UPDATE aptright.building_metrics bm
     SET worse_than_pct_nta = CASE WHEN r.sample >= p_min_sample THEN r.pct END,
         nta_sample_size    = r.sample
    FROM ranked r
   WHERE bm.bbl = r.bbl;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql;

-- ---------------------------------------------------------------------------
-- Landlord portfolios. See 011 for why this grouping is coarse and what the
-- UI must therefore say about it.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION aptright.refresh_portfolios(p_as_of date DEFAULT CURRENT_DATE)
RETURNS bigint AS $$
DECLARE n bigint;
BEGIN
  UPDATE aptright.building_metrics SET portfolio_id = NULL;
  TRUNCATE aptright.landlord_portfolios RESTART IDENTITY;

  INSERT INTO aptright.landlord_portfolios (
    head_officer_name, building_count, total_units, open_hazardous,
    cure_rate, cure_rate_n, violations_per_unit_per_year, worst_bbl
  )
  SELECT
    bm.head_officer_name,
    COUNT(*)::int,
    NULLIF(SUM(bm.unit_count_res), 0)::int,
    SUM(bm.open_violations_b + bm.open_violations_c)::int,
    -- Weighted by volume, not an average of per-building rates: one tidy
    -- six-unit building should not offset twenty neglected ones.
    CASE WHEN SUM(bm.cure_rate_n) > 0
         THEN ROUND(SUM(bm.cure_rate * bm.cure_rate_n) / SUM(bm.cure_rate_n), 3) END,
    COALESCE(SUM(bm.cure_rate_n), 0)::int,
    CASE WHEN SUM(bm.unit_count_res) > 0
         THEN ROUND(SUM(bm.total_violations_3yr)::numeric / SUM(bm.unit_count_res) / 3.0, 3) END,
    (ARRAY_AGG(bm.bbl ORDER BY bm.weighted_load DESC NULLS LAST))[1]
  FROM aptright.building_metrics bm
  WHERE bm.head_officer_name IS NOT NULL
  GROUP BY bm.head_officer_name;

  UPDATE aptright.building_metrics bm
     SET portfolio_id = p.id
    FROM aptright.landlord_portfolios p
   WHERE p.head_officer_name = bm.head_officer_name;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END;
$$ LANGUAGE plpgsql;
