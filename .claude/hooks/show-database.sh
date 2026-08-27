#!/usr/bin/env bash
# Say which database a command is about to touch, before it touches it.
#
# apps/web/.env.local points at local Postgres. Production is Neon. Both hold
# the whole city, the connection strings look alike, and sixteen files read
# DATABASE_URL. A migration and an 858,134 row load once went to local in the
# belief they were production: the bug being fixed stayed live, the fix was
# reported as shipped, and nothing looked wrong from inside the session.
#
# This does not block anything. It states the hostname, which is the one fact
# that would have caught it.
set -uo pipefail

cmd=$(jq -r '.tool_input.command // ""' 2>/dev/null) || exit 0
case "$cmd" in
  *psql*|*DATABASE_URL*|*SOURCE_URL*) ;;
  *) exit 0 ;;
esac

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)

host_of() {  # print the hostname of a postgres URL, or nothing
  printf '%s' "$1" | sed -n 's|^[a-z+]*://[^@]*@\([^/:?]*\).*|\1|p'
}
label_for() {
  case "$1" in
    ""|localhost|127.0.0.1|::1) printf 'LOCAL' ;;
    *neon.tech)                 printf 'PRODUCTION (Neon)' ;;
    *)                          printf 'unrecognised' ;;
  esac
}

# A URL written into the command itself wins: that is what will actually be used.
inline=$(printf '%s' "$cmd" | grep -oE '(postgres|postgresql)://[^ "'"'"']+' | head -1)
if [ -n "$inline" ]; then
  h=$(host_of "$inline")
  note="from the command itself"
elif [ -n "${DATABASE_URL:-}" ]; then
  h=$(host_of "$DATABASE_URL")
  note="from the inherited DATABASE_URL"
elif [ -f "$repo/apps/web/.env.local" ]; then
  h=$(host_of "$(sed -n 's/^DATABASE_URL=["'"'"']\{0,1\}\([^"'"'"']*\).*/\1/p' "$repo/apps/web/.env.local" | head -1)")
  note="from apps/web/.env.local, which is what an unset DATABASE_URL falls back to"
else
  exit 0
fi

[ -n "$h" ] || exit 0
label=$(label_for "$h")

jq -nc --arg h "$h" --arg label "$label" --arg note "$note" '{
  systemMessage: ("database: " + $label + "  (" + $h + ")"),
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    additionalContext: ("This command targets " + $label + " at " + $h + " — " + $note
      + ". Local Postgres and production Neon are easily confused in this repo; "
      + "confirm this is the intended target before any write.")
  }
}'
exit 0
