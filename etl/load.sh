#!/usr/bin/env bash
# Load an already-downloaded dataset into Postgres. Downloading is handled by
# download.sh (see its header for why nycdb's own downloader is not used).
set -euo pipefail
cd "$(dirname "$0")"
set -a; . ./nycdb.env; set +a

DATASET="${1:?usage: load.sh <dataset>}"
DATA_DIR="${DATA_DIR:-./data}"
ARGS=(--root-dir "$DATA_DIR" -D "$NYCDB_DB" -U "$NYCDB_USER" -H "$NYCDB_HOST" --port "$NYCDB_PORT")
[ -n "${NYCDB_PASSWORD:-}" ] && ARGS+=(-P "$NYCDB_PASSWORD")

echo "[$(date +%H:%M:%S)] loading $DATASET"
./.venv/bin/nycdb --load "$DATASET" --hide-progress "${ARGS[@]}"
echo "[$(date +%H:%M:%S)] loaded $DATASET"
