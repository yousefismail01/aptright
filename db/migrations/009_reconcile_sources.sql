-- 009_reconcile_sources.sql
--
-- Make the report's "Sources & freshness" panel describe THIS database.
--
-- THE BUG: dataset_versions row counts were written by the loader on the
-- machine that did the bootstrap, then carried into every downstream database
-- by pg_dump. A hosted deployment holding a Manhattan subset therefore claimed
-- 858,602 PLUTO records while holding 42,544, and listed hpd_registrations and
-- hpd_contacts -- tables that deployment does not have at all.
--
-- For a product whose stated rule is that every number traces to a source the
-- reader can check, a sources panel overstating its own contents by 20x is
-- exactly the number that must be right. row_count means "records this
-- deployment holds"; data_as_of continues to mean "when the city published it".
--
-- Registration and contact data survives as denormalised columns on
-- building_metrics even where the raw tables have been dropped, so those rows
-- stay listed -- counted by the buildings we actually have values for, rather
-- than by a raw row count we can no longer substantiate.
CREATE OR REPLACE FUNCTION aptright.reconcile_dataset_versions()
RETURNS TABLE (dataset text, row_count bigint) AS $$
BEGIN
  -- The OUT parameters shadow the table's own columns, so every reference to
  -- them below is qualified.
  UPDATE aptright.dataset_versions d
     SET row_count = c.n
    FROM (
      SELECT 'hpd_violations'::text AS ds,
             (SELECT count(*) FROM aptright.violation_scored) AS n
      UNION ALL
      SELECT 'pluto_latest',
             (SELECT count(*) FROM aptright.pluto)
      UNION ALL
      SELECT 'hpd_registrations',
             (SELECT count(*) FROM aptright.building_metrics
               WHERE registration_id IS NOT NULL)
      UNION ALL
      SELECT 'hpd_contacts',
             (SELECT count(*) FROM aptright.building_metrics
               WHERE head_officer_name IS NOT NULL OR managing_agent_name IS NOT NULL)
    ) c
   WHERE d.dataset = c.ds;

  -- Never advertise a dataset this deployment holds nothing from.
  DELETE FROM aptright.dataset_versions d WHERE d.row_count = 0;

  RETURN QUERY
    SELECT d.dataset, d.row_count FROM aptright.dataset_versions d ORDER BY d.dataset;
END;
$$ LANGUAGE plpgsql;
