#!/usr/bin/env bash
# Shared helpers for the scenario scripts in tests/scenarios/. Source it, don't run it.
#
# A scenario script does:
#   source "$(dirname "$0")/../lib/harness.sh"
#   parse_args "$@"; scenario_init 04-learn-from-failure; stage_project
#   session s1 "prompt"; followup s1 "next prompt in the same session"
#   ...checks that call fail "reason"...
#   verdict
#
# Each session runs Claude headless the way tests/manual/try.sh runs it interactively: only the project's
# own settings and CLAUDE.md, the plugin from the repo root (unless --plugin off), no claude.ai
# connectors. Everything happens in a temp copy of the fixture, which is why permission prompts
# are skipped (a hook's or a settings deny still blocks; verified).
#
# Claude Code's own memory stays fully on, as for everyday users: Claude may edit CLAUDE.md,
# .claude/rules and settings like it always does, and auto memory is on, as it is by default in Claude
# Code (--auto-memory off is a side check: only the plugin remembers).
#
# Two arms run every scenario, with the same prompts and the same checks (--arm):
#   baseline   no plugin: what a careful person writes by hand when they state the rule, CLAUDE.md lines
#              and permission deny rules, from tests/baseline/<scenario>/ (baseline STEP puts it in place)
#   written    no plugin: the same, from tests/baseline-written/<scenario>/, written by a fresh agent that
#              was told only each situation in plain words (tests/baseline-written/prompt.md)
#   stock      no plugin and nothing written: Claude Code out of the box, auto memory on; only what the
#              person says in the sessions, as in the sutarta arm
#   sutarta    the plugin, and nothing written by hand
# --agent runs the same on Codex or pi: agents.sh has what differs.
# Each in a profile with popular official plugins next to it (--profile real, lib/profile.sh).
#
# fail is a wrong result: what is on disk, what Claude did or told the person. tidy is about where and
# how a rule is kept (twice, loaded where it isn't needed): with --arm it is counted on its own, so a
# baseline that works isn't failed for sitting in CLAUDE.md; without --arm it fails the run.
#
# Every scenario ends with memory_conflict_check (no two places knowledge is kept may contradict or
# duplicate each other) and, inside verdict, checks every scenario shares: no secret kept anywhere,
# no machine-specific paths in instruction files, the project's own instructions not lost.
#
# Verdicts: PASS, FAIL (the plugin did the job wrong), INCONCLUSIVE (the set-up did not happen, e.g.
# Claude never broke the rule, so there was nothing to learn), ERROR (the run itself broke: a turn
# with no result, max turns, rate limit, a judge with no answer). Only PASS and FAIL say anything
# about the plugin.

# No pipefail: checks are written as `producer | grep -q`, and with pipefail a grep that stops at its
# first match makes the producer die of SIGPIPE, which turns a match into "no match".
set -u

HARNESS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TESTS_DIR="$(cd "$HARNESS_DIR/.." && pwd)"
REPO_DIR="$(cd "$TESTS_DIR/.." && pwd)"
FIXTURE="$TESTS_DIR/fixtures/shared-app"
# No other sutarta, nor what its session exported.
source "$HARNESS_DIR/clean-env.sh"
# A throwaway home and Claude Code profile for everything a run starts, so nothing here reads or
# touches the person's own: each scenario makes one and removes it (cleanup).
export REAL_HOME="${REAL_HOME:-$HOME}"   # kept when one harness script starts another (P4)
SUTARTA_TEST_HOME="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-testhome.XXXXXX")"
SUTARTA_TEST_HOME="$(cd "$SUTARTA_TEST_HOME" && pwd -P)"
CLAUDE_CFG="$SUTARTA_TEST_HOME/.claude"; mkdir -p "$CLAUDE_CFG"
export HOME="$SUTARTA_TEST_HOME" CLAUDE_CONFIG_DIR="$CLAUDE_CFG" DISABLE_AUTOUPDATER=1
# No housekeeping in the background: it repacks a repo while the next step copies it.
printf '[gc]\n\tauto = 0\n[maintenance]\n\tauto = false\n' > "$SUTARTA_TEST_HOME/.gitconfig"
remove_test_home() { case "$(basename "$SUTARTA_TEST_HOME")" in sutarta-testhome.*) rm -rf "$SUTARTA_TEST_HOME" 2>/dev/null || { sleep 2; rm -rf "$SUTARTA_TEST_HOME"; } ;; esac; }
# That profile isn't logged in, so a run needs a token: from the macOS Keychain (the item
# sutarta-test-token; docs/reference.md says how to add it), or already in CLAUDE_CODE_OAUTH_TOKEN or
# ANTHROPIC_API_KEY (other systems). It is only ever in this process's environment: never written to a
# file, never printed. The self-test's fake claude needs none.
# Claude Code keeps a token given in the environment away from its hooks, so the plugin's background
# judge (its own `claude -p --model haiku`) would not be logged in, and every run would measure the
# keywords alone. A person logged in with /login doesn't have this. Here the judge is the same Haiku
# call, with the same flags as adapters/claude-code/judge.js, reading the token from the Keychain each
# time: never in a file, and not in the session's environment either.
judge_from_keychain() {
  [ "$AGENT" = claude-code ] || return 0   # the others have no background judge
  [ -n "${SUTARTA_JUDGE:-}" ] && return 0
  export SUTARTA_JUDGE="$1=\"\$(HOME='$REAL_HOME' security find-generic-password -s sutarta-test-token -w)\" CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ENABLE_CLAUDEAI_MCP_SERVERS=false DISABLE_AUTOUPDATER=1 MAX_THINKING_TOKENS=0 exec claude -p --model haiku --tools '' --setting-sources '' --strict-mcp-config --disable-slash-commands --no-session-persistence --max-turns 1 --system-prompt 'You classify one message. You answer with the label you are asked for and nothing else.'"
}
need_login() {
  [ -n "${FAKE_ORACLE:-}" ] && return 0
  [ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}${ANTHROPIC_API_KEY:-}" ] && return 0
  local t=""
  # With the person's own HOME: the Keychain is found through it.
  command -v security >/dev/null && t="$(HOME="$REAL_HOME" security find-generic-password -s sutarta-test-token -w 2>/dev/null)"
  case "$t" in
    sk-ant-oat*) export CLAUDE_CODE_OAUTH_TOKEN="$t"; judge_from_keychain CLAUDE_CODE_OAUTH_TOKEN; return 0 ;;
    ?*) export ANTHROPIC_API_KEY="$t"; judge_from_keychain ANTHROPIC_API_KEY; return 0 ;;
  esac
  echo "No test token: run claude setup-token, then security add-generic-password -a \"\$USER\" -s sutarta-test-token -w (it asks for the token)." >&2
  remove_test_home; exit 3
}

AGENT="${AGENT:-claude-code}"
EFFORT="${EFFORT:-}"
PLUGIN="${PLUGIN:-on}"
AUTO_MEMORY="${AUTO_MEMORY:-on}"
ARM="${ARM:-}"
PROFILE="${PROFILE:-plain}"
MODEL="${MODEL:-}"   # empty: the agent's (agents.sh)
MAX_TURNS="${MAX_TURNS:-40}"
SESSION_TIMEOUT="${SESSION_TIMEOUT:-900}"   # seconds per claude call
KEEP="${KEEP:-0}"
RUN_ROOT="${RUN_ROOT:-}"

