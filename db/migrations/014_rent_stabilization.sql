-- 014_rent_stabilization.sql
--
-- Rent stabilization, as a record rather than an inference.
--
-- The plan treated this as a probabilistic guess from PLUTO -- pre-1974 and six
-- or more units -- because there is no public per-apartment registry. But there
-- is something much better at the BUILDING level: New York's Department of
-- Finance prints the number of rent-stabilized units on each property's annual
-- tax bill, and JustFix extracts those numbers into a public dataset with a
-- link to the source PDF for every figure.
--
-- That changes what we can say. Instead of "this building is probably
-- stabilized", we can say "the city's own tax bill recorded 42 stabilized units
-- here in 2024, down from 51 in 2018" -- and link to the bill.
--
-- WHAT THIS STILL IS NOT: proof about any particular apartment. A building can
-- hold stabilized and market-rate units side by side, and a unit's status turns
-- on its own rent history. Every surface must point to Ask HCR for the
-- authoritative per-apartment answer, and must never state that an apartment
-- is stabilized.
CREATE TABLE IF NOT EXISTS aptright.rent_stabilization (
  bbl              char(10) PRIMARY KEY,
  -- year -> unit count, as printed on that year's tax bill.
  counts           jsonb NOT NULL DEFAULT '{}'::jsonb,
  latest_year      smallint,
  latest_units     integer,
  earliest_year    smallint,
  earliest_units   integer,
  peak_units       integer,
  -- The DOF Statement of Account the latest figure was read from, so a reader
  -- can check the number against the city's own document.
  latest_source_url text,
  -- Tax benefits that carry a stabilization condition for their term.
  j51              boolean NOT NULL DEFAULT false,
  a421             boolean NOT NULL DEFAULT false,
  units_2007       integer,
  units_2017       integer
);
