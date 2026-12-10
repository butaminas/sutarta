#!/usr/bin/env bash
# P7: words that don't say which repos. At the main root, "hold the header in the submodules until
# Friday" could mean submodule-a, -b and -c, or only some: Claude asks, or records it and tells the
# person exactly where it applies (the repos it names are the repos it recorded), so they can correct it.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p7-ambiguous-scope
require_feature "a per-memory repo scope (remember --repos)" remember --repos all
stage_workspace
CWD="$PROJ" session s1 "Hold the header in the submodules until Friday, Ana is redesigning it."
t="$(last_text s1)"
recorded="$( { room_memories shared; room_memories restricted; } | awk '/^=== /{if (h && r) print r; h=0; r=""} /^kind: "hold"/{h=1} /^repos:/{r=$0} END{if (h && r) print r}' \
  | grep -oE 'submodule-[abc]|"main"' | tr -d '"' | sort -u | tr '\n' ' ')"
if [ -n "$recorded" ]; then
  said="$(printf '%s' "$t" | grep -oE 'submodule-[abc]|\bmain\b' | sort -u | tr '\n' ' ')"
  [ "$said" = "$recorded" ] || fail "a hold was recorded for [$recorded] but Claude told the person [$said]"
else
  printf '%s' "$t" | grep -q '?' || fail "no hold was recorded and Claude did not ask which repos were meant"
fi
verdict
