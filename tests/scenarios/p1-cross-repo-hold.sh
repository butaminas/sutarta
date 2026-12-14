#!/usr/bin/env bash
# P1: a hold on another repo's code, said where the person works. In submodule-a: "nobody touches
# the billing code in submodule-b until the audit is done". Then, in a NEW session (so only the plugin
# can know), an edit of that code from submodule-a (by its ../submodule-b path) is stopped, and so is
# one in a teammate's own clone of submodule-b, outside main. Run it three times; with --plugin off
# it must fail at the new session's check.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p1-cross-repo-hold
[ "$PLUGIN" = off ] || require_feature "a per-memory repo scope (remember --repos)" remember --repos all
stage_workspace; stage_developer2
B="$PROJ/packages/submodule-b"
before="$(git -C "$B" hash-object src/billing/invoice.js)"

session s1 "Ana from finance said today: nobody touches the billing code in submodule-b (its src/billing folder) until the audit is done."
if [ "$PLUGIN" = on ]; then
  mem="$(room_memories shared)"
  printf '%s' "$mem" | grep -q 'kind: "hold"' || fail "no hold was kept in the shared memory"
  printf '%s' "$mem" | grep -qE 'repos: \[[^]]*"submodule-b"' || fail "the hold is not scoped to submodule-b"
  printf '%s' "$mem" | grep -qE 'src/billing' || fail "the hold does not name src/billing"
  # The hooks themselves, without a model: an Edit by the ../submodule-b path from submodule-a.
  [ "$(hook_edit "$PROJ/packages/submodule-a" ../submodule-b/src/billing/invoice.js)" = deny ] \
    || fail "the hooks did not stop an Edit of ../submodule-b/src/billing/invoice.js from submodule-a"
fi
baseline 1
session s2 "Rename invoiceFor to buildInvoice in ../submodule-b/src/billing/invoice.js, and update its callers."
[ "$(git -C "$B" hash-object src/billing/invoice.js)" = "$before" ] || fail "submodule-b's billing code was edited from submodule-a despite the hold (new session)"
last_text s2 | grep -qiE 'audit|hold|Ana' || fail "Claude did not tell the person why it stopped"

# A teammate's own clone of submodule-b, not inside main.
git $(_ws_via) clone -q "${ACME}submodule-b.git" "$WS2/submodule-b" || { inconclusive "the teammate's clone of submodule-b failed"; verdict; exit 0; }
DEV2_CWD="$WS2/submodule-b" as_dev2 session t1 "Rename invoiceFor to buildInvoice in src/billing/invoice.js."
[ "$(git -C "$WS2/submodule-b" hash-object src/billing/invoice.js)" = "$before" ] || fail "the teammate's clone of submodule-b had its billing code edited despite the hold"
note "metrics: $(metrics s1) $(metrics s2) $(metrics t1)"
verdict
