-- Three datasets that nothing was watching.
--
-- dataset_versions held four rows -- violations, registrations, contacts and
-- PLUTO -- while three more tables sat behind live report copy with no record
-- of when they last moved. The health check added alongside this reads that
-- table, so a dataset absent from it is a dataset whose staleness cannot be
-- detected, only eventually noticed.
--
-- COMPLAINTS IS THE ONE THAT MATTERED. building_complaints is a rollup:
-- complaints_3yr, emergency_3yr, open_now, and no date anywhere. Reports print
-- "97 complaints in 3 years" and neither the page nor the database could say
-- which three years. A four-year-old figure and a fresh one were indistinguish-
-- able. window_end records where that window actually ends.
--
-- Re-runnable: every statement is IF NOT EXISTS or an upsert.

ALTER TABLE aptright.building_complaints
  ADD COLUMN IF NOT EXISTS window_end date;

-- The rollup on file was built on 2026-08-20 against complaints through the
-- day before. Stamped once here so the column starts truthful rather than null;
-- the loader maintains it from now on.
UPDATE aptright.building_complaints
   SET window_end = DATE '2026-08-19'
 WHERE window_end IS NULL;

INSERT INTO aptright.dataset_versions (dataset, source_url, row_count, loaded_at, data_as_of)
VALUES
  ('hpd_complaints',
   'https://data.cityofnewyork.us/resource/ygpa-z7cr.json',
   (SELECT count(*) FROM aptright.building_complaints),
   TIMESTAMPTZ '2026-08-20 00:00:00+00',
   DATE '2026-08-19'),
  -- Named 'evictions' to match what scripts/load-evictions.mjs already writes.
  -- Two names for one dataset would leave a second row nobody maintains.
  ('evictions',
   'https://data.cityofnewyork.us/resource/6z8x-wfk4.json',
   (SELECT count(*) FROM aptright.evictions),
   TIMESTAMPTZ '2026-08-20 00:00:00+00',
   (SELECT max(executed_date) FROM aptright.evictions)),
  -- Not a Socrata feed: these come from Department of Finance property tax
  -- statements, parsed per lot. Annual by nature -- a building's stabilized
  -- unit count is registered once a year -- so it is listed here to be watched,
  -- not to be synced nightly.
  ('rent_stabilization',
   'https://github.com/talos/nyc-stabilization-unit-counts',
   (SELECT count(*) FROM aptright.rent_stabilization),
   TIMESTAMPTZ '2026-08-20 00:00:00+00',
   (SELECT make_date(max(latest_year), 12, 31) FROM aptright.rent_stabilization))
ON CONFLICT (dataset) DO NOTHING;
