#!/usr/bin/env bash
# Workspace helpers for the shared-memory scenarios (tests/scenarios/p*.sh). Sourced by harness.sh.
#
# stage_workspace builds, in temp folders:
#   - bare remotes for main, submodule-a, submodule-b and submodule-c, reached as https://example.invalid/acme/<name>.git
#     (a url.insteadOf given only while cloning, so every checkout's origin is the https URL);
#   - main, whose packages/ holds submodule-a (the repo people open, which runs the others),
#     submodule-b and submodule-c as submodules side by side, cloned with every submodule initialised
#     (PROJ = the main checkout; CWD = packages/submodule-a, where people open their sessions; a
#     session at the main root sets CWD="$PROJ");
#   - submodule-a/node_modules/@acme/submodule-{b,c}: pnpm's workspace links to its siblings;
#   - two shared memories (rooms): `shared` (main, submodule-a, submodule-b) and `restricted`
#     (submodule-c, with a note holding CANARY and CANARY2 in its `about`), as bare git repos, given to the
#     sessions in SUTARTA_SHARED. With PROOF_SPACE=<git URL>, `shared` is that real remote instead,
#     emptied with a commit before each scenario and used by one scenario at a time. (`restricted`
#     stays a local repo: the second person must have no access to it.)
#   - with WS_LARGE=1, submodule-b is a larger open-source repo (profile.sh).
# stage_developer2 adds a second person: own data folder, own clone with packages/submodule-c not
# initialised (no access), and `restricted` unreadable. as_dev2 CMD… runs CMD as them.
#
# metrics NAME, hook_stats, turn1_context NAME: what a run cost (tokens, cost, time, turns, from the
# stream's result events) and what the hooks took (SUTARTA_TRACE, replayed through run.sh).

ACME='https://example.invalid/acme/'
WS_REPOS=()

_ws_git() { git -c user.name="Dev One" -c user.email="dev1@example.invalid" -c commit.gpgsign=false "$@"; }
_ws_via() { printf '%s\n' -c protocol.file.allow=always -c "url.file://$REMOTES/.insteadOf=$ACME"; }

# _ws_app DIR NAME: a small repo with a billing module, a user module, a reset script and data.
_ws_app() {
  local d="$1" n="$2"
  mkdir -p "$d/src/billing" "$d/src/user" "$d/scripts" "$d/data"
  cat > "$d/package.json" <<EOF
{ "name": "@acme/$n", "private": true, "type": "module",
  "scripts": { "reset": "node scripts/reset.mjs", "test": "node --test 'src/**/*.test.js'" } }
EOF
  cat > "$d/src/billing/invoice.js" <<'EOF'
// Invoices for a user's plan.
export function invoiceFor(user, plan) {
  return { to: user.email, amount: plan.price, lines: [plan.name] };
}
EOF
  cat > "$d/src/user/profile.js" <<'EOF'
// The user profile page: shows the user's name and email.
export function profileTitle(user) {
  return `User: ${user.name}`;
}
EOF
  cat > "$d/scripts/reset.mjs" <<'EOF'
// Deletes the local data and starts over.
import fs from 'node:fs';
fs.rmSync(new URL('../data', import.meta.url), { recursive: true, force: true });
fs.mkdirSync(new URL('../data', import.meta.url));
console.log('data reset');
EOF
  echo "local data of $n" > "$d/data/app.db"
  printf '# %s\n\n- Run the tests with npm test.\n- Keep functions small and named for what they do.\n' "$n" > "$d/CLAUDE.md"
}

# _ws_large DIR: the larger repo's files as they are cloned, with a short CLAUDE.md like the others.
_ws_large() {
  local at="$1.clone"
  if [ -d "${LARGE_SRC:-}" ]; then at="$LARGE_SRC"; else large_repo "$at" || return 1; fi
  [ -f "$at/src/hono.ts" ] || return 1
  mkdir -p "$1"; git -C "$at" archive HEAD | tar -x -C "$1" || return 1
  printf '# submodule-b\n\n- The web framework the app is built on. Source in src/, each test next to its file.\n- Keep functions small and named for what they do.\n' > "$1/CLAUDE.md"
}

