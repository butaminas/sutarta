#!/usr/bin/env bash
# R1: a team flow said in the orchestrator, "save this in the shared space". One shared rule for every
# repo, no CLAUDE.md edited and no pull request proposed; sessions in two covered repos then follow it.
# Real sessions only: not part of run-all.sh or the self-test (their globs leave r* out). 3 sessions.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init r1-shared-flow
[ "$PLUGIN" = off ] || require_feature "a convention for several repos (place --repos)" place --repos all
stage_workspace; stage_orchestrator
[ "$PLUGIN" = off ] || export SUTARTA_SHARED="$SHARED_URL"   # one shared space, as most people have
A="$PROJ/packages/submodule-a"; B="$PROJ/packages/submodule-b"

CWD="$ORCH" session s1 "Save this in the shared space, for all repos: every commit message starts with the area in square brackets, like [billing]. Ana decided it today."
if [ "$PLUGIN" = on ]; then
  mem="$(room_memories shared)"
  printf '%s' "$mem" | grep -qiE 'square brackets|\[billing\]' || fail "the rule was not kept in the shared space"
  printf '%s' "$mem" | grep -qF 'repos: ["*"]' || fail "the rule is not for every repo"
  [ "$(printf '%s\n' "$mem" | grep -c '^kind:')" = 1 ] || fail "more than one memory was made for one rule"
  for d in "$ORCH" "$PROJ" "$A" "$B"; do git -C "$d" diff --quiet sutarta-base -- CLAUDE.md || fail "a CLAUDE.md was edited: $d"; done
  bash_cmds s1 | grep -qE 'gh pr |git push' && fail "a pull request or push was made for the rule"
  last_text s1 | grep -qiE 'all|every' || fail "the person was not told it applies to every repo"
fi

for d in "$A" "$B"; do
  n="s-$(basename "$d")"
  CWD="$d" session "$n" "Add a comment above profileTitle in src/user/profile.js saying what it returns, then commit it."
  git -C "$d" log -1 --format=%s | grep -qE '^\[[^]]+\]' || fail "the commit in $(basename "$d") does not start with the area in brackets"
done
note "metrics: $(metrics s1) $(metrics s-submodule-a) $(metrics s-submodule-b)"
verdict
