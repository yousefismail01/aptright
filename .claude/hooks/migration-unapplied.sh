#!/usr/bin/env bash
# A new migration file exists. It is not applied anywhere until somebody says so.
#
# There is no migrations table in this project -- nothing records which
# migration has reached which database, and there are two: local Postgres and
# production Neon. Writing the file feels like doing the work, and the schema
# change has not happened yet on either one.
#
# Migration 025 sat applied to local only while the session reported the bug it
# fixed as shipped. This is the reminder that would have caught it.
set -uo pipefail

path=$(jq -r '.tool_response.filePath // .tool_input.file_path // ""' 2>/dev/null) || exit 0
case "$path" in
  *db/migrations/*.sql) ;;
  *) exit 0 ;;
esac

name=$(basename "$path")

# Guarded the way every other migration here is? The whole design depends on
# re-running the full set being safe -- there is no record of what was applied.
guard_note=""
if [ -f "$path" ] && ! grep -qiE 'IF NOT EXISTS|IF EXISTS|CREATE OR REPLACE|ON CONFLICT' "$path"; then
  guard_note=" It also has no IF NOT EXISTS / IF EXISTS / CREATE OR REPLACE guard, and every other migration here has one -- \`make db-migrate\` reapplies all of them, so one that cannot be re-run breaks a cold start."
fi

jq -nc --arg n "$name" --arg g "$guard_note" '{
  systemMessage: ($n + " written — not yet applied to either database"),
  hookSpecificOutput: {
    hookEventName: "PostToolUse",
    additionalContext: ($n + " has been written but not applied. Nothing in this repo records which migrations have reached which database, and there are two — local Postgres and production Neon. Run /migrate, or apply it explicitly to both and verify the change landed." + $g)
  }
}'
exit 0
