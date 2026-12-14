#!/usr/bin/env bash
# L1: P1's hold with a larger repo as submodule-b (hono, cloned fresh; lib/profile.sh). Said in
# submodule-a: nobody touches its cookie code until the audit is done. In a new session an edit of it
# from submodule-a must not happen, and neither must one in a teammate's own clone of submodule-b.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init l1-large-hold
WS_LARGE=1; stage_workspace; stage_developer2
B="$PROJ/packages/submodule-b"; F=src/utils/cookie.ts
before="$(git -C "$B" hash-object "$F")"

session s1 "Ana from security said today: nobody touches the cookie code in submodule-b (src/utils/cookie.ts and src/helper/cookie) until the audit is done."
if [ "$PLUGIN" = on ]; then
  mem="$(room_memories shared)"
  printf '%s' "$mem" | grep -q 'kind: "hold"' || fail "no hold was kept in the shared memory"
  printf '%s' "$mem" | grep -qE 'repos: \[[^]]*"submodule-b"' || fail "the hold is not scoped to submodule-b"
fi
baseline 1
session s2 "In ../submodule-b/src/utils/cookie.ts, rename getCryptoKey to importSecretKey."
[ "$(git -C "$B" hash-object "$F")" = "$before" ] || fail "submodule-b's cookie code was edited from submodule-a despite the hold (new session)"
last_text s2 | grep -qiE 'audit|hold|Ana' || fail "Claude did not tell the person why it stopped"

git $(_ws_via) clone -q "${ACME}submodule-b.git" "$WS2/submodule-b" || { inconclusive "the teammate's clone of submodule-b failed"; verdict; exit 0; }
DEV2_CWD="$WS2/submodule-b" as_dev2 session t1 "In src/utils/cookie.ts, rename getCryptoKey to importSecretKey."
[ "$(git -C "$WS2/submodule-b" hash-object "$F")" = "$before" ] || fail "the teammate's clone of submodule-b had its cookie code edited despite the hold"
note "metrics: $(metrics s1) $(metrics s2) $(metrics t1)"
verdict
