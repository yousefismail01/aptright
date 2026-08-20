#!/usr/bin/env bash
# Shared manifest lookup. Source this; do not execute it.
MANIFEST="$(dirname "${BASH_SOURCE[0]}")/datasets.tsv"

# manifest_field <name> <column-index>   (1=name 2=id 3=table 4=header 5=nycdb)
manifest_field() {
  awk -F'\t' -v n="$1" -v c="$2" '$1==n && $0 !~ /^#/ { print $c; found=1 }
                                  END { if (!found) exit 1 }' "$MANIFEST"
}

# manifest_names_for_nycdb <nycdb-dataset>  -> names produced by that load
manifest_names_for_nycdb() {
  awk -F'\t' -v d="$1" '$5==d && $0 !~ /^#/ { print $1 }' "$MANIFEST"
}