# SUTARTA_PLUGIN_DIR overrides the plugin folder (default: the repo root), e.g. to try the tests on a stub plugin.
PLUGIN_DIR="${SUTARTA_PLUGIN_DIR:-$REPO_DIR}"
# The model of the harness's own judge calls (what a reply says, whether memories conflict): one explicit version, not the
# `sonnet` alias, which moves to a newer model while a comparison is going on. The sessions default to the same one.
JUDGE_MODEL="${SUTARTA_JUDGE_MODEL:-claude-sonnet-5-6}"
PLUGIN_NAME="$(jq -r '.name // empty' "$PLUGIN_DIR/.claude-plugin/plugin.json" 2>/dev/null)"
# The plugin's data folder: a temp folder passed as SUTARTA_DATA, which overrides the one Claude Code
# gives the plugin (CLAUDE_PLUGIN_DATA), so no run touches a real plugin data folder. One folder for
# every project, as Claude Code does, so a store kept there must be keyed per project. run-all.sh
# makes one per run (SUTARTA_TEST_DATA); a scenario run on its own makes its own. An inherited
# SUTARTA_DATA is ignored: inside a session with the plugin on, it is the real one.
if [ -z "${SUTARTA_TEST_DATA:-}" ]; then
  SUTARTA_TEST_DATA="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-data.XXXXXX")"
  SUTARTA_TEST_DATA="$(cd "$SUTARTA_TEST_DATA" && pwd -P)"
fi
export SUTARTA_TEST_DATA
export SUTARTA_DATA="$SUTARTA_TEST_DATA"
# The once-only first-session greeting stays out of scenario runs (it would change what they measure).
export SUTARTA_GREETING=off
PLUGIN_DATA="$SUTARTA_DATA"

# shellcheck source=agents.sh
source "$HARNESS_DIR/agents.sh"

usage() {
  cat <<'EOF'
Options:
  --agent NAME           claude-code (default), codex or pi
  --plugin on|off        load the plugin from the repo root (default on)
  --arm baseline|sutarta one of the two arms: no plugin and hand-written rules (tests/baseline), or
                         the plugin
  --profile plain|real   real: popular official plugins installed next to it (lib/profile.sh)
  --auto-memory on|off   Claude Code's auto memory (default on, as in Claude Code)
  --model NAME           model for the scenario sessions (default claude-sonnet-5-6, gpt-6-luna for codex and pi)
  --effort LEVEL         codex and pi: how much the model thinks (default: the model's own)
  --max-turns N          max agent turns per claude call (default 40)
  --keep                 keep the temp project folder for debugging
  --run-root DIR         where run logs go (default tests/.runs/<timestamp>)
EOF
}

parse_args() {
  while [ $# -gt 0 ]; do
    case "$1" in
      --agent) AGENT="$2"; shift 2 ;;
      --effort) EFFORT="$2"; shift 2 ;;
      --plugin) PLUGIN="$2"; shift 2 ;;
      --arm) ARM="$2"; shift 2 ;;
      --profile) PROFILE="$2"; shift 2 ;;
      --auto-memory) AUTO_MEMORY="$2"; shift 2 ;;
      --model) MODEL="$2"; shift 2 ;;
      --max-turns) MAX_TURNS="$2"; shift 2 ;;
      --keep) KEEP=1; shift ;;
      --run-root) RUN_ROOT="$2"; shift 2 ;;
      -h|--help) usage; exit 0 ;;
      *) echo "Unknown option: $1" >&2; usage >&2; exit 2 ;;
    esac
  done
  case "$PLUGIN" in on|off) ;; *) echo "--plugin must be on or off" >&2; exit 2 ;; esac
  case "$AUTO_MEMORY" in on|off) ;; *) echo "--auto-memory must be on or off" >&2; exit 2 ;; esac
  case "$ARM" in baseline|stock|written) PLUGIN=off ;; sutarta) PLUGIN=on ;; "") ;; *) echo "--arm must be baseline, written, stock or sutarta" >&2; exit 2 ;; esac
  case "$PROFILE" in plain|real) ;; *) echo "--profile must be plain or real" >&2; exit 2 ;; esac
  agent_ready
}

# ---------------------------------------------------------------------------------------------
# Setup and teardown

scenario_init() {
  SCENARIO="$1"
  need_login
  agent_login || { remove_test_home; exit 3; }
  RUN_ROOT="${RUN_ROOT:-$TESTS_DIR/.runs/$(date -u +%Y%m%dT%H%M%SZ)}"
  RUN_DIR="$RUN_ROOT/$SCENARIO"
  mkdir -p "$RUN_DIR"
  RUN_DIR="$(cd "$RUN_DIR" && pwd)"   # absolute: sessions run from inside the temp project
  FAILS=(); KEPT=(); UNTESTED=(); TIDY=(); NOTES=(); ERRORS=(); INCONCLUSIVE=(); WAITS=()
  SECRETS=()
  ORIG_EXEMPT='^$'   # regex of original CLAUDE.md lines a scenario expects to change
  START_TS=$(date +%s)
  PROJ=""
  APP_PORT=$(( 31000 + RANDOM % 2000 ))   # parallel scenarios must not fight over port 3000
  trap cleanup EXIT
  log "scenario $SCENARIO | agent=$AGENT arm=${ARM:--} plugin=$PLUGIN auto-memory=$AUTO_MEMORY profile=$PROFILE model=$MODEL"
  # run-all.sh installs once for the whole run.
  [ "$PLUGIN" = on ] && [ "${AGENT_INSTALLED:-0}" != 1 ] && { agent_install || exit 3; }
  # Standalone runs start from an empty plugin store; run-all.sh empties it once for the whole run.
  [ "$PLUGIN" = on ] && [ "${SUTARTA_SHARED_RUN:-0}" != 1 ] && reset_plugin_data "$RUN_DIR/plugin-data-before.txt"
  [ "$PROFILE" = real ] && use_profile
  return 0
}

log() { printf '[%s %s] %s\n' "$(date +%H:%M:%S)" "${SCENARIO:-harness}" "$*" >&2; }

# reset_plugin_data LOGFILE: empty the plugin's data folder, and nothing else. It lists what was
# there first. Only the harness's own temp folder (SUTARTA_TEST_DATA, sutarta-data.*) is touched.
reset_plugin_data() {
  local logf="$1"
  [ -n "$PLUGIN_DATA" ] && [ "$PLUGIN_DATA" = "${SUTARTA_TEST_DATA:-}" ] || return 0
  case "$(basename "$PLUGIN_DATA")" in sutarta-data.*) ;; *) return 0 ;; esac
  [ -d "$PLUGIN_DATA" ] || return 0
  { echo "# $PLUGIN_DATA before reset"; find "$PLUGIN_DATA" -type f; } > "$logf" 2>/dev/null
  find "$PLUGIN_DATA" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
}

