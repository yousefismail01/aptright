-- 001_aptscore_schema.sql
--
-- AptScore owns the `aptscore` schema. nycdb owns `public`.
-- This separation is deliberate: `nycdb --load` drops and recreates its tables,
-- so anything we derive must live outside `public` or it gets destroyed on every
-- ETL refresh.

CREATE SCHEMA IF NOT EXISTS aptscore;

-- ---------------------------------------------------------------------------
-- dataset_versions: what raw data is currently loaded, and how stale it is.
-- The ETL writes one row per nycdb dataset it loads. The report page's sources
-- footer reads this directly. A dataset that is NOT loaded has NO row here --
-- absence is meaningful and must render as "not loaded", never as zero.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.dataset_versions (
  dataset       text        PRIMARY KEY,   -- 'hpd_violations', 'pluto_latest', ...
  source_url    text        NOT NULL,
  row_count     bigint      NOT NULL,
  loaded_at     timestamptz NOT NULL DEFAULT now(),
  -- Publication date of the underlying city data, when we can determine it.
  -- Distinct from loaded_at: we may load Monday a file the city cut on Friday.
  data_as_of    date
);

-- ---------------------------------------------------------------------------
-- building_metrics: one row per BBL. The scoring engine's aggregate input.
--
-- NOTE: this table alone cannot produce a Building Condition score. The
-- violation weighting formula is per-violation, so the API also loads raw
-- violation rows and passes both to packages/scoring. This table carries the
-- aggregates, the presence flags, and the provenance.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS aptscore.building_metrics (
  bbl                  char(10)    PRIMARY KEY,
  bin                  char(7),

  -- --- presence / provenance -----------------------------------------------
  -- These gate the UI. A building absent from HPD registration is not a
  -- well-behaved building; it is a building we know nothing about, and the
  -- report must say so rather than scoring it well by default.
  in_pluto             boolean     NOT NULL,
  in_hpd_registration  boolean     NOT NULL,
  -- >1 means this tax lot carries multiple buildings, so lot-level violation
  -- counts may describe a different structure than the one the user typed.
  -- Surface it; do not silently aggregate.
  --
  -- Sourced from PLUTO's numbldgs, which counts buildings actually standing on
  -- the lot. Counting distinct BINs among violations instead would undercount:
  -- a three-building lot where only one building has ever been cited would
  -- report 1, and the warning would never fire for exactly the lots that need
  -- it most.
  building_count_on_lot smallint,
  -- NOTE: there is deliberately no per-row snapshot of dataset_versions here.
  -- An earlier revision stored one, and because the blob is identical for every
  -- building it cost 433MB to hold a single blob's worth of information --
  -- 71% of this table. The report joins aptscore.dataset_versions instead.
  last_refreshed_at    timestamptz NOT NULL DEFAULT now(),

  -- --- PLUTO ---------------------------------------------------------------
  -- unit_count_res NULL => we cannot normalize per unit. Every derived
  -- per-unit metric below must be NULL too, not 0, and the UI must not
  -- present a per-unit figure.
  unit_count_res       integer,
  unit_count_total     integer,
  year_built           smallint,
  building_class       text,
  num_floors           numeric(5,2),
  nta                  text,

  -- --- violations ----------------------------------------------------------
  open_violations_a    integer     NOT NULL DEFAULT 0,
  open_violations_b    integer     NOT NULL DEFAULT 0,
  open_violations_c    integer     NOT NULL DEFAULT 0,
  total_violations_3yr integer     NOT NULL DEFAULT 0,
  violations_per_unit_per_year numeric(8,3),

  -- --- cure rate -----------------------------------------------------------
  -- cure_rate_n is the denominator: violations whose correction deadline has
  -- passed and whose outcome is therefore determinable. It is NOT decoration.
  -- "This landlord cures 33% of violations" off a sample of 3 is defamatory
  -- noise. The UI suppresses or caveats cure_rate below CURE_RATE_MIN_N.
  cure_rate            numeric(4,3) CHECK (cure_rate BETWEEN 0 AND 1),
  cure_rate_n          integer     NOT NULL DEFAULT 0,

  -- --- complaints ----------------------------------------------------------
  -- Populated in P1. hpd_complaints (13M rows) is not loaded in P0 and no P0
  -- consumer reads this. Empty object here + no 'hpd_complaints' key in
  -- source_versions => UI renders "not loaded", never "no complaints".
  complaints_by_category_3yr jsonb NOT NULL DEFAULT '{}'::jsonb,

  -- --- HPD registration ----------------------------------------------------
  -- Admin Code sec. 27-2098 requires a real human Head Officer, which is what
  -- de-anonymizes LLC ownership. Report the name as the record states it.
  registration_id      integer,
  registration_expiry  date,
  head_officer_name    text,
  managing_agent_name  text
);

CREATE INDEX IF NOT EXISTS building_metrics_nta_idx  ON aptscore.building_metrics (nta);
CREATE INDEX IF NOT EXISTS building_metrics_bin_idx  ON aptscore.building_metrics (bin);
