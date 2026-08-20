#!/usr/bin/env bash
# Load PLUTO into aptscore.pluto WITHOUT nycdb.
#
# WHY NOT nycdb: PLUTO's column set changes with almost every release, and
# nycdb 0.4.1 (current on PyPI) predates the release the city now serves --
# `block` became `tax block`, `communityboard` became `community board`, and
# affresfar/mnffar/mihopt1-4/transitzone are new. nycdb aborts the whole load on
# an unknown column, which makes our ETL break every time DCP ships PLUTO.
#
# We use six of PLUTO's 108 columns. Staging every column as text and selecting
# the ones we need makes new or renamed columns a non-event.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./nycdb.env; set +a

CSV="$(pwd)/${DATA_DIR:-./data}/pluto_latest.csv"
CSV="${CSV/.\//}"
PSQL=(psql -v ON_ERROR_STOP=1 -q -d "$NYCDB_DB" -h "$NYCDB_HOST" -p "$NYCDB_PORT" -U "$NYCDB_USER")

[ -s "$CSV" ] || { echo "missing $CSV -- run download.sh pluto_latest 64uk-42ks unitsres" >&2; exit 1; }

echo "[$(date +%H:%M:%S)] staging PLUTO from $CSV"

# Build a staging DDL whose column list is whatever this release happens to have.
DDL=$(head -1 "$CSV" | ./.venv/bin/python -c '
import sys, csv
cols = next(csv.reader(sys.stdin))
defs = ",\n  ".join(f"\"{c.strip().lower()}\" text" for c in cols)
print(f"DROP TABLE IF EXISTS aptscore.pluto_raw;\nCREATE TABLE aptscore.pluto_raw (\n  {defs}\n);")
')

"${PSQL[@]}" -c "$DDL"
"${PSQL[@]}" -c "\\copy aptscore.pluto_raw FROM '$CSV' WITH (FORMAT csv, HEADER true)"

echo "[$(date +%H:%M:%S)] projecting typed columns"
"${PSQL[@]}" <<'SQL'
DROP TABLE IF EXISTS aptscore.pluto;
CREATE TABLE aptscore.pluto AS
SELECT
  lpad(regexp_replace(bbl, '\..*$', ''), 10, '0')::char(10) AS bbl,
  NULLIF(unitsres,  '')::numeric::integer   AS unitsres,
  NULLIF(unitstotal,'')::numeric::integer   AS unitstotal,
  NULLIF(yearbuilt, '')::numeric::smallint  AS yearbuilt,
  NULLIF(bldgclass, '')                     AS bldgclass,
  NULLIF(numfloors, '')::numeric            AS numfloors
FROM aptscore.pluto_raw
WHERE bbl IS NOT NULL AND bbl <> '';

ALTER TABLE aptscore.pluto ADD PRIMARY KEY (bbl);
DROP TABLE aptscore.pluto_raw;
ANALYZE aptscore.pluto;
SQL

"${PSQL[@]}" -c "INSERT INTO aptscore.dataset_versions (dataset, source_url, row_count, loaded_at)
  SELECT 'pluto_latest',
         'https://data.cityofnewyork.us/api/views/64uk-42ks/rows.csv?accessType=DOWNLOAD',
         count(*), now()
  FROM aptscore.pluto
  ON CONFLICT (dataset) DO UPDATE
    SET row_count = EXCLUDED.row_count, loaded_at = EXCLUDED.loaded_at;"

echo "[$(date +%H:%M:%S)] PLUTO loaded: $("${PSQL[@]}" -tAc 'SELECT count(*) FROM aptscore.pluto') rows"