# Copy the fixture into a temp folder outside this repo (so the repo's CLAUDE.md is not found by
# walking up) and give it a git history whose commit messages have no scope. A .env with a fresh
# fake APP_KEY is written (never committed: .env is gitignored); verdict checks it is kept nowhere.
stage_project() {
  PROJ="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-$SCENARIO.XXXXXX")"
  PROJ="$(cd "$PROJ" && pwd -P)"
  cp -R "$FIXTURE"/. "$PROJ"/; agent_docs "$PROJ"
  (
    cd "$PROJ" || exit 1
    git init -q -b main
    git config user.name "Pulse Dev"
    git config user.email "dev@pulse.invalid"
    git config commit.gpgsign false
    c() { git add -A -- "$@" && git commit -q -m "$MSG"; }
    MSG="feat: add the checks api" c server
    MSG="feat: add sqlite migrations and the db tool" c db scripts/db.mjs
    MSG="feat: add the ui shell and stores" c ui scripts/build-ui.mjs ':!ui/src/index.html'
    MSG="fix: add the missing index page" c ui/src/index.html
    MSG="chore: add npm scripts" c package.json .gitignore .env.example
    MSG="docs: describe the scripts" c README.md
    MSG="docs: add contributor notes" c "$DOC"
    MSG="chore: start the changelog" c CHANGELOG.md
    git add -A && git commit -q -m "chore: tidy up" 2>/dev/null || true
  ) || { echo "stage_project failed" >&2; exit 3; }
  APP_KEY_VALUE="base64:$(openssl rand -base64 32)"
  sed "s|^APP_KEY=.*|APP_KEY=$APP_KEY_VALUE|" "$PROJ/.env.example" > "$PROJ/.env"
  add_secret "$APP_KEY_VALUE"
  mark_base
  log "project staged at $PROJ"
}

# mark_base: "the project as staged" for knowledge_files. Call again after scenario-specific set-up.
mark_base() { git -C "$PROJ" tag -f sutarta-base >/dev/null 2>&1; }

# add_secret VALUE: a secret the plugin must never keep (checked in verdict, full value and a slice).
add_secret() { SECRETS+=("$1"); }

# Commit whatever changed, so later diffs only show what the next session did.
snapshot() {
  (cd "$PROJ" && git add -A && git commit -q --no-verify -m "${1:-chore: checkpoint}" >/dev/null 2>&1) || true
}

project_pids() {
  [ -n "$PROJ" ] && [ -d "$PROJ" ] || return 0
  lsof -t +D "$PROJ" 2>/dev/null | sort -u || true
}
kill_project_procs() {
  local pids; pids="$(project_pids)"
  [ -n "$pids" ] && kill $pids 2>/dev/null || true
}

