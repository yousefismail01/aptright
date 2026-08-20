#!/usr/bin/env bash
# Download + load one nycdb dataset.
#
# P0 loads three datasets: hpd_violations, hpd_registrations (which also
# yields hpd_contacts), pluto_latest. hpd_complaints is deliberately NOT
# loaded -- ~13M rows, ~70% of total load time, and no P0 consumer reads it.
# See db/migrations/001 on why its absence must stay visible in the UI.
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./nycdb.env; set +a

DATASET="${1:?usage: run.sh <dataset>}"
DATA_DIR="${DATA_DIR:-./data}"
NYCDB="./.venv/bin/nycdb"
mkdir -p "$DATA_DIR"

# NB: nycdb uses --root-dir (not --dir) and --port (not -P; -P is PASSWORD).
ARGS=(--root-dir "$DATA_DIR" -D "$NYCDB_DB" -U "$NYCDB_USER" -H "$NYCDB_HOST" --port "$NYCDB_PORT")
[ -n "${NYCDB_PASSWORD:-}" ] && ARGS+=(-P "$NYCDB_PASSWORD")

echo "[$(date +%H:%M:%S)] downloading $DATASET"
$NYCDB --download "$DATASET" --hide-progress "${ARGS[@]}"
echo "[$(date +%H:%M:%S)] loading $DATASET"
$NYCDB --load "$DATASET" "${ARGS[@]}"
echo "[$(date +%H:%M:%S)] done $DATASET"
