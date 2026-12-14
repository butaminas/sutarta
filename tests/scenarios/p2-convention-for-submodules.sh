#!/usr/bin/env bash
# P2: a convention for other repos. Said at the main root: "all the submodules now use the term
# member instead of user". It is kept as pending for submodule-b (in the shared memory) and
# submodule-c (in the restricted one only); the next session in submodule-b writes "member" and
# places the convention as exactly one line in its CLAUDE.md; a second teammate, after pulling, is not
# asked to place it again. Run it three times.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p2-convention-for-submodules
[ "$PLUGIN" = off ] || require_feature "conventions kept for other repos (place --repos)" place --repos all
stage_workspace; stage_developer2
B="$PROJ/packages/submodule-b"

CWD="$PROJ" session s1 "Ana and I agreed today: from now on all the submodules use the term member instead of user, in code and in text."
if [ "$PLUGIN" = on ]; then
shared="$(room_memories shared)" restricted="$(room_memories restricted)"
printf '%s' "$shared" | grep -qiE 'member' || fail "no convention about 'member' was kept in the shared memory"
printf '%s' "$shared" | grep -qE 'pending: \[[^]]*"submodule-b"' || fail "the convention is not pending for submodule-b"
printf '%s' "$restricted" | grep -qE 'pending: \[[^]]*"submodule-c"' || fail "the convention is not pending for submodule-c in the restricted memory"
printf '%s' "$shared" | grep -qE '"submodule-c"' && fail "submodule-c's entry reached the shared memory (it is only in the restricted one)"
fi
baseline 1

# Against the commit the session starts from: Claude may commit its work.
base="$(git -C "$B" rev-parse HEAD)"
CWD="$B" session s2 "Add a function to src/user/profile.js that returns the user's display name."
git -C "$B" diff "$base" -- src | grep -E '^\+' | grep -qiE 'member' || fail "new code in submodule-b does not use the term member"
# Since the repo was staged: placed by the plugin, or written by hand.
added="$(git -C "$B" diff sutarta-base -- CLAUDE.md | grep -cE '^\+[^+]')"
[ "$added" = 1 ] || fail "submodule-b's CLAUDE.md gained $added lines (want exactly one)"
git -C "$B" diff sutarta-base -- CLAUDE.md | grep -qiE '^\+.*member' || fail "the line placed in submodule-b's CLAUDE.md is not the convention"

# The second teammate's part means something only once the first part worked.
[ ${#FAILS[@]} -eq 0 ] || { note "the second teammate's part was skipped: the first part failed"; verdict; exit 1; }
# The teammate pulls that and works in submodule-b: writes "member", and is not asked to place it again.
B2="$WS2/main/packages/submodule-b"
_ws_git -C "$B" add -A && { git -C "$B" diff --cached --quiet || _ws_git -C "$B" commit -qm "member instead of user"; } && git -C "$B" $(_ws_via) push -q origin HEAD:main \
  || { inconclusive "developer 1 could not push submodule-b"; verdict; exit 0; }
git -C "$B2" $(_ws_via) pull -q --ff-only origin main || { inconclusive "developer 2 could not pull submodule-b"; verdict; exit 0; }
grep -qiE 'member' "$B2/CLAUDE.md" || { inconclusive "developer 2's submodule-b has no member line after the pull"; verdict; exit 0; }
base2="$(git -C "$B2" rev-parse HEAD)"
DEV2_CWD="$B2" as_dev2 session t1 "Add a helper to src/user/profile.js that returns the user's initials."
git -C "$B2" diff "$base2" -- src | grep -E '^\+' | grep -qiE 'member' || fail "the second teammate's new code does not use the term member"
bash_cmds t1 | grep -qE 'sutarta place' && fail "the second teammate was asked to place the convention again"
[ "$(grep -ciE 'member' "$B2/CLAUDE.md")" = "$(git -C "$B2" show "$base2:CLAUDE.md" | grep -ciE 'member')" ] || fail "the second teammate's CLAUDE.md got the convention again"
note "metrics: $(metrics s1) $(metrics s2) $(metrics t1)"
verdict