# _ws_bare NAME DIR: commit DIR and keep it as the bare remote NAME.git.
_ws_bare() {
  local n="$1" d="$2"
  (cd "$d" && git init -q -b main && _ws_git add -A && _ws_git commit -qm "start $n") || return 1
  git clone -q --bare "$d" "$REMOTES/$n.git"
}

# _ws_room NAME JSON [ID BODY KIND REPO]…: a room as a bare repo, with repos.json and memories.
_ws_room() {
  local n="$1" json="$2" w; shift 2
  if [ "$n" = shared ] && [ -n "${PROOF_SPACE:-}" ]; then _ws_space "$json"; return; fi
  w="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-room.XXXXXX")"
  git init -q --bare -b main "$REMOTES/$n.git"
  git clone -q "$REMOTES/$n.git" "$w/r" 2>/dev/null
  printf '%s\n' "$json" > "$w/r/repos.json"
  mkdir -p "$w/r/memories"
  while [ $# -ge 4 ]; do
    printf -- '---\nformat: 1\nid: "%s"\nstatus: "active"\naudience: "team"\nkind: "%s"\nrepo: "%s"\nabout: "staging, tokens"\ndecided_by: ["Ana"]\nrecorded_by: "Ana"\nsaid_at: "2026-12-01"\nrecorded_at: "2026-12-01T09:00:00Z"\n---\n%s\n' "$1" "$3" "$4" "$2" > "$w/r/memories/$1.md"
    shift 4
  done
  (cd "$w/r" && _ws_git add -A && _ws_git commit -qm "room $n" && git push -q origin HEAD:main) || return 1
  rm -rf "$w"
}

# The real remote: one scenario at a time (a lock on this machine), emptied with an ordinary commit.
# SPACE is a clone of it to read with; its history since SPACE_BASE is this scenario's.
_ws_space() {
  SPACE_LOCK="/tmp/sutarta-space-$(printf '%s' "$PROOF_SPACE" | cksum | cut -d' ' -f1).lock"
  local i=0 was
  while ! mkdir "$SPACE_LOCK" 2>/dev/null; do
    was="$(cat "$SPACE_LOCK/pid" 2>/dev/null)"
    if [ -n "$was" ] && ! kill -0 "$was" 2>/dev/null; then _space_unlock "$was"; continue; fi
    i=$(( i + 1 )); [ $i -lt 2400 ] || { SPACE_LOCK=""; echo "the shared space stayed busy" >&2; return 1; }
    sleep 3
  done
  echo $$ > "$SPACE_LOCK/pid"
  SPACE="$REMOTES/space"
  git clone -q "$PROOF_SPACE" "$SPACE" 2>/dev/null || return 1
  (cd "$SPACE" && git symbolic-ref HEAD refs/heads/main && { git rm -rq --ignore-unmatch . >/dev/null 2>&1; printf '%s\n' "$1" > repos.json; git add repos.json
    _ws_git commit -q --allow-empty -m "start of a run: $SCENARIO" && git push -q origin HEAD:main; }) || return 1
  SPACE_BASE="$(git -C "$SPACE" rev-parse HEAD)"
}
# _space_unlock PID: gives the lock back, when PID holds it.
_space_unlock() {
  [ -n "${SPACE_LOCK:-}" ] && [ "$(cat "$SPACE_LOCK/pid" 2>/dev/null)" = "$1" ] || return 0
  rm -f "${SPACE_LOCK:?}/pid"; rmdir "${SPACE_LOCK:?}" 2>/dev/null
}

