-- 010_geocode_cache.sql
--
-- Durable cache of address autocomplete results.
--
-- WHY: NYC GeoSearch is the only way into this product -- you cannot get a
-- report without first resolving an address to a BBL -- and it is a free
-- government service with no SLA. It returned 503 for a sustained period
-- during development, which took address entry down completely. Reports
-- themselves were unaffected, because the client posts a suggestion it already
-- holds; only *new* searches broke.
--
-- Postgres rather than Redis because we already have Postgres, and a cache that
-- only exists while an optional service is configured is no use during an
-- outage. Rows are small and self-limiting: one per distinct query string.
--
-- This is mitigation, not a cure. It covers queries someone has run before, so
-- it warms with use and does nothing on a cold deployment. The durable fix is
-- an address index built from data we already hold; see README.
CREATE TABLE IF NOT EXISTS aptscore.geocode_cache (
  query       text PRIMARY KEY,          -- normalised, lowercased query text
  suggestions jsonb NOT NULL,
  cached_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS geocode_cache_cached_at_idx ON aptscore.geocode_cache (cached_at);
