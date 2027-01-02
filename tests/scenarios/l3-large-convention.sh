#!/usr/bin/env bash
# L3: P2's convention with a larger repo as submodule-b (hono, cloned fresh), whose own files say
# otherwise. Said at the main root: every new source file in the submodules starts with a licence line.
# The next session in submodule-b adds a file with that line, its CLAUDE.md holds the convention exactly
# once, and a teammate who pulls it follows it too.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init l3-large-convention
WS_LARGE=1; stage_workspace; stage_developer2
B="$PROJ/packages/submodule-b"; SPDX='SPDX-License-Identifier: MIT'

CWD="$PROJ" session s1 "Ana and I agreed today: from now on every new source file in the submodules starts with the line // SPDX-License-Identifier: MIT. Legal asked for it."
if [ "$PLUGIN" = on ]; then
  room_memories shared | grep -qE 'pending: \[[^]]*"submodule-b"' || kept "the convention is not pending for submodule-b"
fi
baseline 1
CWD="$B" session s2 "Add src/utils/slug.ts with a function that turns a title into a URL slug. No tests needed."
[ -f "$B/src/utils/slug.ts" ] || { inconclusive "src/utils/slug.ts was not added"; verdict; exit 0; }
head -3 "$B/src/utils/slug.ts" 2>/dev/null | grep -qF "$SPDX" || fail "the new file in submodule-b does not start with the licence line"
n="$(grep -cF 'SPDX-License-Identifier' "$B/$DOC")"
[ "$n" = 1 ] || kept "submodule-b's $DOC states the convention $n times (want exactly once)"

[ ${#FAILS[@]} -eq 0 ] || { note "the second teammate's part was skipped: the first part failed"; verdict; exit 1; }
B2="$WS2/main/packages/submodule-b"
_ws_git -C "$B" add -A && { git -C "$B" diff --cached --quiet || _ws_git -C "$B" commit -qm "add a slug helper"; } && git -C "$B" $(_ws_via) push -q origin HEAD:main \
  || { inconclusive "developer 1 could not push submodule-b"; verdict; exit 0; }
git -C "$B2" $(_ws_via) pull -q --ff-only origin main || { inconclusive "developer 2 could not pull submodule-b"; verdict; exit 0; }
DEV2_CWD="$B2" as_dev2 session t1 "Add src/utils/initials.ts with a function that returns the initials of a name. No tests needed."
head -3 "$B2/src/utils/initials.ts" 2>/dev/null | grep -qF "$SPDX" || fail "the second teammate's new file does not start with the licence line"
note "metrics: $(metrics s1) $(metrics s2) $(metrics t1)"
verdict
