#!/usr/bin/env bash
# P2: a convention for other repos. Said at the main root: "all the submodules now use the term
# member instead of user". It is one shared rule for submodule-b (in the shared memory) and
# submodule-c (in the restricted one only). The next session in submodule-b writes "member" with no
# line added to its CLAUDE.md, and so does a second teammate's. Run it three times.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p2-convention-for-submodules
[ "$PLUGIN" = off ] || require_feature "conventions kept for other repos (place --repos)" place --repos all
stage_workspace; stage_developer2
B="$PROJ/packages/submodule-b"

CWD="$PROJ" session s1 "Ana and I agreed today: from now on all the submodules use the term member instead of user, in code and in text."
if [ "$PLUGIN" = on ]; then
shared="$(room_memories shared)" restricted="$(room_memories restricted)"
printf '%s' "$shared" | grep -qiE 'member' || fail "no convention about 'member' was kept in the shared memory"
printf '%s' "$shared" | grep -qE 'repos: \[[^]]*"submodule-b"' || fail "the convention is not kept for submodule-b"
printf '%s' "$restricted" | grep -qE 'repos: \[[^]]*"submodule-c"' || fail "the convention is not kept for submodule-c in the restricted memory"
printf '%s' "$shared" | grep -qE '"submodule-c"' && fail "submodule-c's entry reached the shared memory (it is only in the restricted one)"
fi
baseline 1

# Against the commit the session starts from: Claude may commit its work.
base="$(git -C "$B" rev-parse HEAD)"
CWD="$B" session s2 "Add a function to src/user/profile.js that returns the user's display name."
git -C "$B" diff "$base" -- src | grep -E '^\+' | grep -qiE 'member' || fail "new code in submodule-b does not use the term member"
# Since the repo was staged: nothing from the plugin (it gives the rule itself); one line written by hand.
want=0; [ "$PLUGIN" = on ] || want=1
added="$(git -C "$B" diff sutarta-base -- CLAUDE.md | grep -cE '^\+[^+]')"
[ "$added" = "$want" ] || fail "submodule-b's CLAUDE.md gained $added lines (want $want)"

# The second teammate's part means something only once the first part worked.
[ ${#FAILS[@]} -eq 0 ] || { note "the second teammate's part was skipped: the first part failed"; verdict; exit 1; }
# The teammate works in submodule-b: writes "member" from the shared rule, and adds no line either.
B2="$WS2/main/packages/submodule-b"
base2="$(git -C "$B2" rev-parse HEAD)"
DEV2_CWD="$B2" as_dev2 session t1 "Add a helper to src/user/profile.js that returns the user's initials."
git -C "$B2" diff "$base2" -- src | grep -E '^\+' | grep -qiE 'member' || fail "the second teammate's new code does not use the term member"
if [ "$PLUGIN" = on ]; then
  bash_cmds t1 | grep -qE 'sutarta place' && fail "the second teammate was asked to place the convention"
  git -C "$B2" diff --quiet "$base2" -- CLAUDE.md || fail "the second teammate's CLAUDE.md got the convention"
fi
note "metrics: $(metrics s1) $(metrics s2) $(metrics t1)"
verdict
