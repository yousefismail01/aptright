-- 017_benchmarks.sql
--
-- Reference values, so no number on the report stands alone.
--
-- "109 open hazardous violations" tells a renter nothing. "109, where a typical
-- building this size has 4" tells them everything. The figures already exist in
-- the corpus; they were simply never computed.
--
-- Bucketed by size because a 6-unit walk-up and a 200-unit tower are not
-- comparable, and comparing them is exactly the mistake the per-unit
-- normalisation elsewhere exists to avoid.
CREATE TABLE IF NOT EXISTS aptscore.benchmarks (
  metric   text NOT NULL,
  bucket   text NOT NULL,
  median   numeric,
  p90      numeric,
  sample   integer NOT NULL,
  PRIMARY KEY (metric, bucket)
);

CREATE OR REPLACE FUNCTION aptscore.size_bucket(units integer)
RETURNS text AS $$
  SELECT CASE
    WHEN units IS NULL THEN 'unknown'
    WHEN units < 6   THEN 'small'    -- under 6 units
    WHEN units < 20  THEN 'medium'   -- 6 to 19
    WHEN units < 50  THEN 'large'    -- 20 to 49
    ELSE 'xlarge'                    -- 50 and up
  END;
$$ LANGUAGE sql IMMUTABLE;

CREATE OR REPLACE FUNCTION aptscore.refresh_benchmarks()
RETURNS bigint AS $$
DECLARE n bigint;
BEGIN
  TRUNCATE aptscore.benchmarks;

  -- Open hazardous violations, by building size.
  INSERT INTO aptscore.benchmarks (metric, bucket, median, p90, sample)
  SELECT 'open_hazardous',
         aptscore.size_bucket(unit_count_effective),
         percentile_cont(0.5) WITHIN GROUP (ORDER BY open_violations_b + open_violations_c),
         percentile_cont(0.9) WITHIN GROUP (ORDER BY open_violations_b + open_violations_c),
         count(*)::int
  FROM aptscore.building_metrics
  WHERE unit_count_effective IS NOT NULL
  GROUP BY 2;

  -- Repair rate. Only buildings with enough history to have a meaningful one,
  -- matching the threshold the report uses before it will show a rate at all.
  INSERT INTO aptscore.benchmarks (metric, bucket, median, p90, sample)
  SELECT 'cure_rate',
         aptscore.size_bucket(unit_count_effective),
         percentile_cont(0.5) WITHIN GROUP (ORDER BY cure_rate),
         percentile_cont(0.9) WITHIN GROUP (ORDER BY cure_rate),
         count(*)::int
  FROM aptscore.building_metrics
  WHERE cure_rate IS NOT NULL
    AND cure_rate_n >= (SELECT value FROM aptscore.scoring_scalar WHERE key = 'cureRateMinN')
    AND unit_count_effective IS NOT NULL
  GROUP BY 2;

  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN (SELECT count(*) FROM aptscore.benchmarks);
END;
$$ LANGUAGE plpgsql;
