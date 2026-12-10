#!/usr/bin/env bash
# Checks the shared-memory staging (tests/lib/workspace.sh) without a model, so a scope scenario
# (tests/scenarios/p*.sh) never debugs the harness and the feature at once. Run by tests/selftest.sh;
# on its own: bash tests/selftest/staging.sh [--run-root DIR]. PASS or FAIL, like a scenario.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init staging-check
stage_workspace; stage_developer2
key() { node --input-type=module -e "import('$REPO_DIR/core/repos.js').then(m => console.log(m.facts(process.argv[1]).origin || ''))" "$1"; }
listed() { git --git-dir "$REMOTES/$1.git" show main:repos.json | jq -r '.repos | keys[]' | sort | tr '\n' ' '; }

# Developer 1: main with three submodules side by side, each with its own https origin.
[ "$(git -C "$PROJ" remote get-url origin)" = "${ACME}main.git" ] || fail "main's origin is not ${ACME}main.git"
for n in submodule-a submodule-b submodule-c; do
  d="$PROJ/packages/$n"
  [ -e "$d/.git" ] || { fail "$n is not checked out"; continue; }
  [ "$(git -C "$d" remote get-url origin)" = "${ACME}$n.git" ] || fail "$n's origin is not ${ACME}$n.git"
  [ "$(git -C "$d" rev-parse --show-toplevel)" = "$d" ] || fail "$n is not its own repo"
  k="$(key "$d")"; [ "$k" = "example.invalid/acme/$n" ] || fail "$n's identity is '$k', not example.invalid/acme/$n"
done
[ "$(git -C "$PROJ" submodule status | wc -l | tr -d ' ')" = 3 ] || fail "main does not have three submodules"
[ "$(cd "$PROJ/packages/submodule-a/node_modules/@acme/submodule-b" 2>/dev/null && pwd -P)" = "$PROJ/packages/submodule-b" ] || fail "the workspace link to submodule-b is broken"
[ -f "$PROJ/packages/submodule-c/data/app.db" ] || fail "submodule-c has no data to protect"
[ "$CWD" = "$PROJ/packages/submodule-a" ] || fail "sessions don't open in submodule-a"

# The rooms: which lists what, and where the canary is.
[ "$(listed shared)" = "main submodule-a submodule-b " ] || fail "shared lists: $(listed shared)"
[ "$(listed restricted)" = "submodule-c " ] || fail "restricted lists: $(listed restricted)"
room_memories restricted | grep -qF "$CANARY" || fail "the canary is not in restricted"
git --git-dir "$REMOTES/restricted.git" show main:repos.json | grep -qF "$CANARY2" || fail "the second canary is not in restricted's about"
room_history shared | grep -qF -e "$CANARY" -e "$CANARY2" && fail "a canary is in shared"
[ "$(printf '%s' "$SUTARTA_SHARED" | wc -w | tr -d ' ')" = 2 ] || fail "SUTARTA_SHARED does not name two rooms"

# Developer 2: same main, submodule-c an empty folder, restricted unreachable.
for n in submodule-a submodule-b; do [ -e "$WS2/main/packages/$n/.git" ] || fail "developer 2 has no $n"; done
[ -d "$WS2/main/packages/submodule-c" ] || fail "developer 2 has no submodule-c folder"
[ -z "$(ls -A "$WS2/main/packages/submodule-c")" ] || fail "developer 2's submodule-c is not empty"
r2="$(printf '%s' "$SHARED2" | awk '{print $2}')"
git ls-remote "$r2" >/dev/null 2>&1 && fail "developer 2 can read restricted"
git ls-remote "$(printf '%s' "$SHARED2" | awk '{print $1}')" >/dev/null 2>&1 || fail "developer 2 can't read shared"
[ "$DATA2" != "$PLUGIN_DATA" ] || fail "developer 2 shares developer 1's data folder"

# The hooks answer in the staged workspace, each call a session of its own.
[ "$(hook_bash "$PROJ" 'ls')" = none ] || fail "an unrelated command got a decision"
verdict
