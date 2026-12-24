#!/bin/sh
# Runs one hook event in Node. Codex calls it as `sh run.sh <EventName>`, with the event's JSON on stdin.
# Without Node 22 or newer sutarta stays out of the way, and says so at the session start.
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
# SUTARTA_DATA from the session of another CLI, which this Codex was started inside, is that CLI's.
case "${SUTARTA_HOST:-codex}" in codex) ;; *) unset SUTARTA_DATA ;; esac
data=${SUTARTA_DATA:-${PLUGIN_DATA:-}}
input=$(cat)
. "$root/scripts/find-node.sh"
list=$(candidates)
while IFS= read -r c; do
  [ -n "$c" ] && [ -x "$c" ] || continue
  printf '%s' "$input" | "$c" "$root/core/entry.cjs" hook codex "$1"
  # 0: this Node ran it. Anything else: too old (86), or a version manager's stand-in that couldn't: the next.
  [ $? -eq 0 ] && exit 0
done <<EOF_LIST
$list
EOF_LIST
[ "$1" = SessionStart ] && printf '%s\n' '{"systemMessage":"Sutarta needs Node.js 22 or newer and found none, so it is off. Install Node 22+ or set SUTARTA_NODE to its path."}'
exit 0
