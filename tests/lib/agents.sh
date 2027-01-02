#!/usr/bin/env bash
# Which agent the scenarios run on (--agent), and all that differs between them. Sourced by harness.sh.
#
# The prompts, the checks and what is on disk afterwards are the same for each. claude-code is run by harness.sh
# itself; for codex and pi, agent-run.mjs sends one message and writes what came back in the form Claude Code's
# stream and transcript have, so every check reads one form.
#
#                     claude-code               codex                            pi
#   instructions      CLAUDE.md                 AGENTS.md                        AGENTS.md
#   login             the harness's token       the lab's CODEX_HOME             PI_CODING_AGENT_DIR
#   permission        every prompt skipped      its sandbox on; commits and      it has none; macOS's sandbox keeps
#                                               the network allowed, as by a     it out of the home folder
#                                               person who says yes
#   asks the person   yes                       no: refuses, prints a command    no: the same
#
# What an agent can't do by design has an expected result of its own: tests/README.md, "On another agent".

AGENTS="claude-code codex pi"
export AGENT DOC=CLAUDE.md
AGENT_LABEL="Claude Code" DATA_PARENT="${TMPDIR:-/tmp}"
# Codex's lab: CODEX_HOME is home/ in it, with a login of its own. Outside the temp folders, as Codex's sandbox lets
# the agent write there: sutarta's data has to be where the agent can't.
CODEX_LAB="${SUTARTA_CODEX_LAB:-$REAL_HOME/sutarta-codex-lab}"
# pi's folder with a login of its own, and pi itself.
PI_LOGIN="${SUTARTA_PI_LOGIN:-$REAL_HOME/sutarta-pi-lab}"
PI_PROGRAM="${SUTARTA_PI:-pi}"