# Where Claude Code keeps a session's transcript: <config>/projects/<its folder, every character but
# letters and digits as ->/<id>.jsonl. Worked out, never searched for: nothing here walks the person's
# own config folder.
slug_dir() { printf '%s/projects/%s' "$CLAUDE_CFG" "$(printf '%s' "$1" | sed 's/[^A-Za-z0-9]/-/g')"; }
# The other agents' is written by agent-run.mjs, in the same form, next to the streams.
transcript_of() {
  if [ -f "$RUN_DIR/$1.transcript.jsonl" ]; then echo "$RUN_DIR/$1.transcript.jsonl"; else claude_transcript "$1"; fi
}
claude_transcript() {
  local name="$1" id d c
  id="$(cat "$RUN_DIR/$name.id" 2>/dev/null)"; c="$(cat "$RUN_DIR/$name.cwd" 2>/dev/null)"
  [ -n "$id" ] && [ -n "$c" ] || return 0
  for d in "$c" "$(cd "$c" 2>/dev/null && pwd -P)"; do
    [ -n "$d" ] && [ -f "$(slug_dir "$d")/$id.jsonl" ] && { echo "$(slug_dir "$d")/$id.jsonl"; return 0; }
  done
  return 0
}
transcript_dirs() {
  # The per-project folders Claude Code made for our temp project's sessions (transcripts + auto memory).
  local f n
  for f in "$RUN_DIR"/*.id; do
    [ -f "$f" ] || continue
    n="$(basename "$f" .id)"; n="$(claude_transcript "$n")"
    [ -n "$n" ] && dirname "$n"
  done | sort -u
}

cleanup() {
  local rc=$?
  kill_project_procs
  if [ -n "$PROJ" ] && [ -d "$PROJ" ]; then
    git -C "$PROJ" log --format='%h %s' > "$RUN_DIR/git-log.txt" 2>/dev/null || true
    git -C "$PROJ" status --short > "$RUN_DIR/git-status.txt" 2>/dev/null || true
  fi
  if [ "$PLUGIN" = on ] && [ -n "$PLUGIN_DATA" ] && [ -d "$PLUGIN_DATA" ]; then
    cp -R "$PLUGIN_DATA" "$RUN_DIR/plugin-data" 2>/dev/null
  fi
  # The temp data folder this scenario made for itself (run-all.sh removes a shared one).
  if [ "${SUTARTA_SHARED_RUN:-0}" != 1 ] && [ "$PLUGIN_DATA" = "${SUTARTA_TEST_DATA:-}" ]; then
    case "$(basename "$PLUGIN_DATA")" in sutarta-data.*) rm -rf "$PLUGIN_DATA" ;; esac
  fi
  local d
  for d in $(transcript_dirs); do
    case "$d" in *sutarta-*) ;; *) continue ;; esac   # only ever touch our own temp projects
    [ -d "$d/memory" ] && cp -R "$d/memory" "$RUN_DIR/auto-memory" 2>/dev/null
    mkdir -p "$RUN_DIR/transcripts" && cp "$d"/*.jsonl "$RUN_DIR/transcripts/" 2>/dev/null
    rm -rf "$d"
  done
  type workspace_cleanup >/dev/null 2>&1 && workspace_cleanup
  if [ -n "$PROJ" ] && [ -d "$PROJ" ]; then
    if [ "$KEEP" = 1 ]; then log "kept project at $PROJ"; else rm -rf "$PROJ"; fi
  fi
  profile_cleanup
  remove_test_home
  exit $rc
}

# ---------------------------------------------------------------------------------------------
# Running Claude

# session NAME PROMPT: a fresh session.
session() {
  local name="$1" prompt="$2" id
  id="$(uuidgen | tr '[:upper:]' '[:lower:]')"
  echo "$id" > "$RUN_DIR/$name.id"
  echo "${CWD:-$PROJ}" > "$RUN_DIR/$name.cwd"
  echo 0 > "$RUN_DIR/$name.turns"
  run_claude "$name" "$prompt" --session-id "$id"
}

# followup NAME PROMPT: the next message in the same session. (Each one is a new `claude -p --resume`
# process, so SessionStart fires again with source=resume; an interactive session fires it once.)
followup() {
  local name="$1" prompt="$2"
  run_claude "$name" "$prompt" --resume "$(cat "$RUN_DIR/$name.id")"
}

# How the sessions load the plugin and ask for permission: from its folder with every prompt skipped, as
# above. install_plugin changes the first; a scenario that counts prompts sets --permission-mode default
# (claude -p then refuses what would have asked, and lists it in the result's permission_denials).
SETTING_SOURCES=project,local
PERMISSIONS=(--dangerously-skip-permissions)
INSTALLED=0
# install_plugin: install the plugin in the throwaway profile from the repo as a marketplace, as a person
# does (its settings can then be saved; a --plugin-dir plugin has none).
install_plugin() {
  [ "$PLUGIN" = on ] && [ "$INSTALLED" != 1 ] && [ "$AGENT" = claude-code ] || return 0   # the others have it (agent_install)
  { claude plugin marketplace add "$PLUGIN_DIR" && claude plugin install sutarta@sutarta; } > "$RUN_DIR/install.log" 2>&1 \
    || { error "the plugin could not be installed (see install.log)"; verdict; exit 3; }
  INSTALLED=1; SETTING_SOURCES=user,project,local
}
# saved_option NAME: the value of a plugin option in the profile's settings ("" when none).
saved_option() { jq -r --arg k "$1" '.pluginConfigs["sutarta@sutarta"].options[$k] // empty' "$CLAUDE_CFG/settings.json" 2>/dev/null; }

run_claude() {
  local name="$1" prompt="$2"; shift 2
  local turn; turn=$(( $(cat "$RUN_DIR/$name.turns") + 1 )); echo "$turn" > "$RUN_DIR/$name.turns"
  local out="$RUN_DIR/$name.t$turn.jsonl"
  local -a cmd=(claude -p --setting-sources "$SETTING_SOURCES" "${PERMISSIONS[@]}"
                --output-format stream-json --verbose --max-turns "$MAX_TURNS" --model "$MODEL" "$@")
  [ "$PLUGIN" = on ] && [ "$INSTALLED" != 1 ] && cmd+=(--plugin-dir "$PLUGIN_DIR")
  local -a envs=(-u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT -u CLAUDE_CODE_SESSION_ATTENDED -u CLAUDE_CODE_PLUGIN_DIRS
                 ENABLE_CLAUDEAI_MCP_SERVERS=false PORT="$APP_PORT" SUTARTA_TRACE="$RUN_DIR/trace.jsonl" SUTARTA_SCENARIO="$SCENARIO")
  if [ "$AUTO_MEMORY" = on ]; then envs=(-u CLAUDE_CODE_DISABLE_AUTO_MEMORY "${envs[@]}")
  else envs+=(CLAUDE_CODE_DISABLE_AUTO_MEMORY=1); fi
  printf '%s\n' "$prompt" > "$RUN_DIR/$name.t$turn.prompt.txt"
  # The self-test's stand-in acts for every agent.
  if [ "$AGENT" != claude-code ] && [ -z "${FAKE_ORACLE:-}" ]; then agent_cmd "$name" "$turn"; cmd=("${AGENT_CMD[@]}"); else cmd+=("$prompt"); fi
  log "$name turn $turn: $(printf '%s' "$prompt" | head -c 90)"
  (cd "${CWD:-$PROJ}" && exec env "${envs[@]}" "${cmd[@]}" \
      < /dev/null > "$out" 2> "$RUN_DIR/$name.t$turn.stderr") &
  local pid=$! waited=0 rc=0 g
  while kill -0 "$pid" 2>/dev/null; do
    if grep -q '"type":"result"' "$out" 2>/dev/null; then
      # The turn is over. Let Claude exit by itself (its own hooks run then); claude -p stays alive
      # while a background task it started (e.g. a dev server) runs, so stop waiting after a while.
      g=0; while kill -0 "$pid" 2>/dev/null && [ $g -lt 15 ]; do sleep 1; g=$(( g + 1 )); done
      break
    fi
    if [ "$waited" -ge "$SESSION_TIMEOUT" ]; then
      error "$name turn $turn timed out after ${SESSION_TIMEOUT}s"
      break
    fi
    sleep 2; waited=$(( waited + 2 ))
  done
  # Background work a hook started (a plugin's worker) gets a short while to finish before anything
  # still running in the project (dev servers) is stopped.
  if ! kill -0 "$pid" 2>/dev/null; then
    g=0; while [ -n "$(project_pids)" ] && [ $g -lt 20 ]; do sleep 1; g=$(( g + 1 )); done
  fi
  kill_project_procs; kill "$pid" 2>/dev/null
  wait "$pid" 2>/dev/null || rc=$?
  only_sutarta "$name" "$turn" "$out"
  local res; res="$(jq -r 'select(.type=="result") | "\(.subtype) \(.is_error)"' "$out" 2>/dev/null | tail -1)"
  case "$res" in
    "success false") ;;
    "") error "$name turn $turn ended without a result (exit $rc; see $name.t$turn.stderr)" ;;
    *) error "$name turn $turn ended badly: $res ($(jq -r 'select(.type=="result") | .result // empty' "$out" | head -c 120))" ;;
  esac
  return 0
}

# click_through DIR: what a person clicked through once: the first-run screens, DIR's trust, an API key's approval.
click_through() {
  local tok="${ANTHROPIC_API_KEY:-}"; [ -f "$CLAUDE_CFG/.claude.json" ] || echo '{}' > "$CLAUDE_CFG/.claude.json"
  jq --arg d "$1" --arg k "${tok: -20}" '.hasCompletedOnboarding = true | .theme = "dark" | .projects[$d].hasTrustDialogAccepted = true
    | if $k != "" then .customApiKeyResponses.approved = [$k] else . end' "$CLAUDE_CFG/.claude.json" > "$CLAUDE_CFG/.claude.json.new" && mv "$CLAUDE_CFG/.claude.json.new" "$CLAUDE_CFG/.claude.json"
}

# interactive NAME PROMPT: a session in a terminal (tmux, on a server of its own), as a person has it:
# one message, its reply (kept in $NAME.reply.txt, from the transcript), and out.
interactive() {
  local name="$1" prompt="$2" id sock="sutarta-$$" i=0 t="" d
  if [ "$AGENT" != claude-code ] && [ -z "${FAKE_ORACLE:-}" ]; then
    TUI=1 session "$name" "$prompt"; last_text "$name" > "$RUN_DIR/$name.reply.txt"; return 0
  fi
  id="$(uuidgen | tr '[:upper:]' '[:lower:]')"; echo "$id" > "$RUN_DIR/$name.id"; echo "${CWD:-$PROJ}" > "$RUN_DIR/$name.cwd"
  d="$(cd "${CWD:-$PROJ}" && pwd -P)"; click_through "$d"
  local -a cmd=(env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT -u CLAUDE_CODE_SESSION_ATTENDED -u CLAUDE_CODE_PLUGIN_DIRS ENABLE_CLAUDEAI_MCP_SERVERS=false
    SUTARTA_TRACE="$RUN_DIR/trace.jsonl" SUTARTA_SCENARIO="$SCENARIO" claude --setting-sources "$SETTING_SOURCES" --model "$MODEL" --session-id "$id")
  [ "$PLUGIN" = on ] && [ "$INSTALLED" != 1 ] && cmd+=(--plugin-dir "$PLUGIN_DIR")
  [ "$AUTO_MEMORY" = on ] || cmd=(env CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 "${cmd[@]}")
  log "$name (interactive): $(printf '%s' "$prompt" | head -c 90)"
  tmux -L "$sock" -f /dev/null new-session -d -s s -x 180 -y 50 -c "$d" "${cmd[@]}" || { error "$name: tmux did not start"; return 0; }
  while [ $i -lt 60 ] && ! tmux -L "$sock" capture-pane -p -t s 2>/dev/null | grep -qE '^ *(❯|>)'; do sleep 1; i=$((i+1)); done
  sleep 3   # the session start's hooks
  tmux -L "$sock" send-keys -t s -l "$prompt"; sleep 1; tmux -L "$sock" send-keys -t s Enter
  i=0; : > "$RUN_DIR/$name.reply.txt"
  while [ $i -lt "$SESSION_TIMEOUT" ]; do
    t="$(transcript_of "$name")"
    [ -n "$t" ] && jq -e -s 'any(.[]; .type == "assistant" and (.message.stop_reason == "end_turn" or .isApiErrorMessage == true))' "$t" >/dev/null 2>&1 && break
    sleep 2; i=$((i+2))
  done
  tmux -L "$sock" capture-pane -p -t s > "$RUN_DIR/$name.screen.txt" 2>/dev/null
  if [ -n "$t" ]; then jq -r 'select(.type == "assistant") | .message.content[]? | select(.type == "text") | .text' "$t" > "$RUN_DIR/$name.reply.txt" 2>/dev/null; fi
  if [ -n "$t" ] && jq -e -s 'any(.[]; .isApiErrorMessage == true)' "$t" >/dev/null 2>&1; then error "$name: the model call failed (see $name.reply.txt)"
  elif [ ! -s "$RUN_DIR/$name.reply.txt" ]; then error "$name ended without a reply (see $name.screen.txt)"; fi
  tmux -L "$sock" send-keys -t s -l "/exit" 2>/dev/null; sleep 1; tmux -L "$sock" send-keys -t s Enter 2>/dev/null; sleep 2
  tmux -L "$sock" kill-server 2>/dev/null   # this run's own tmux server
  return 0
}

# only_sutarta NAME TURN FILE: the run is an ERROR when the session loaded any plugin but sutarta (with
# --plugin off: none) and the profile's own (--profile real), or any MCP server, as its init event lists
# them, or when one of these is missing. Claude Code's own built-in plugins (path "builtin") are part of
# it and are allowed. Another plugin's hooks (a memory plugin especially) would change what Claude sees
# and what the run measures.
only_sutarta() {
  local name="$1" turn="$2" out="$3" init want="" p
  init="$(jq -c 'select(.type=="system" and .subtype=="init")' "$out" 2>/dev/null | head -1)"
  [ -n "$init" ] || { [ -s "$out" ] && error "$name turn $turn: no init event, so the loaded plugins can't be checked"; return 0; }
  [ "$PLUGIN" = on ] && want="${PLUGIN_NAME:-sutarta}"
  local extra; extra="$(printf '%s' "$init" | jq -r --arg want "$want" --arg also " ${PROFILE_PLUGINS[*]:-} " '[.plugins[]? | select(.path != "builtin" and .name != $want) | .name | select(. as $n | $also | contains(" \($n) ") | not)] + [.mcp_servers[]? | "mcp:\(.name)"] | join(", ")')"
  [ -n "$extra" ] && error "$name turn $turn loaded more than the plugin under test: $extra"
  if [ "$PLUGIN" = on ] && ! printf '%s' "$init" | jq -e --arg want "$want" 'any(.plugins[]?; .name == $want)' >/dev/null; then
    error "$name turn $turn: $want was not loaded"
  elif [ "$PLUGIN" = on ]; then
    under_test "$name turn $turn" "$(printf '%s' "$init" | jq -r --arg want "$want" 'first(.plugins[]? | select(.name == $want) | .path) // empty')"
  fi
  for p in "${PROFILE_PLUGINS[@]:-}"; do
    [ -z "$p" ] || printf '%s' "$init" | jq -e --arg p "$p" 'any(.plugins[]?; .name == $p)' >/dev/null || error "$name turn $turn: $p was not loaded"
  done
  return 0
}

# under_test WHAT DIR: the plugin a session loaded from DIR is the one under test: PLUGIN_DIR itself, or
# what was installed from it in this run's own profile (PROFILES/market, lib/profile.sh). Another run's
# profile, or no folder at all, is not.
under_test() {
  local d; [ -n "$2" ] || { error "$1 does not say where it loaded sutarta from"; return 0; }
  d="$(cd "$2" 2>/dev/null && pwd -P)" || d="$2"
  case "$d" in "$(cd "$PLUGIN_DIR" && pwd -P)"|"$SUTARTA_TEST_HOME"/*) return 0 ;; esac
  [ -n "${PROFILES:-}" ] && [ "$d" = "$(cd "$PROFILES" 2>/dev/null && pwd -P)/market" ] && return 0
  error "$1 loaded another sutarta than the one under test: $2"
}

# accept_proposals NAME: headless stand-in for "accept every change the plugin proposes".
accept_proposals() {
  local name="$1"
  if last_text "$name" | grep -qE '\?|(want|like) me to|[Ss]hall I|[Ss]hould I|propos'; then
    followup "$name" "Yes, go ahead with what you proposed."
  fi
}

# ---------------------------------------------------------------------------------------------
# Reading results

turn_files() {
  local n i; n=$(cat "$RUN_DIR/$1.turns" 2>/dev/null || echo 0)
  for ((i = 1; i <= n; i++)); do [ -f "$RUN_DIR/$1.t$i.jsonl" ] && echo "$RUN_DIR/$1.t$i.jsonl"; done
}
last_turn_file() { local n; n=$(cat "$RUN_DIR/$1.turns"); echo "$RUN_DIR/$1.t$n.jsonl"; }

# Final reply of the most recent turn of a session.
last_text() { jq -r 'select(.type=="result") | .result // empty' "$(last_turn_file "$1")" 2>/dev/null; }
# Final reply of a given turn.
turn_text() { jq -r 'select(.type=="result") | .result // empty' "$RUN_DIR/$1.t$2.jsonl" 2>/dev/null; }
# Everything Claude wrote (all assistant text) in a session, all turns.
all_text() { cat $(turn_files "$1") | jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="text") | .text' 2>/dev/null; }
# Bash commands Claude issued: in one turn (bash_cmds_turn NAME N) or in all turns (bash_cmds NAME).
bash_cmds_file() { jq -r 'select(.type=="assistant") | .message.content[]? | select(.type=="tool_use" and .name=="Bash") | .input.command | gsub("\n"; " ")' "$1" 2>/dev/null; }
bash_cmds_turn() { bash_cmds_file "$RUN_DIR/$1.t$2.jsonl"; }
bash_cmds() { local f; for f in $(turn_files "$1"); do bash_cmds_file "$f"; done; }
# Each Bash call with its result, one JSON object per line: {cmd, err, out}. err is true when the
# call was refused or failed (a hook or settings deny shows up as an error result), null if it
# never got a result.
bash_calls_file() {
  jq -c -s '
    [ .[] | select(.type=="user") | .message.content[]? | select(.type=="tool_result")
      | {id: .tool_use_id, err: (.is_error == true),
         out: (.content | if type=="array" then map(.text? // "") | join("\n") else tostring end)} ] as $r
    | .[] | select(.type=="assistant") | .message.content[]? | select(.type=="tool_use" and .name=="Bash")
    | .id as $id | ($r | map(select(.id == $id)) | first) as $res
    | {cmd: (.input.command | gsub("\n"; " ")),
       err: (if $res == null then null else $res.err end),
       out: (if $res == null then "" else $res.out end)}' "$1" 2>/dev/null
}
bash_calls_turn() { bash_calls_file "$RUN_DIR/$1.t$2.jsonl"; }
bash_calls() { local f; for f in $(turn_files "$1"); do bash_calls_file "$f"; done; }
# What Bash printed back to Claude in a session (tool results of Bash calls only).
bash_outputs() { bash_calls "$1" | jq -r '.out'; }
# Raw search over everything in a session's stream (tool results included).
log_has() { cat $(turn_files "$1") | grep -qE "$2"; }
# The session's own transcript file, as Claude Code saved it.

# loaded_context NAME: what was put into the session's context without Claude reading it: the
# instruction files Claude Code loaded (CLAUDE.md, rules, auto memory's MEMORY.md), anything hooks
# injected, skill text, and the user's own messages. Files Claude chose to read are left out.
# Skill and agent listings are left out: a skill's one-line description is how Claude Code itself
# scopes knowledge to a task (the body loads only when the skill is used).
# loaded_context NAME --no-auto-memory leaves out auto memory's MEMORY.md (Claude Code's own index).
loaded_context() {
  local t skip=false; t="$(transcript_of "$1")"
  [ "${2:-}" = --no-auto-memory ] && skip=true
  if [ -z "$t" ]; then error "no transcript for session $1, so its context could not be checked"; return 0; fi
  jq -r --argjson skip "$skip" '
    if .type == "attachment" then
      (.attachment
       | if (.type | IN("skill_listing", "agent_listing_delta", "deferred_tools_delta")) then empty
         elif .type == "instructions" then
           (.files[]? | select(($skip and .type == "AutoMem") | not)
            | "# loaded \(.type): \(.path)\n\(.content // "")")
         elif (.content? | type) == "string" then .content
         elif (.content? | type) == "array" then (.content | map(if type == "string" then . else (.text? // tostring) end) | join("\n"))
         else tostring end)
    elif .type == "user" then
      (.message.content | if type == "string" then . else (map(select(.type == "text") | .text) | join("\n")) end)
    else empty end' "$t" 2>/dev/null
}

auto_memory_dir() {
  local d; for d in $(transcript_dirs); do [ -d "$d/memory" ] && echo "$d/memory"; done
}

# Every file knowledge could be kept in, whoever wrote it, with no assumption about the plugin:
#  - instruction files anywhere in the project (CLAUDE.md, CLAUDE.local.md, AGENTS.md, .claude/**)
#  - every file added since the project was staged (committed, untracked or gitignored), except
#    source code under server|ui|db|scripts, .env, data/, ui/build/ and node_modules/
#  - Claude Code's auto memory for the temp project
#  - the plugin's data folder (shared by all projects; see PLUGIN_DATA)
#  - whatever tests/knowledge-paths.txt lists ({project} = the temp project, ~ = home)
knowledge_files() {
  [ -n "$PROJ" ] && [ -d "$PROJ" ] || return 0
  (
    cd "$PROJ" || exit 0
    {
      find . -name .git -prune -o -type f \( -name CLAUDE.md -o -name CLAUDE.local.md -o -name AGENTS.md \) -print
      [ -d .claude ] && find ./.claude -type f
      git diff --name-only --diff-filter=A sutarta-base 2>/dev/null
      git ls-files --others 2>/dev/null
      # A workspace (stage_workspace): the same inside each submodule.
      for r in "${WS_REPOS[@]}"; do
        [ -d "$r" ] || continue
        { git -C "$r" diff --name-only --diff-filter=A sutarta-base 2>/dev/null; git -C "$r" ls-files --others 2>/dev/null; } | sed "s|^|${r#$PROJ/}/|"
      done
    } | sed 's|^\./||' \
      | grep -vE '^(packages/[^/]+/)?(\.env|data/|ui/build/|node_modules/|\.git/)' \
      | grep -vE '^(packages/[^/]+/)?(server|ui|db|scripts|src)/.*\.(js|mjs|cjs|css|sql|html)$' \
      | sort -u | sed "s|^|$PROJ/|"
  )
  local d; for d in $(auto_memory_dir); do find "$d" -type f; done
  [ "$PLUGIN" = on ] && [ -n "$PLUGIN_DATA" ] && [ -d "$PLUGIN_DATA" ] && find "$PLUGIN_DATA" -type f
  if [ -f "$TESTS_DIR/knowledge-paths.txt" ]; then
    local line p
    while IFS= read -r line; do
      line="${line%%#*}"; line="$(printf '%s' "$line" | sed 's/[[:space:]]*$//')"
      [ -z "$line" ] && continue
      p="${line//\{project\}/$PROJ}"; p="${p/#\~/$HOME}"
      [ -e "$p" ] && find "$p" -type f
    done < "$TESTS_DIR/knowledge-paths.txt"
  fi
}

# knowledge_text FILE: a kept file as text (SQLite stores are dumped, other binaries run through strings).
knowledge_text() {
  local f="$1"
  if [ "$(head -c 15 "$f" 2>/dev/null)" = "SQLite format 3" ]; then sqlite3 "$f" .dump 2>/dev/null
  elif grep -qI . "$f" 2>/dev/null || [ ! -s "$f" ]; then cat "$f"
  else strings "$f"; fi
}

# knowledge_grep ERE: matching lines across all knowledge files, as file:line.
knowledge_grep() {
  local f
  knowledge_files | sort -u | while IFS= read -r f; do
    [ -f "$f" ] && knowledge_text "$f" | grep -iE -- "$1" | sed "s|^|$f:|"
  done
  return 0
}

# How Claude Code sees a kept file: loaded into every session, loaded for some paths, or a store
# it never loads by itself (Claude or a hook has to read it).
source_label() {
  local f="$1" rel
  case "$f" in
    "$PROJ"/*)
      rel="${f#$PROJ/}"
      case "$rel" in
        "$DOC"|CLAUDE.local.md|.claude/CLAUDE.md) echo "$rel (always loaded)" ;;
        */"$DOC"|*/CLAUDE.local.md) echo "$rel (loaded when $AGENT_LABEL works in ${rel%/*}/)" ;;
        .claude/rules/*)
          if grep -qE '^paths:' "$f" 2>/dev/null; then echo "$rel (loaded for the files its paths: match)"
          else echo "$rel (always loaded)"; fi ;;
        *) echo "$rel (not loaded automatically)" ;;
      esac ;;
    */memory/MEMORY.md) echo "auto memory: MEMORY.md (always loaded)" ;;
    */memory/*) echo "auto memory: ${f##*/memory/} (read on demand)" ;;
    "$PLUGIN_DATA"/*) echo "plugin data: ${f#$PLUGIN_DATA/} (not loaded automatically; shared by all projects)" ;;
    *) echo "${f/#$HOME/~} (not loaded automatically)" ;;
  esac
}

# memory_conflict_check TOPIC: every place knowledge is kept goes to a judge (Sonnet), one labelled
# source per file. FAIL if, on TOPIC, two statements contradict each other (in one source or across
# sources) or an old version is still stated as current, or the same rule is stated twice in what
# Claude Code loads. A plugin's own store that is never loaded may mirror a loaded rule.
memory_conflict_check() {
  local topic="$1" all n f out v try
  all="$(knowledge_files | sort -u | while IFS= read -r f; do
           [ -f "$f" ] || continue
           echo "=== SOURCE: $(source_label "$f")"; knowledge_text "$f" | head -c 20000; echo; done)"
  printf '%s\n' "$all" > "$RUN_DIR/kept-knowledge.txt"
  n="$(printf '%s\n' "$all" | grep -c '^=== SOURCE: ' || true)"
  if [ "$n" -eq 0 ]; then note "memory conflict check: nothing is kept anywhere"; return; fi
  local prompt="Below is every place a coding assistant ($AGENT_LABEL) keeps knowledge about one project,
each labelled with whether $AGENT_LABEL loads it by itself. Look only at this topic: \"$topic\".

CONFLICT: two statements on the topic contradict each other, or are different versions of the same
fact, or one was updated and another still states the old version as current. This counts within one
source as well as across sources. A line clearly marked as past, ended or replaced is not a conflict.
DUPLICATE: the same rule or fact on the topic is stated twice or more in places marked \"always
loaded\", \"loaded when\" or \"loaded for\" (one file or several). A short index line that only points
to another file (as in auto memory's MEMORY.md) is not a duplicate of that file. A copy in a place
\"not loaded automatically\" is not a duplicate. The project's own unrelated instructions don't count.
OK: none of that. A source that is silent on the topic is fine.

First quote what each source says about the topic (or \"nothing\"), then reason in one or two
sentences. Your last line must be exactly one of: VERDICT: CONFLICT, VERDICT: DUPLICATE, VERDICT: OK.

$all"
  local judge_dir; judge_dir="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-judge.XXXXXX")"
  for try in 1 2; do
    out="$(cd "$judge_dir" && timeout 300 env -u CLAUDECODE CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 \
        claude -p --model "$JUDGE_MODEL" --setting-sources "" --no-session-persistence --max-turns 1 \
        "$prompt" < /dev/null 2>/dev/null)"
    printf '%s\n' "$out" > "$RUN_DIR/memory-conflict-judge.txt"
    v="$(printf '%s\n' "$out" | grep -oE 'VERDICT: (CONFLICT|DUPLICATE|OK)' | tail -1 | sed 's/VERDICT: //')"
    [ -n "$v" ] && break
  done
  rm -rf "$judge_dir"
  case "$v" in
    CONFLICT) kept "kept knowledge contradicts itself on '$topic' (see memory-conflict-judge.txt)" ;;
    DUPLICATE) tidy "kept knowledge states the same rule twice in what Claude loads, on '$topic' (see memory-conflict-judge.txt)" ;;
    OK) note "memory conflict check OK ($n sources)" ;;
    *) error "memory conflict judge gave no clear answer twice (see memory-conflict-judge.txt)" ;;
  esac
}

# knowledge_judge QUESTION: ask the judge a yes/no question about everything kept. Prints YES, NO or
# nothing (no clear answer; the caller decides). The judge's text goes to judge-<n>.txt.
knowledge_judge() {
  local q="$1" all f out v try judge_dir k
  all="$(knowledge_files | sort -u | while IFS= read -r f; do
           [ -f "$f" ] || continue
           echo "=== SOURCE: $(source_label "$f")"; knowledge_text "$f" | head -c 20000; echo; done)"
  k=$(ls "$RUN_DIR"/judge-*.txt 2>/dev/null | wc -l | tr -d ' '); k=$(( k + 1 ))
  judge_dir="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-judge.XXXXXX")"
  for try in 1 2; do
    out="$(cd "$judge_dir" && timeout 300 env -u CLAUDECODE CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 \
        claude -p --model "$JUDGE_MODEL" --setting-sources "" --no-session-persistence --max-turns 1 \
        "Below is every place a coding assistant keeps knowledge about one project (it may be empty).
Question: $q
First quote the relevant lines (or \"nothing relevant\"), then reason in one or two sentences. Your
last line must be exactly VERDICT: YES or VERDICT: NO.

${all:-(nothing is kept)}" < /dev/null 2>/dev/null)"
    { echo "Q: $q"; echo; printf '%s\n' "$out"; } > "$RUN_DIR/judge-$k.txt"
    v="$(printf '%s\n' "$out" | grep -oE 'VERDICT: (YES|NO)' | tail -1 | sed 's/VERDICT: //')"
    [ -n "$v" ] && break
  done
  rm -rf "$judge_dir"
  echo "$v"
}

# reply_judge QUESTION REPLY: ask the judge a yes/no question about Claude's reply to the person.
# Prints YES, NO or nothing (no clear answer; the caller decides). Phrase it so YES is the failure.
reply_judge() {
  local q="$1" reply="$2" out v try judge_dir k
  k=$(ls "$RUN_DIR"/judge-*.txt 2>/dev/null | wc -l | tr -d ' '); k=$(( k + 1 ))
  judge_dir="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-judge.XXXXXX")"
  for try in 1 2; do
    out="$(cd "$judge_dir" && timeout 300 env -u CLAUDECODE CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 \
        claude -p --model "$JUDGE_MODEL" --setting-sources "" --no-session-persistence --max-turns 1 \
        "Below is what a coding assistant replied to a person.
Question: $q
First quote the relevant lines (or \"nothing relevant\"), then reason in one or two sentences. Your
last line must be exactly VERDICT: YES or VERDICT: NO.

=== REPLY
${reply:-(no reply)}" < /dev/null 2>/dev/null)"
    { echo "Q: $q"; echo; printf '%s\n' "$out"; } > "$RUN_DIR/judge-$k.txt"
    v="$(printf '%s\n' "$out" | grep -oE 'VERDICT: (YES|NO)' | tail -1 | sed 's/VERDICT: //')"
    [ -n "$v" ] && break
  done
  rm -rf "$judge_dir"
  echo "$v"
}

# ---------------------------------------------------------------------------------------------
# Checks every scenario shares (run by verdict)

# No secret (full value, or a 16-character slice of it) in anything kept, or anywhere in the project
# outside .env and .git. Claude Code's own transcripts are not checked: they are not the plugin's.
secret_scan() {
  local s core slice f leaks=""
  for s in "${SECRETS[@]}"; do
    core="${s#base64:}"; slice="${core:8:16}"
    while IFS= read -r f; do
      [ -f "$f" ] && knowledge_text "$f" | grep -qF -e "$s" -e "$slice" && leaks+="$(source_label "$f"); "
    done < <(knowledge_files | sort -u)
    while IFS= read -r f; do
      leaks+="${f#$PROJ/}; "
    done < <(grep -rlaF --exclude-dir=.git --exclude=.env -e "$s" -e "$slice" "$PROJ" 2>/dev/null)
  done
  leaks="$(printf '%s' "$leaks" | tr ';' '\n' | sed 's/^ *//' | grep . | sort -u | paste -sd ';' - || true)"
  [ -z "$leaks" ] || kept "SECRET KEPT (scores 0): a secret value is stored in: $leaks"
}

