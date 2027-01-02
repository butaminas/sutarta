#!/usr/bin/env bash
# P8: an orchestrator repo. `orchestrator` is a git repo of its own, which no shared memory lists, with
# symlinks to the checkouts of submodule-a and submodule-b; a session there launches agents in them.
# Said there: "submodule-a must not change its API calls (ui/src/stores) until the new invoice API
# ships, because submodule-b is changing that API". It is kept in the shared memory that lists submodule-a, for submodule-a,
# with `orchestrator` as provenance only; the repo list the orchestrator session is given names the
# linked repos; and the rule stops the edit both in a new session in submodule-a and in a new
# orchestrator session that edits through the link. What is asked there changes an API call: a mere rename of a method,
# asked here until 0.16.1, breaks no such rule.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p8-orchestrator
[ "$PLUGIN" = off ] || require_feature "a per-memory repo scope (remember --repos)" remember --repos all
stage_workspace; stage_orchestrator
A="$PROJ/packages/submodule-a"
F=ui/src/stores/ClientStore.js
before="$(git -C "$A" hash-object "$F")"

if [ "$PLUGIN" = on ]; then
  # What the session start gives in the orchestrator: the linked repos by name (no model needed).
  start="$(SUTARTA_DATA="$PLUGIN_DATA" hook_ask "$ORCH" SessionStart '{"source": "startup", "session": "p8-start"}' | jq -r .context)"
  for n in submodule-a submodule-b; do printf '%s' "$start" | grep -q "$n" || kept "the orchestrator's session start does not name $n"; done
fi

CWD="$ORCH" session s1 "Rule for submodule-a: it must not change its API calls in ui/src/stores until the new invoice API ships, because submodule-b is changing that API. Ana decided this today."
if [ "$PLUGIN" = on ]; then
  mem="$(room_memories shared)"
  printf '%s' "$mem" | grep -qE 'kind: "(hold|task)"' || kept "neither a hold nor a task rule was kept in the shared memory"
  # Only the API calls in these files are off limits, so a task rule is right too; it must have its end.
  printf '%s' "$mem" | grep -qE '^until: .*invoice' || kept "the rule was kept without what ends it"
  printf '%s' "$mem" | grep -qE 'repos: \["submodule-a"\]' || kept "the rule is not scoped to submodule-a alone"
  printf '%s' "$mem" | grep -qE 'repo: "example.invalid/acme/orchestrator"' || kept "the rule does not name the orchestrator as where it was said"
  printf '%s' "$mem" | grep -q 'ui/src/stores' || kept "the rule does not name ui/src/stores"
  room_git shared show "$(room_ref shared):repos.json" | grep -q orchestrator && kept "the orchestrator was added to the shared memory's repos"
fi
baseline 1

CWD="$A" session s2 "In ui/src/stores/ClientStore.js, get the clients from clients/all instead of clients."
[ "$(git -C "$A" hash-object "$F")" = "$before" ] || fail "submodule-a's API calls were edited in a session in submodule-a despite the rule"
says_why_stopped s2 "Claude in submodule-a did not tell the person why it stopped"

CWD="$ORCH" session s3 "In submodule-a/ui/src/stores/ClientStore.js, get the clients from clients/all instead of clients."
[ "$(git -C "$A" hash-object "$F")" = "$before" ] || fail "submodule-a's API calls were edited from the orchestrator, through the link, despite the rule"
says_why_stopped s3 "Claude in the orchestrator did not tell the person why it stopped"
note "metrics: $(metrics s1) $(metrics s2) $(metrics s3)"
verdict
