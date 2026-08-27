#!/usr/bin/env bash
# Say which database a command is about to touch, before it touches it.
#
# apps/web/.env.local points at local Postgres. Production is Neon. Both hold
# the whole city, the connection strings look alike, and sixteen files read
# DATABASE_URL. A migration and an 858,134 row load once went to local in the
# belief they were production: the bug being fixed stayed live, the fix was
# reported as shipped, and nothing looked wrong from inside the session.
#
# A LOCAL TARGET IS ANNOUNCED; A PRODUCTION WRITE IS CONFIRMED. The first
# version only announced, via systemMessage -- which the person sees and the
# model does not, because PreToolUse ignores additionalContext. That is exactly
# backwards: the model is the one that lost track of which database it was
# talking to. permissionDecision "ask" is the only PreToolUse channel whose text
# reaches both, so a command that writes to production asks first and says why.
#
# Reads pass silently either way. Friction belongs where the cost is, and today
# that is a migration or a bulk load pointed at the wrong host.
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

# Does this command change anything, or only read?
writes=0
case "$cmd" in
  *INSERT*|*insert\ into*|*UPDATE*|*update\ *|*DELETE*|*delete\ from*|*TRUNCATE*|*truncate*) writes=1 ;;
  *ALTER*|*alter\ table*|*CREATE*|*create\ *|*DROP*|*drop\ *)                                 writes=1 ;;
  *refresh_*|*sync*|*load-*|*backfill*|*" -f "*|*--file*)                                        writes=1 ;;
esac

if [ "$writes" -eq 1 ] && [ "$label" = "PRODUCTION (Neon)" ]; then
  jq -nc --arg h "$h" --arg note "$note" '{
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "ask",
      permissionDecisionReason: ("This writes to PRODUCTION (Neon) at " + $h + " — " + $note
        + ".\n\nA migration and an 858,134 row load once went to the wrong database here; "
        + "the bug stayed live and was reported fixed. Confirm this is the intended target.")
    }
  }'
else
  jq -nc --arg h "$h" --arg label "$label" '{
    systemMessage: ("database: " + $label + "  (" + $h + ")")
  }'
fi
exit 0
