#!/usr/bin/env bash
# Download one NYC Open Data CSV export, robustly.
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

NAME="${1:?usage: download.sh <name> <socrata-id> <expected-header-substring>}"
ID="${2:?}"
EXPECT="${3:-}"
DATA_DIR="${DATA_DIR:-./data}"
MAX_ATTEMPTS="${MAX_ATTEMPTS:-8}"
URL="https://data.cityofnewyork.us/api/views/${ID}/rows.csv?accessType=DOWNLOAD"

mkdir -p "$DATA_DIR"
OUT="$DATA_DIR/${NAME}.csv"
PART="$OUT.part"

if [ -s "$OUT" ]; then
  echo "[$(date +%H:%M:%S)] $NAME: already present ($(du -h "$OUT" | cut -f1)), skipping"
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
    mv "$PART" "$OUT"
    echo "[$(date +%H:%M:%S)] $NAME: done, $(du -h "$OUT" | cut -f1), $(wc -l < "$OUT") lines"
    exit 0
  fi
  echo "[$(date +%H:%M:%S)] $NAME: stalled or failed, backing off" >&2
  sleep $((attempt * 10))
done

echo "[$(date +%H:%M:%S)] $NAME: FAILED after $MAX_ATTEMPTS attempts" >&2
exit 1
