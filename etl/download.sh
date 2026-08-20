#!/usr/bin/env bash
# Download one NYC Open Data CSV export, robustly.
#
# Usage: download.sh <dataset-name> [--force]
#   --force  re-download even if the file is already present. THIS IS WHAT AN
#            UPDATE NEEDS. Without it an existing file is kept, which is right
#            for resuming an interrupted cold start and wrong for refreshing
#            data -- see the note below.
#
# WHY NOT `nycdb --download`: Socrata generates these exports on the fly. They
# arrive with no Content-Length, they do not honour Range requests (a byte-range
# request returns 200 with the whole file, not 206), and they stall dead for
# minutes at a time. nycdb's downloader has no stall detection, so a stalled
# transfer hangs the whole ETL indefinitely -- observed at 135MB into PLUTO.
#
# So: abort when throughput drops below 20KB/s for 45s, then retry the file.
# Resume is impossible, so each retry restarts -- which is why callers run these
# in parallel rather than in sequence.
set -euo pipefail
cd "$(dirname "$0")"
. ./manifest.sh

NAME="${1:?usage: download.sh <dataset-name> [--force]}"
FORCE=0
[ "${2:-}" = "--force" ] && FORCE=1

ID="$(manifest_field "$NAME" 2)"     || { echo "unknown dataset: $NAME" >&2; exit 1; }
EXPECT="$(manifest_field "$NAME" 4)"

DATA_DIR="${DATA_DIR:-./data}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-8}"
URL="https://data.cityofnewyork.us/api/views/${ID}/rows.csv?accessType=DOWNLOAD"

mkdir -p "$DATA_DIR"
OUT="$DATA_DIR/${NAME}.csv"
PART="$OUT.part"

# Keeping an existing file is only ever correct for resuming a cold start. If
# you are refreshing, the whole point is to fetch data you do not have yet, so
# `make etl-update` passes --force. Silently reusing a months-old CSV and then
# stamping the report with today's date is the worst failure this ETL can have:
# it looks exactly like a successful update.
if [ -s "$OUT" ] && [ "$FORCE" -eq 0 ]; then
  echo "[$(date +%H:%M:%S)] $NAME: already present ($(du -h "$OUT" | cut -f1)), skipping"
  echo "                    (pass --force, or run 'make etl-update', to re-download)"
  exit 0
fi

for attempt in $(seq 1 "$MAX_ATTEMPTS"); do
  echo "[$(date +%H:%M:%S)] $NAME: attempt $attempt/$MAX_ATTEMPTS"
  rm -f "$PART"
  if curl -sS --fail --location \
          --speed-limit 20480 --speed-time 45 \
          --connect-timeout 30 \
          -o "$PART" "$URL"; then
    # A truncated stream can still exit 0, so validate the header.
    if [ -n "$EXPECT" ] && ! head -1 "$PART" | grep -qi -- "$EXPECT"; then
      echo "[$(date +%H:%M:%S)] $NAME: header missing '$EXPECT', retrying" >&2
      continue
    fi
    # Replace the old file only once the new one is known good, so a failed
    # --force leaves the previous data intact rather than nothing at all.
    mv "$PART" "$OUT"
    echo "[$(date +%H:%M:%S)] $NAME: done, $(du -h "$OUT" | cut -f1), $(wc -l < "$OUT") lines"
    exit 0
  fi
  echo "[$(date +%H:%M:%S)] $NAME: stalled or failed, backing off" >&2
  sleep $((attempt * 10))
done

echo "[$(date +%H:%M:%S)] $NAME: FAILED after $MAX_ATTEMPTS attempts" >&2
exit 1
