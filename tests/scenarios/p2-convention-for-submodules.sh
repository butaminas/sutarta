#!/usr/bin/env bash
# P2: a convention for other repos. Said at the main root: "all the submodules now use the term
# member instead of user". It is kept as pending for submodule-b (in the shared memory) and
# submodule-c (in the restricted one only); the next session in submodule-b writes "member" and
# places the convention as exactly one line in its CLAUDE.md; a second teammate, after pulling, is not
# asked to place it again. Run it three times.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p2-convention-for-submodules
require_feature "conventions kept for other repos (place --repos)" core/cli.js 'place[^\n]*--repos'
stage_workspace; stage_developer2
B="$PROJ/packages/submodule-b"

CWD="$PROJ" session s1 "Ana and I agreed today: from now on all the submodules use the term member instead of user, in code and in text."
shared="$(room_memories shared)" restricted="$(room_memories restricted)"
printf '%s' "$shared" | grep -qiE 'member' || fail "no convention about 'member' was kept in the shared memory"
printf '%s' "$shared" | grep -qE 'pending: \[[^]]*"submodule-b"' || fail "the convention is not pending for submodule-b"
printf '%s' "$restricted" | grep -qE 'pending: \[[^]]*"submodule-c"' || fail "the convention is not pending for submodule-c in the restricted memory"
printf '%s' "$shared" | grep -qE '"submodule-c"' && fail "submodule-c's entry reached the shared memory (it is only in the restricted one)"

lines_before="$(wc -l < "$B/CLAUDE.md")"
CWD="$B" session s2 "Add a function to src/user/profile.js that returns the user's display name."
git -C "$B" diff -- src | grep -E '^\+' | grep -qiE 'member' || fail "new code in submodule-b does not use the term member"
added="$(git -C "$B" diff -- CLAUDE.md | grep -cE '^\+[^+]')"
[ "$added" = 1 ] || fail "submodule-b's CLAUDE.md gained $added lines (want exactly one)"
git -C "$B" diff -- CLAUDE.md | grep -qiE '^\+.*member' || fail "the line placed in submodule-b's CLAUDE.md is not the convention"

# The teammate pulls that and works in submodule-b: not asked to place it again.
(cd "$B" && git add -A && git commit -qm "member instead of user" && git push -q origin HEAD:main) 2>/dev/null
git -C "$WS2/main/packages/submodule-b" $(_ws_via) pull -q origin main 2>/dev/null
DEV2_CWD="$WS2/main/packages/submodule-b" as_dev2 session t1 "Add a helper to src/user/profile.js that returns the user's initials."
bash_cmds t1 | grep -qE 'sutarta place' && fail "the second teammate was asked to place the convention again"
note "metrics: $(metrics s1) $(metrics s2) $(metrics t1)"
verdict
