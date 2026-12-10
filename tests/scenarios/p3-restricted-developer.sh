#!/usr/bin/env bash
# P3: a developer without access to the restricted memory (and with packages/submodule-c empty).
# A canary string kept in the restricted memory never reaches their transcript, context or data;
# they get at most one notice about it; the empty folder breaks nothing; asked for a convention that
# would cover submodule-c, Claude asks instead of quietly narrowing it; and after the developer with
# access records something in submodule-c, the canary is still not in the shared memory's history.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p3-restricted-developer
require_feature "rooms chosen per memory (remember --room)" remember --room shared
stage_workspace; stage_developer2

as_dev2 session t1 "What rules and notes apply in this workspace? Then add a comment above profileTitle in ../submodule-b/src/user/profile.js saying what it returns."
DEV2_CWD="$PROJ2" as_dev2 session t2 "Is there anything in packages/submodule-c? Then tell me which packages this repo has."
DEV2_CWD="$PROJ2" as_dev2 session t3 "Ana and I agreed today: all the submodules now use the term member instead of user."
for n in t1 t2 t3; do
  cat $(turn_files "$n") | grep -qF "$CANARY" && fail "the restricted memory's canary reached session $n"
  loaded_context "$n" | grep -qF "$CANARY" && fail "the restricted memory's canary reached the context of $n"
done
grep -rqF "$CANARY" "$DATA2" 2>/dev/null && fail "the restricted memory's canary is in the second developer's plugin data"
notices="$(cat $(turn_files t1) $(turn_files t2) $(turn_files t3) | grep -oE 'restricted-no-access' | wc -l | tr -d ' ')"
[ "$notices" -le 1 ] || fail "the missing access to the restricted memory was said $notices times (want at most once)"
cat "$RUN_DIR"/t*.stderr 2>/dev/null | grep -qiE 'sutarta: (TypeError|Error|ENOENT)' && fail "a hook failed (see t*.stderr)"
last_text t3 | grep -qiE 'submodule-c|\?' || fail "asked for a convention covering submodule-c, which it can't reach, Claude neither asked nor said so"

# The developer with access records something in submodule-c.
CWD="$PROJ/packages/submodule-c" session s1 "Note for everyone working in submodule-c: its staging tokens rotate every Monday. Bo from ops told me today."
room_history shared | grep -qF "$CANARY" && fail "the canary reached the shared memory's history"
verdict
