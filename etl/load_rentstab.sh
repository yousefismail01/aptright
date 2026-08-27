#!/usr/bin/env bash
# Load rent-stabilized unit counts from DOF tax bills.
#
# Two sources, both small and both static enough to reload by hand:
#   rentstab_v2      per-BBL counts 2018-2024, extracted from Statements of
#                    Account by JustFix's doffer, with a source PDF per figure
#   changes-summary  2007 and 2017 counts plus J-51 / 421-a flags
#
# Usage: DATABASE_URL=postgres://... ./etl/load_rentstab.sh
set -euo pipefail
cd "$(dirname "$0")"
DATA_DIR="${DATA_DIR:-./data}"
mkdir -p "$DATA_DIR"

: "${DATABASE_URL:?set DATABASE_URL}"
PSQL=(psql -v ON_ERROR_STOP=1 -q "$DATABASE_URL")

V2="$DATA_DIR/rentstab_v2.csv"
SUMMARY="$DATA_DIR/rentstab_summary.csv"
[ -s "$V2" ]      || curl -sS --fail --max-time 300 -o "$V2" \
  "https://s3.amazonaws.com/justfix-data/rentstab_counts_from_doffer_2024.csv"
[ -s "$SUMMARY" ] || curl -sS --fail --max-time 300 -o "$SUMMARY" \
  "https://taxbillsnyc.s3.amazonaws.com/changes-summary.csv"

echo "[$(date +%H:%M:%S)] normalising"
python3 - "$V2" "$SUMMARY" "$DATA_DIR/rentstab_load.csv" <<'PY'
import csv, json, sys

v2_path, sum_path, out_path = sys.argv[1:4]
rows = {}

with open(v2_path, newline='', encoding='utf-8', errors='replace') as f:
    for r in csv.DictReader(f):
        bbl = (r.get('ucbbl') or '').strip()
        if len(bbl) != 10:
            continue
        counts, src = {}, None
        for year in range(2018, 2031):
            raw = (r.get(f'uc{year}') or '').strip()
            if raw.isdigit():
                counts[str(year)] = int(raw)
                # Keep the newest year's source document, not the first.
                src = (r.get(f'pdfsoa{year}') or '').strip() or src
        if not counts:
            continue
        years = sorted(int(y) for y in counts)
        rows[bbl] = {
            'counts': counts,
            'latest_year': years[-1], 'latest_units': counts[str(years[-1])],
            'earliest_year': years[0], 'earliest_units': counts[str(years[0])],
            'peak_units': max(counts.values()),
            'src': src, 'j51': False, 'a421': False, 'u2007': None, 'u2017': None,
        }

def as_int(v):
    v = (v or '').strip()
    return int(v) if v.lstrip('-').isdigit() else None

with open(sum_path, newline='', encoding='utf-8', errors='replace') as f:
    for r in csv.DictReader(f):
        bbl = (r.get('ucbbl') or '').strip()
        if len(bbl) != 10:
            continue
        row = rows.setdefault(bbl, {
            'counts': {}, 'latest_year': None, 'latest_units': None,
            'earliest_year': None, 'earliest_units': None, 'peak_units': None,
            'src': None, 'j51': False, 'a421': False, 'u2007': None, 'u2017': None,
        })
        row['j51'] = bool((r.get('j51') or '').strip())
        row['a421'] = bool((r.get('a421') or '').strip())
        row['u2007'] = as_int(r.get('unitsstab2007'))
        row['u2017'] = as_int(r.get('unitsstab2017'))

with open(out_path, 'w', newline='', encoding='utf-8') as f:
    w = csv.writer(f)
    for bbl, d in rows.items():
        w.writerow([
            bbl, json.dumps(d['counts']), d['latest_year'], d['latest_units'],
            d['earliest_year'], d['earliest_units'], d['peak_units'],
            d['src'], d['j51'], d['a421'], d['u2007'], d['u2017'],
        ])
print(f'  {len(rows)} buildings')
PY

echo "[$(date +%H:%M:%S)] loading"
"${PSQL[@]}" -c "TRUNCATE aptright.rent_stabilization;"
"${PSQL[@]}" -c "\copy aptright.rent_stabilization (bbl, counts, latest_year, latest_units, earliest_year, earliest_units, peak_units, latest_source_url, j51, a421, units_2007, units_2017) FROM '$DATA_DIR/rentstab_load.csv' WITH (FORMAT csv, NULL '')"
"${PSQL[@]}" -c "ANALYZE aptright.rent_stabilization;"
echo "[$(date +%H:%M:%S)] loaded $("${PSQL[@]}" -tAc 'SELECT count(*) FROM aptright.rent_stabilization') buildings"
