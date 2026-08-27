-- 006_pluto_table.sql
--
-- PLUTO's table shape belongs in migrations, not in the loader script.
--
-- It was originally created by `CREATE TABLE AS` inside etl/load_pluto.sh,
-- which meant a database built only from migrations had no aptright.pluto at
-- all. That is not merely untidy: refresh_building_metrics joins this table for
-- unit counts, and the daily sync calls that function. On a hosted database
-- without it, every building the sync touched would come back with a NULL
-- unit_count_res, and packages/scoring refuses to score a building it cannot
-- normalise -- so a working deployment would quietly stop scoring the very
-- buildings whose violations just changed.
CREATE TABLE IF NOT EXISTS aptright.pluto (
  bbl         char(10) PRIMARY KEY,
  unitsres    integer,
  unitstotal  integer,
  yearbuilt   smallint,
  bldgclass   text,
  numfloors   numeric,
  numbldgs    integer
);