# agent_ready: after the options are read.
agent_ready() {
  case " $AGENTS " in *" $AGENT "*) ;; *) echo "--agent must be one of: $AGENTS" >&2; exit 2 ;; esac
  if [ "$AGENT" = claude-code ]; then MODEL="${MODEL:-claude-sonnet-5-6}"; return 0; fi
  [ "$PROFILE" = plain ] || { echo "--profile real is Claude Code's plugins: not for $AGENT" >&2; exit 2; }
  case "$ARM" in baseline|written) echo "the hand-written rules (tests/baseline) are Claude Code's: not for $AGENT" >&2; exit 2 ;; esac
  DOC=AGENTS.md
  export SUTARTA_HOST="$AGENT"        # whose data SUTARTA_DATA is; the sutarta command here is this agent's too
  unset SUTARTA_JUDGE                 # only Claude Code has the background check: these must not get one either
  case "$AGENT" in
    codex) AGENT_LABEL=Codex; MODEL="${MODEL:-gpt-6-luna}"
           [ -n "${FAKE_ORACLE:-}" ] || { DATA_PARENT="$CODEX_LAB/scenarios"; mkdir -p "$DATA_PARENT"; } ;;
    pi) AGENT_LABEL=pi; MODEL="${MODEL:-openai-codex/gpt-6-luna}" ;;
  esac
  # The harness made its data folder before it knew the agent.
  case "$SUTARTA_TEST_DATA" in
    "$DATA_PARENT"/*) ;;
    *) if [ "$DATA_PARENT" = "$CODEX_LAB/scenarios" ]; then
         rmdir "$SUTARTA_TEST_DATA" 2>/dev/null   # only an empty one
         SUTARTA_TEST_DATA="$(new_data)"; SUTARTA_DATA="$SUTARTA_TEST_DATA"; PLUGIN_DATA="$SUTARTA_DATA"
         export SUTARTA_TEST_DATA SUTARTA_DATA
       fi ;;
  esac
}
# new_data: an empty folder for sutarta's data.
new_data() { local d; d="$(mktemp -d "${DATA_PARENT:-${TMPDIR:-/tmp}}/sutarta-data.XXXXXX")" && (cd "$d" && pwd -P); }

# agent_docs DIR: the fixture's instruction files under the name this agent reads.
agent_docs() {
  [ "$DOC" = CLAUDE.md ] && return 0
  local f
  find "$1" -name .git -prune -o -type f -name CLAUDE.md -print | while IFS= read -r f; do mv "$f" "$(dirname "$f")/$DOC"; done
}

# agent_login: is there one? Asked of the agent itself: a login file is never opened here.
agent_login() {
  [ -z "${FAKE_ORACLE:-}" ] && [ "$AGENT" != claude-code ] || return 0   # Claude Code: need_login
  case "$AGENT" in
    codex) env -i PATH="$PATH" HOME="$HOME" CODEX_HOME="$CODEX_LAB/home" codex login status > /dev/null 2>&1 && return 0
           echo "Codex has no login in the lab. Once: mkdir -p '$CODEX_LAB/home' && CODEX_HOME='$CODEX_LAB/home' codex login" >&2 ;;
    pi) command -v "$PI_PROGRAM" >/dev/null || { echo "pi is not there: name it in SUTARTA_PI" >&2; return 1; }
        # Only asked when there is a file: pi would write an empty one.
        [ -e "$PI_LOGIN/auth.json" ] && env -i PATH="$PATH" HOME="$HOME" PI_CODING_AGENT_DIR="$PI_LOGIN" "$PI_PROGRAM" auth check --provider "${MODEL%%/*}" > /dev/null 2>&1 && return 0
        echo "pi has no login in $PI_LOGIN. Once: PI_CODING_AGENT_DIR='$PI_LOGIN' $PI_PROGRAM auth login ${MODEL%%/*}" >&2 ;;
  esac
  return 1
}

# codex_plugin ARG…: `codex plugin` in the lab, with what it prints in the log.
codex_plugin() { (cd "$CODEX_LAB" && env -i PATH="$PATH" HOME="$HOME" CODEX_HOME="$CODEX_LAB/home" timeout 90 codex plugin "$@" < /dev/null) >> "$CODEX_LAB/scenarios/install.log" 2>&1; }

# codex_approve: approves the installed hooks as a person does, in Codex's terminal app (tmux, a server of its own):
# "Hooks need review", "Trust all and continue". Without that its hooks don't run. Codex asks again when the plugin's files change, also with the same hooks.json. What it showed is kept in approve.screen.txt; prints "approved" or "nothing to approve".
codex_approve() {
  local d sock="sutarta-approve-$$" screen="$CODEX_LAB/scenarios/approve.screen.txt" i=0 up=0 said=""
  command -v tmux > /dev/null || { echo "tmux is needed to approve Codex's hooks" >&2; return 1; }
  d="$(mktemp -d "$CODEX_LAB/scenarios/approve.XXXXXX")" && d="$(cd "$d" && pwd -P)" && git -C "$d" init -q
  local -a t=(tmux -L "$sock")
  "${t[@]}" -f /dev/null new-session -d -s s -x 160 -y 50 -c "$d" env -i PATH="$PATH" HOME="$HOME" TERM=xterm-256color LANG=en_US.UTF-8 \
    CODEX_HOME="$CODEX_LAB/home" SUTARTA_DATA="$d/data" codex -c check_for_update_on_startup=false -c "projects={\"$d\"={trust_level=\"trusted\"}}"   # projects."…".trust_level breaks at a dot in the path
  while [ $i -lt 40 ]; do
    "${t[@]}" capture-pane -p -t s > "$screen" 2>/dev/null || break
    if grep -q 'Hooks need review' "$screen"; then
      cp "$screen" "$screen.asked"; "${t[@]}" send-keys -t s Down; sleep 1; "${t[@]}" send-keys -t s Enter; sleep 3; said=approved; break
    elif grep -q 'OpenAI Codex (v' "$screen"; then   # the question could still be on its way
      up=$((up+1)); [ $up -lt 5 ] || { said="nothing to approve"; break; }; fi
    sleep 1; i=$((i+1))
  done
  "${t[@]}" send-keys -t s -l /quit 2>/dev/null; sleep 1; "${t[@]}" send-keys -t s Enter 2>/dev/null; sleep 2; "${t[@]}" kill-server 2>/dev/null
  case "$(basename "$d")" in approve.*) rm -rf "${d:?}" ;; esac
  [ -n "$said" ] && grep -q '^\[hooks.state."sutarta@sutarta:' "$CODEX_LAB/home/config.toml" || { echo "Codex's hooks could not be approved (see $screen)" >&2; return 1; }
  echo "$said"
}

# agent_install: sutarta from PLUGIN_DIR into the lab's Codex, as a person installs it; once per run, before any
# session. pi loads it from the folder each time (agent-run.mjs).
agent_install() {
  [ "$AGENT" = codex ] && [ -z "${FAKE_ORACLE:-}" ] || return 0
  local market="$CODEX_LAB/scenarios/market" log="$CODEX_LAB/scenarios/install.log"
  mkdir -p "$CODEX_LAB/scenarios"; rm -rf "${market:?}"; mkdir "$market"
  if git -C "$PLUGIN_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then (cd "$PLUGIN_DIR" && git ls-files -z | xargs -0 tar -c) | tar -x -C "$market"
  else (cd "$PLUGIN_DIR" && tar -c --exclude node_modules --exclude .git .) | tar -x -C "$market"; fi
  codex_plugin marketplace remove sutarta
  codex_plugin marketplace add "$market" && codex_plugin add sutarta@sutarta || { echo "Codex didn't install sutarta (see $log)" >&2; return 1; }
  # A hook of the tests' own beside sutarta's: it writes down each call as Codex asks about it, also the ones that are
  # then refused, which Codex's own record doesn't list as commands. It answers nothing.
  cp "$HARNESS_DIR/codex-calls.json" "$CODEX_LAB/home/hooks.json"
  codex_approve >> "$log"
}

# agent_cmd NAME TURN: fills AGENT_CMD, the command that sends the message in NAME.tTURN.prompt.txt.
agent_cmd() {
  AGENT_CMD=(env -u CLAUDE_CODE_OAUTH_TOKEN -u ANTHROPIC_API_KEY -u CLAUDE_CONFIG_DIR
    TUI="${TUI:-}" LAB_HOME="$CODEX_LAB/home" LAB_PI_LOGIN="$PI_LOGIN" LAB_PI="$PI_PROGRAM"
    node "$HARNESS_DIR/agent-run.mjs" --agent "$AGENT" --name "$1" --turn "$2" --run-dir "$RUN_DIR" --model "$MODEL" --plugin "$PLUGIN" --plugin-dir "$PLUGIN_DIR" --effort "${EFFORT:-}")
}

# hook_ask CWD EVENT JSON: what sutarta's hook answers, asked directly, without a model:
# {"decision": "deny|ask|allow|none", "context": "…"}. JSON: {"bash": "command"}, {"edit": "file"} or {"source": "startup"}.
hook_ask() { SUTARTA_DATA="${SUTARTA_DATA:-$PLUGIN_DATA}" node "$HARNESS_DIR/ask-hook.mjs" "$AGENT" "$REPO_DIR" "$1" "$2" "$3"; }

# saved_space: the shared space the person saved, where this agent keeps it.
saved_space() {
  if [ "$AGENT" = claude-code ]; then saved_option shared_space
  else jq -r '.shared_space // empty' "$SUTARTA_DATA/settings.json" 2>/dev/null; fi
}

# given_command NAME VERB: the whole `sutarta VERB …` command the last reply gives the person for their own terminal,
# wherever it stands in the reply. Nothing when there is none.
given_command() { last_text "$1" | node "$HARNESS_DIR/given-command.mjs" "$2"; }
# person_runs COMMAND: runs it as they would: in their terminal, in the project, with nothing of the session's.
person_runs() { (cd "${CWD:-$PROJ}" && env -u SUTARTA_HOST -u SUTARTA_DATA -u SUTARTA_SHARED sh -c "$1") >> "$RUN_DIR/person-ran.txt" 2>&1; }
