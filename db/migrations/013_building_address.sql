-- 013_building_address.sql
--
-- A street address on each building row.
--
-- The portfolio view is the reason: "this owner holds 23 buildings" is only
-- actionable if we can name them, and a list of ten-digit BBLs is not something
-- a renter can do anything with. building_metrics previously held no address at
-- all -- reports get theirs from the geocoder, which only knows the one address
-- the user typed.
--
-- Sourced from HPD registrations, which name a house number and street per BBL.
-- Like the owner fields, it is carried forward on incremental refreshes, since
-- a hosted database does not keep the raw registration table.
ALTER TABLE aptscore.building_metrics
  ADD COLUMN IF NOT EXISTS address text;
