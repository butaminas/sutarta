#!/bin/sh
# Runs one hook event in Node, for a pi that comes as a program without it (extension.js): `sh run.sh <EventName>`, with
# the event's JSON on stdin. It fails when there is no Node 22 or newer, and the extension says so.
root=$(CDPATH= cd -- "$(dirname -- "$0")/../.." && pwd)
data=
input=$(cat)
. "$root/scripts/find-node.sh"
list=$(candidates)
while IFS= read -r c; do
  [ -n "$c" ] && [ -x "$c" ] || continue
  printf '%s' "$input" | "$c" "$root/core/entry.cjs" hook pi "$1" && exit 0
done <<EOF_LIST
$list
EOF_LIST
echo 'no Node.js 22 or newer was found; install it, or set SUTARTA_NODE to its path' >&2
exit 1