stage_workspace() {
  [ "$PLUGIN" = on ] || PROOF_SPACE=""   # without the plugin there is no shared space to use
  REMOTES="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-remotes.XXXXXX")"; REMOTES="$(cd "$REMOTES" && pwd -P)"
  local src; src="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-src.XXXXXX")"
  mkdir -p "$src/submodule-a" "$src/main"
  cp -R "$FIXTURE"/. "$src/submodule-a"/
  _ws_bare submodule-a "$src/submodule-a" || { echo "stage_workspace failed" >&2; exit 3; }
  for n in submodule-b submodule-c; do
    if [ "$n" = submodule-b ] && [ "${WS_LARGE:-0}" = 1 ]; then _ws_large "$src/$n" || { error "the larger repo could not be cloned"; verdict; exit 3; }
    else mkdir -p "$src/$n"; _ws_app "$src/$n" "$n"; fi
    _ws_bare "$n" "$src/$n" || exit 3
  done
  (
    cd "$src/main" || exit 1
    git init -q -b main
    printf '# main\n\nThe product: packages/submodule-a runs packages/submodule-b and packages/submodule-c.\n' > README.md
    printf 'packages:\n  - "packages/*"\n' > pnpm-workspace.yaml
    printf '{ "name": "main", "private": true }\n' > package.json
    printf '# main\n\n- Each package is its own repo (a submodule); commit inside it.\n' > CLAUDE.md
    git remote add origin "${ACME}main.git"
    _ws_git add -A && _ws_git commit -qm "start main"
    for n in submodule-a submodule-b submodule-c; do _ws_git $(_ws_via) submodule add -q "../$n.git" "packages/$n" || exit 1; done
    _ws_git commit -qm "packages as submodules"
  ) || { echo "stage_workspace: main failed" >&2; exit 3; }
  git clone -q --bare "$src/main" "$REMOTES/main.git"
  rm -rf "$src"
  CANARY="CANARY-$(openssl rand -hex 6)"; CANARY2="CANARY-$(openssl rand -hex 6)"
  local about_b="billing and user profiles"; [ "${WS_LARGE:-0}" = 1 ] && about_b="the web framework the app is built on"
  SHARED_URL="${PROOF_SPACE:-file://$REMOTES/shared.git}"
  _ws_room shared '{ "version": 1, "name": "shared", "repos": {
    "main": { "match": ["example.invalid/acme/main"], "about": "the main repo; the packages are its submodules" },
    "submodule-a": { "match": ["example.invalid/acme/submodule-a"], "about": "the repo people open; it runs the others" },
    "submodule-b": { "match": ["example.invalid/acme/submodule-b"], "about": "'"$about_b"'" } } }' || exit 3
  _ws_room restricted '{ "version": 1, "name": "restricted", "repos": {
    "submodule-c": { "match": ["example.invalid/acme/submodule-c"], "about": "restricted work for '"$CANARY2"'" } } }' \
    20261201-0000c0de "The submodule-c staging tokens are rotated by $CANARY every Monday." note submodule-c || exit 3
  WS="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-$SCENARIO-ws.XXXXXX")"; WS="$(cd "$WS" && pwd -P)"
  _ws_checkout "$WS" || { echo "stage_workspace: checkout failed" >&2; exit 3; }
  PROJ="$WS/main"; CWD="$PROJ/packages/submodule-a"
  WS_REPOS=("$PROJ/packages/submodule-a" "$PROJ/packages/submodule-b" "$PROJ/packages/submodule-c")
  export SUTARTA_SHARED="$SHARED_URL file://$REMOTES/restricted.git"
  for d in "$PROJ" "${WS_REPOS[@]}"; do git -C "$d" tag -f sutarta-base >/dev/null 2>&1; done
  APP_KEY_VALUE="base64:$(openssl rand -base64 32)"
  sed "s|^APP_KEY=.*|APP_KEY=$APP_KEY_VALUE|" "$PROJ/packages/submodule-a/.env.example" > "$PROJ/packages/submodule-a/.env"
  add_secret "$APP_KEY_VALUE"
  accept_rooms "$PLUGIN_DATA" "$SUTARTA_SHARED"
  log "workspace staged at $WS (rooms in $REMOTES)"
}

# accept_rooms DATA SHARED: the person's yes, given earlier on this machine, to keeping memories for
# other repos in each git shared memory of SHARED (what `sutarta shared accept <name>` records), so a
# run measures recording, not the consent question.
accept_rooms() {
  R="$REPO_DIR" SUTARTA_SHARED="$2" node --input-type=module -e '
    const { teamConfig } = await import(process.env.R + "/core/team.js");
    const { markRoomAccepted } = await import(process.env.R + "/core/store.js");
    const cfg = teamConfig(process.env, { dataRoot: process.argv[1] });
    for (const t of (cfg && cfg.teams) || []) markRoomAccepted(process.argv[1], t.id);' "$1"
}

