#!/usr/bin/env bash
# Load an already-downloaded dataset into Postgres. Downloading is handled by
# download.sh (see its header for why nycdb's own downloader is not used).
set -euo pipefail
cd "$(dirname "$0")"
[ -f ./nycdb.env ] || { echo "etl/nycdb.env missing -- cp etl/nycdb.env.example etl/nycdb.env" >&2; exit 1; }
set -a; . ./nycdb.env; set +a
. ./manifest.sh

DATASET="${1:?usage: load.sh <dataset>}"
DATA_DIR="${DATA_DIR:-./data}"
ARGS=(--root-dir "$DATA_DIR" -D "$NYCDB_DB" -U "$NYCDB_USER" -H "$NYCDB_HOST" --port "$NYCDB_PORT")
[ -n "${NYCDB_PASSWORD:-}" ] && ARGS+=(-P "$NYCDB_PASSWORD")

# nycdb --load does NOT drop and recreate: it fails with DuplicateTable if the
# table already exists, which makes a plain re-load impossible. Every refresh
# must therefore drop first. Failure here is tolerated because the tables
# legitimately do not exist on a cold start.
echo "[$(date +%H:%M:%S)] dropping existing $DATASET tables"
./.venv/bin/nycdb --drop "$DATASET" "${ARGS[@]}" 2>/dev/null || true

echo "[$(date +%H:%M:%S)] loading $DATASET"
./.venv/bin/nycdb --load "$DATASET" --hide-progress "${ARGS[@]}"

# Record every table this load produced. hpd_registrations produces two
# (registrations and contacts), which is why this iterates the manifest rather
# than assuming one table per dataset.
#
# This must live here, not in the caller: a load that does not record itself
# leaves the report's sources footer silently omitting the data it is built on.
for name in $(manifest_names_for_nycdb "$DATASET"); do
  ./record_version.sh "$name"
done

echo "[$(date +%H:%M:%S)] loaded $DATASET"
