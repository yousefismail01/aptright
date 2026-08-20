#!/usr/bin/env bash
# Cold start: download everything, then load everything.
set -euo pipefail
cd "$(dirname "$0")"

# FORCE is set by `make etl-update`; a bare bootstrap keeps existing files so
# an interrupted cold start can resume without re-fetching 5.3GB.
FORCE="${FORCE:-}"
for d in pluto_latest hpd_registrations hpd_contacts hpd_violations; do
  ./download.sh "$d" $FORCE &
done
wait

[ "${1:-}" = "download-only" ] && { echo "downloads complete"; exit 0; }

./load_pluto.sh
./load.sh hpd_registrations
./load.sh hpd_violations
echo "bootstrap complete -- now run: make etl-refresh"