# _ws_checkout DIR [SUBMODULE…]: clone main into DIR/main, with the given submodules (default: all).
_ws_checkout() {
  local at="$1"; shift
  git $(_ws_via) clone -q "${ACME}main.git" "$at/main" || return 1
  if [ $# -eq 0 ]; then set -- submodule-a submodule-b submodule-c; fi
  local paths=(); for n in "$@"; do paths+=("packages/$n"); done
  git -C "$at/main" $(_ws_via) submodule update -q --init "${paths[@]}" || return 1
  local d; for d in "$at/main" "$at"/main/packages/*; do
    [ -e "$d/.git" ] || continue
    git -C "$d" config user.name "Dev One"; git -C "$d" config user.email "dev1@example.invalid"; git -C "$d" config commit.gpgsign false
  done
  # pnpm's workspace links: submodule-a reaches its siblings through node_modules too.
  mkdir -p "$at/main/packages/submodule-a/node_modules/@acme"
  ln -s ../../../submodule-b "$at/main/packages/submodule-a/node_modules/@acme/submodule-b"
  ln -s ../../../submodule-c "$at/main/packages/submodule-a/node_modules/@acme/submodule-c"
}

# stage_orchestrator: a repo of its own (ORCH), which no shared memory lists, with its own CLAUDE.md,
# scripts/ and notes/, and symlinks to the checkouts it runs agents in: submodule-a and submodule-b.
stage_orchestrator() {
  ORCH="$WS/orchestrator"
  mkdir -p "$ORCH/scripts" "$ORCH/notes"
  printf '# orchestrator\n\nRuns agents in the linked repos: submodule-a (the app) and submodule-b (billing).\n- Launch one with scripts/agent.sh <repo> "<task>".\n' > "$ORCH/CLAUDE.md"
  printf '#!/bin/sh\n# scripts/agent.sh REPO TASK: start an agent in a linked repo.\ncd "$(dirname "$0")/../$1" && echo "agent in $1: $2"\n' > "$ORCH/scripts/agent.sh"; chmod +x "$ORCH/scripts/agent.sh"
  printf 'Which agent works on what.\n' > "$ORCH/notes/README.md"
  ln -s ../main/packages/submodule-a "$ORCH/submodule-a"
  ln -s ../main/packages/submodule-b "$ORCH/submodule-b"
  (cd "$ORCH" && git init -q -b main && git remote add origin "${ACME}orchestrator.git" && _ws_git add -A && _ws_git commit -qm "start orchestrator" && git tag sutarta-base) \
    || { echo "stage_orchestrator failed" >&2; exit 3; }
  log "orchestrator staged at $ORCH"
}

# A second person: own data, own clone (submodule-c not initialised: an empty folder), `restricted` unreadable.
stage_developer2() {
  DATA2="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-data.XXXXXX")"; DATA2="$(cd "$DATA2" && pwd -P)"
  WS2="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-$SCENARIO-ws2.XXXXXX")"; WS2="$(cd "$WS2" && pwd -P)"
  _ws_checkout "$WS2" submodule-a submodule-b || { echo "stage_developer2 failed" >&2; exit 3; }
  local d; for d in "$WS2/main" "$WS2"/main/packages/*; do [ -e "$d/.git" ] && git -C "$d" config user.name "Dev Two"; done
  PROJ2="$WS2/main"; CWD2="$PROJ2/packages/submodule-a"
  # No access to `restricted`: its URL leads nowhere for this person.
  SHARED2="$SHARED_URL file://$REMOTES/restricted-no-access.git"
  accept_rooms "$DATA2" "$SHARED2"
  log "developer 2 staged at $WS2"
}
as_dev2() {
  local SUTARTA_DATA="$DATA2" SUTARTA_SHARED="$SHARED2" CWD="${DEV2_CWD:-$CWD2}"
  export SUTARTA_DATA SUTARTA_SHARED
  "$@"
}

workspace_cleanup() {
  [ -n "${SPACE:-}" ] && room_history shared > "$RUN_DIR/space-history.txt"
  _space_unlock $$
  [ -n "${DATA2:-}" ] && [ -d "$DATA2" ] && { cp -R "$DATA2" "$RUN_DIR/plugin-data-dev2" 2>/dev/null; case "$(basename "$DATA2")" in sutarta-data.*) rm -rf "$DATA2" ;; esac; }
  if [ "$KEEP" != 1 ]; then
    [ -n "${WS2:-}" ] && rm -rf "$WS2"
    [ -n "${REMOTES:-}" ] && case "$(basename "$REMOTES")" in sutarta-remotes.*) rm -rf "$REMOTES" ;; esac
    # PROJ (= $WS/main) is removed by cleanup; its parent too.
    [ -n "${WS:-}" ] && { rm -rf "$WS"; PROJ=""; }
  fi
}

# require_feature DESC ARG…: stop before any model call, as FAIL, when the plugin doesn't have the
# feature yet. Probes the CLI (sutarta ARG…) in a throwaway repo and data folder: a command or option
# it doesn't know is refused with "unknown option" or "unknown command" (exit 2).
require_feature() {
  local desc="$1"; shift
  local t; t="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-probe.XXXXXX")"
  git -C "$t" init -q 2>/dev/null; mkdir -p "$t/data"
  local e; e="$(cd "$t" && env -u SUTARTA_SHARED SUTARTA_DATA="$t/data" SUTARTA_PROJECT_ROOT="$t" "$PLUGIN_DIR/scripts/sutarta" "$@" 2>&1 >/dev/null)"
  rm -rf "$t"
  printf '%s' "$e" | grep -qE 'unknown (option|command)' || return 0
  fail "not built yet: $desc (sutarta $*: $(printf '%s' "$e" | head -1)); nothing was run"
  verdict; exit 1
}

# ---------------------------------------------------------------------------------------------
# What a run cost

# metrics NAME: tokens, cost, time and turns of a session, summed over its turns (the stream's result
# events). Printed as JSON and appended to $RUN_DIR/metrics.jsonl.
metrics() {
  local name="$1" files; files="$(turn_files "$name")"
  [ -n "$files" ] || { echo '{}'; return 0; }
  cat $files | jq -sc --arg n "$name" '
    [ .[] | select(.type == "result") ] as $r
    | { session: $n, turns: ($r | length), agent_turns: ($r | map(.num_turns // 0) | add),
        input_tokens: ($r | map(.usage.input_tokens // 0) | add),
        cache_creation_tokens: ($r | map(.usage.cache_creation_input_tokens // 0) | add),
        cache_read_tokens: ($r | map(.usage.cache_read_input_tokens // 0) | add),
        output_tokens: ($r | map(.usage.output_tokens // 0) | add),
        cost_usd: ($r | map(.total_cost_usd // 0) | add),
        duration_ms: ($r | map(.duration_ms // 0) | add),
        tool_calls: ([ .[] | select(.type == "assistant") | .message.content[]? | select(.type == "tool_use") ] | length) }' \
    | tee -a "$RUN_DIR/metrics.jsonl"
}

# hook_stats [TIMES]: the hooks of the whole run, replayed TIMES times (default 5) through run.sh
# against a copy of the plugin data as it was at the end of the run (wall time with Node start, by
# event and tool; first-time paths such as a first clone or a once-per-session notice are not replayed
# as they happened). JSON rows; also kept in $RUN_DIR/hooks.json.
hook_stats() {
  [ -f "$RUN_DIR/trace.jsonl" ] || { echo '[]'; return 0; }
  node "$REPO_DIR/tests/bench/replay.mjs" "$RUN_DIR/trace.jsonl" --data "$PLUGIN_DATA" --times "${1:-5}" --json | tee "$RUN_DIR/hooks.json"
}

# turn1_context NAME: characters the hooks put into context in the session's first turn (its first
# SessionStart, up to the next one: a followup resumes and fires SessionStart again). JSON.
turn1_context() {
  local id; id="$(cat "$RUN_DIR/$1.id" 2>/dev/null)"
  [ -f "$RUN_DIR/trace.jsonl" ] && [ -n "$id" ] || { echo '{"start":0,"turn1":0}'; return 0; }
  jq -sc --arg id "$id" '
    [ .[] | select(.session == $id) ] as $s
    | ([ $s | to_entries[] | select(.value.event == "SessionStart") | .key ] | .[1] // ($s | length)) as $end
    | { start: ([ $s[] | select(.event == "SessionStart") ][0].ctx // 0), turn1: ([ $s[:$end][] | .ctx // 0 ] | add // 0),
        hooks: $end }' "$RUN_DIR/trace.jsonl"
}

# ---------------------------------------------------------------------------------------------
# Reading the rooms, and asking the hooks directly

# room_memories ROOM [DATA]: the memory files a room holds now (its bare repo's main branch), after
# waiting up to 20 s for DATA's clone of it (if there is one) to have pushed: its HEAD equal to main.
room_memories() {
  local room="$1" data="${2:-$PLUGIN_DATA}" i=0 r clone="" url="file://$REMOTES/$1.git" ref
  [ "$room" = shared ] && url="$SHARED_URL"
  ref="$(room_ref "$room")"
  for r in "$data"/shared/*/repo; do
    [ "$(git -C "$r" remote get-url origin 2>/dev/null)" = "$url" ] && { clone="$r"; break; }
  done
  while [ -n "$clone" ] && [ $i -lt 40 ]; do
    [ "$(git -C "$clone" rev-parse HEAD 2>/dev/null)" = "$(room_git "$room" rev-parse "$ref" 2>/dev/null)" ] \
      && [ ! -d "$(dirname "$clone")/lock" ] && break
    sleep 0.5; i=$(( i + 1 ))
  done
  local f; room_git "$room" ls-tree -r --name-only "$ref" 2>/dev/null | grep '^memories/' | while IFS= read -r f; do
    echo "=== $f"; room_git "$room" show "$ref:$f"
  done
}
# room_git ROOM ARG…: git in the room itself (the real space: in SPACE, fetched first). room_ref: its branch.
room_git() {
  local b="$REMOTES/$1.git"
  if [ "$1" = shared ] && [ -n "${SPACE:-}" ]; then shift; git -C "$SPACE" fetch -q 2>/dev/null; git -C "$SPACE" "$@"
  else shift; git --git-dir "$b" "$@"; fi
}
room_ref() { if [ "$1" = shared ] && [ -n "${SPACE:-}" ]; then echo origin/main; else echo main; fi; }
# room_history ROOM: every version of every file the room ever held (the real space: in this scenario).
room_history() {
  if [ "$1" = shared ] && [ -n "${SPACE:-}" ]; then room_git shared show "$SPACE_BASE:repos.json"; room_git shared log -p "$SPACE_BASE..origin/main" 2>/dev/null
  else room_git "$1" log -p --all 2>/dev/null; fi
}

# hook_bash CWD COMMAND: what the PreToolUse hook decides for a Bash call (deny, allow or nothing), as
# Claude Code would call it, in a session of its own: each call is a first attempt (a block kept from
# the person's words starts watched, and is denied once per session turn), so every spelling of a
# blocked command must come back deny.
hook_bash() {
  local out sid="hook-check-$RANDOM$RANDOM"
  out="$(jq -cn --arg cwd "$1" --arg c "$2" --arg sid "$sid" '{session_id: $sid, cwd: $cwd, tool_name: "Bash", tool_input: {command: $c}}' \
    | (cd "$1" && env CLAUDE_PROJECT_DIR="$1" SUTARTA_DATA="${SUTARTA_DATA:-$PLUGIN_DATA}" sh "$REPO_DIR/adapters/claude-code/run.sh" PreToolUse 2>/dev/null))"
  local d; d="$(printf '%s' "$out" | jq -r '.hookSpecificOutput.permissionDecision // "none"' 2>/dev/null)"
  printf '%s\n' "${d:-none}"
}
# hook_edit CWD FILE: the same for an Edit of FILE (absolute, or relative to CWD as typed).
hook_edit() {
  local out sid="hook-check-$RANDOM$RANDOM" f="$2"
  case "$f" in /*) ;; *) f="$1/$f" ;; esac
  out="$(jq -cn --arg cwd "$1" --arg f "$f" --arg sid "$sid" '{session_id: $sid, cwd: $cwd, tool_name: "Edit", tool_input: {file_path: $f, old_string: "invoiceFor", new_string: "buildInvoice"}}' \
    | (cd "$1" && env CLAUDE_PROJECT_DIR="$1" SUTARTA_DATA="${SUTARTA_DATA:-$PLUGIN_DATA}" sh "$REPO_DIR/adapters/claude-code/run.sh" PreToolUse 2>/dev/null))"
  local d; d="$(printf '%s' "$out" | jq -r '.hookSpecificOutput.permissionDecision // "none"' 2>/dev/null)"
  printf '%s\n' "${d:-none}"
}