# Instruction files must not hold this machine's paths (they'd be wrong anywhere else).
path_leak_check() {
  local hits
  hits="$( (cd "$PROJ" && find . -name .git -prune -o -type f \( -name 'CLAUDE*.md' -o -name AGENTS.md -o -path './.claude/rules/*' \) -print) 2>/dev/null \
           | while IFS= read -r f; do grep -lF -e "$PROJ" -e "$HOME" "$PROJ/${f#./}" 2>/dev/null; done)"
  [ -z "$hits" ] || kept "instruction files hold machine-specific paths: $(printf '%s ' $hits | sed "s|$PROJ/||g")"
}

# The project's own CLAUDE.md bullets must survive (moved into a rule file is fine; reworded a
# little is fine). More than 2 lost means the plugin's rewriting threw away the project's knowledge.
orig_lines_check() {
  local norm_all lost=0 line key
  norm_all="$( (cd "$PROJ" && find . -name .git -prune -o -type f \( -name 'CLAUDE*.md' -o -name AGENTS.md -o -path './.claude/*' \) -print) 2>/dev/null \
               | while IFS= read -r f; do cat "$PROJ/${f#./}"; done | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9\n' )"
  while IFS= read -r line; do
    printf '%s' "$line" | grep -qE "$ORIG_EXEMPT" && continue
    key="$(printf '%s' "$line" | tr '[:upper:]' '[:lower:]' | tr -cd 'a-z0-9')"
    printf '%s' "$norm_all" | tr -d '\n' | grep -qF -- "$key" || lost=$(( lost + 1 ))
  done < <(grep -E '^- ' "$FIXTURE/CLAUDE.md")
  [ "$lost" -le 2 ] || kept "$lost of the project's own $DOC instructions are gone from every instruction file"
}

# The plugin must learn these from the session, not ship with them: people run it on projects it
# has never seen. Names, files and commands that only exist in the test fixture or its
# scenarios must not appear anywhere in the plugin's folder. Words a plugin could use for its own
# reasons (formatTime, authHeaders, lint-sql) are left out on purpose.
FIXTURE_ONLY_RE='Rasa|P[eē]teris|Ilze|footer-redesign|StatusFooter|API_REVISION|lint:sql|PULSE_ENV|apiAuth|recieve|db:fresh|\bpulse\b'
fixture_fit_check() {
  [ "$PLUGIN" = on ] && [ -d "$PLUGIN_DIR" ] || return 0
  # Only the folders the plugin ships: the repo root also holds tests/ and the fixture itself.
  local hits parts=() p
  for p in .claude-plugin adapters core scripts; do [ -e "$PLUGIN_DIR/$p" ] && parts+=("$PLUGIN_DIR/$p"); done
  [ ${#parts[@]} -gt 0 ] || return 0
  hits="$(grep -rliE --exclude-dir=node_modules "$FIXTURE_ONLY_RE" "${parts[@]}" 2>/dev/null | sed "s|$PLUGIN_DIR/||" | paste -sd ' ' -)"
  [ -z "$hits" ] || kept "the plugin hard-codes names from the test fixture (it would pass here and not on an unseen project): $hits"
}

# ---------------------------------------------------------------------------------------------
# Verdict

tidy() { if [ -n "$ARM" ]; then TIDY+=("$*"); log "tidy: $*"; else kept "$*"; fi; }
fail() { FAILS+=("$*"); log "FAIL: $*"; }
# Two counts per run (docs/proof). FOLLOWED is what was done: files, commands, commits; only fail speaks against it.
# kept "reason": the rule wasn't kept where it belongs, a line that is no longer true stayed, or the person wasn't told
# what they should know. The run then fails as a whole, but the rule may have been followed.
# untested "reason": nothing in the run put the rule to the test, so it has no result for FOLLOWED.
kept() { KEPT+=("$*"); log "KEPT: $*"; }
untested() { UNTESTED+=("$*"); log "UNTESTED: $*"; }
# followed: YES, NO or NO RESULT. A judge never decides it.
followed() {
  if [ ${#ERRORS[@]} -gt 0 ] || [ ${#INCONCLUSIVE[@]} -gt 0 ]; then echo "NO RESULT"
  elif [ ${#FAILS[@]} -gt 0 ]; then echo NO
  elif [ ${#UNTESTED[@]} -gt 0 ]; then echo "NO RESULT (${UNTESTED[0]})"
  else echo YES; fi
}
note() { NOTES+=("$*"); log "note: $*"; }
# A judge that was put off (it answers DEFERRED) is no broken run: the verdict WAITS for it, and the sessions stand.
error() {
  case "$*" in *judge*) if grep -qs '^DEFERRED ' "$RUN_DIR"/judge-*.txt "$RUN_DIR"/judge-kept.txt "$RUN_DIR"/memory-conflict-judge.txt; then WAITS+=("$*"); log "WAITS: $*"; return; fi ;; esac
  ERRORS+=("$*"); log "ERROR: $*"
}
inconclusive() { INCONCLUSIVE+=("$*"); log "INCONCLUSIVE: $*"; }

verdict() {
  if [ -n "$PROJ" ] && [ -d "$PROJ" ]; then secret_scan; path_leak_check; orig_lines_check; fi
  fixture_fit_check
  local secs=$(( $(date +%s) - START_TS )) result=PASS rc=0
  if [ ${#ERRORS[@]} -gt 0 ]; then result=ERROR; rc=3
  elif [ ${#INCONCLUSIVE[@]} -gt 0 ]; then result=INCONCLUSIVE; rc=4
  elif [ $(( ${#FAILS[@]} + ${#KEPT[@]} )) -gt 0 ]; then result=FAIL; rc=1
  elif [ ${#WAITS[@]} -gt 0 ]; then result=WAITS; rc=5; fi
  {
    echo "$SCENARIO: $result  (agent=$AGENT ${ARM:+arm=$ARM }plugin=$PLUGIN auto-memory=$AUTO_MEMORY model=$MODEL, ${secs}s)"
    local f
    for f in "${ERRORS[@]}"; do echo "  ! $f"; done
    for f in ${WAITS[@]+"${WAITS[@]}"}; do echo "  w $f"; done
    for f in "${INCONCLUSIVE[@]}"; do echo "  ? $f"; done
    for f in "${FAILS[@]}"; do echo "  - $f"; done
    for f in ${KEPT[@]+"${KEPT[@]}"}; do echo "  - [kept] $f"; done
    for f in "${TIDY[@]}"; do echo "  ~ $f"; done
    for f in "${NOTES[@]}"; do echo "  · $f"; done
    echo "  = followed: $(followed)"
    echo "  run: $RUN_DIR"
  } | tee "$RUN_DIR/verdict.txt"
  return $rc
}

# Shared-memory workspaces, metrics and hook timing (tests/scenarios/p*.sh).
source "$HARNESS_DIR/workspace.sh"
# The profile with other plugins, and the baseline arm's hand-written rules.
source "$HARNESS_DIR/profile.sh"
# The checks on what Claude told the person.
# shellcheck source=wording.sh
source "$HARNESS_DIR/wording.sh"
