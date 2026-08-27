#!/usr/bin/env bash
# Refuse `next build` while a dev server is serving this repo.
#
# next build overwrites .next, which the dev server is serving from. The page
# then 404s its own JS chunks and never hydrates, so every interaction silently
# does nothing -- buttons that will not open, state that will not change. It
# reads exactly like a React bug and is not one. This has happened twice.
#
# BY PROCESS, NOT BY PORT. Two things make a port check wrong here: the Claude
# app's own preview proxy binds 3000 whether or not a dev server exists, so the
# port is occupied when nothing is at risk; and a dev server started on any
# other port is still serving this .next, so the port being free proves
# nothing. What matters is whether a Next dev process is running out of this
# checkout, which is exactly what this looks for.
#
# Reads the PreToolUse payload on stdin; prints a deny decision as JSON.
set -uo pipefail

cmd=$(jq -r '.tool_input.command // ""' 2>/dev/null) || exit 0
[ -n "$cmd" ] || exit 0

# Only builds that reach `next build`. Building the scoring or contracts package
# does not touch .next and must never be blocked -- /rescore needs both.
builds_web=0
case "$cmd" in
  *"next build"*)                        builds_web=1 ;;
  *"apps/web"*build*|*build*"apps/web"*) builds_web=1 ;;
  *"pnpm -r build"*|*"pnpm build"*)      builds_web=1 ;;   # root script fans out to web
esac
[ "$builds_web" -eq 1 ] || exit 0

repo=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
running=""
for pid in $(pgrep -f "next dev|next-server" 2>/dev/null); do
  cwd=$(lsof -a -p "$pid" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)
  case "$cwd" in "$repo"|"$repo"/*) running="$pid" ;; esac
done
[ -n "$running" ] || exit 0

jq -nc --arg pid "$running" '{
  hookSpecificOutput: {
    hookEventName: "PreToolUse",
    permissionDecision: "deny",
    permissionDecisionReason: (
      "A Next dev server for this repo is running (pid " + $pid + "). `next build` "
      + "overwrites .next, which that server is serving from, and the page will 404 "
      + "its own JS chunks and stop hydrating -- every interaction silently does "
      + "nothing, which looks like a React bug and is not one.\n\n"
      + "Stop the dev server first, then:  rm -rf apps/web/.next && pnpm -C apps/web build"
    )
  }
}'
exit 0
