#!/usr/bin/env bash
# Cold start: download everything, then load everything.
set -euo pipefail
cd "$(dirname "$0")"

./download.sh pluto_latest      64uk-42ks unitsres       & \
./download.sh hpd_registrations tesw-yqqr registrationid & \
./download.sh hpd_contacts      feu5-w2e2 registrationid & \
./download.sh hpd_violations    wvxf-dwi5 violationid    & \
wait

./load_pluto.sh
./load.sh hpd_registrations
./load.sh hpd_violations
echo "bootstrap complete -- now run: make etl-refresh"
