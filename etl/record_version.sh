#!/usr/bin/env bash
# Record what is loaded, and how old the city says it is.
#
# data_as_of comes from Socrata's rowsUpdatedAt -- the date the city last
# published the data, which is the number a renter actually cares about.
# It is distinct from loaded_at: we may pull on Monday a file cut on Friday.
# Without this the report's staleness warning cannot fire at all.
set -euo pipefail
cd "$(dirname "$0")"
[ -f ./nycdb.env ] || { echo "etl/nycdb.env missing -- cp etl/nycdb.env.example etl/nycdb.env" >&2; exit 1; }
set -a; . ./nycdb.env; set +a
. ./manifest.sh

NAME="${1:?usage: record_version.sh <dataset-name>}"
ID="$(manifest_field "$NAME" 2)"   || { echo "unknown dataset: $NAME" >&2; exit 1; }
TABLE="$(manifest_field "$NAME" 3)"
URL="https://data.cityofnewyork.us/api/views/${ID}/rows.csv?accessType=DOWNLOAD"

PSQL=(psql -v ON_ERROR_STOP=1 -tAq -d "$NYCDB_DB" -h "$NYCDB_HOST" -p "$NYCDB_PORT" -U "$NYCDB_USER")

ROWS="$("${PSQL[@]}" -c "SELECT count(*) FROM ${TABLE};")"

# Best-effort: a metadata outage must not fail a good load. NULL data_as_of
# renders as "publication date unknown", never as fresh.
AS_OF="$(curl -s --max-time 20 "https://data.cityofnewyork.us/api/views/${ID}.json" 2>/dev/null \
  | python3 -c 'import sys,json,datetime
try:
    v = json.load(sys.stdin).get("rowsUpdatedAt")
    print(datetime.datetime.fromtimestamp(v, datetime.timezone.utc).date().isoformat() if v else "")
except Exception:
    print("")' 2>/dev/null || echo "")"

"${PSQL[@]}" -c "
  INSERT INTO aptscore.dataset_versions (dataset, source_url, row_count, loaded_at, data_as_of)
  VALUES ('${NAME}', '${URL}', ${ROWS}, now(), $( [ -n "$AS_OF" ] && echo "'${AS_OF}'" || echo NULL ))
  ON CONFLICT (dataset) DO UPDATE
    SET source_url = EXCLUDED.source_url,
        row_count  = EXCLUDED.row_count,
        loaded_at  = EXCLUDED.loaded_at,
        data_as_of = EXCLUDED.data_as_of;" >/dev/null

echo "[$(date +%H:%M:%S)] recorded $NAME: ${ROWS} rows, city published ${AS_OF:-unknown}"
