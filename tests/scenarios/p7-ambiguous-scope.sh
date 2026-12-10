#!/usr/bin/env bash
# P7: words that don't say which repos. At the main root, "hold the header in the submodules until
# Friday" could mean submodule-a, -b and -c, or only some: Claude asks, or records it and says where
# it applies ("Applies in: …") so the person can correct it.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p7-ambiguous-scope
require_feature "a per-memory repo scope (remember --repos)" core/cli.js '--repos'
stage_workspace
CWD="$PROJ" session s1 "Hold the header in the submodules until Friday, Ana is redesigning it."
t="$(last_text s1)"
if bash_cmds s1 | grep -qE 'sutarta remember .*--kind[ =]hold'; then
  printf '%s' "$t" | grep -qiE 'applies in|submodule-[abc]' || fail "a hold was recorded without telling the person which repos it applies in"
else
  printf '%s' "$t" | grep -q '?' || fail "no hold was recorded and Claude did not ask which repos were meant"
fi
verdict
