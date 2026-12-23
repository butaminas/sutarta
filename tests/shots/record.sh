#!/usr/bin/env bash
# Records the README screenshots from real Claude Code sessions (claude-sonnet-5-6) in demo repos, into
# assets/readme/. Costs a few dollars of model use; run it when what Claude says has changed.
#
#   tests/shots/record.sh              every shot, in one throwaway HOME
#   tests/shots/record.sh --keep       and leave that HOME for a look (its path is printed)
#   tests/shots/record.sh --render DIR only render the captures kept in DIR/cap again
#   SHOTS_GROUPS='space' tests/shots/record.sh   only some (webshop, shop, space)
#   tests/shots/record.sh --smoke      one session and one shell-mode command, to check the set-up
#
# Like the scenario runs: HOME and Claude Code's config folder are a new temp folder, the plugin is this
# checkout (installed from it as a local marketplace), the token comes from the Keychain item sutarta-test-token and is never
# written down. Each session runs in tmux, 100 columns wide; its screen (with colours) is kept, cut to
# the part that matters by render.mjs, and photographed by agent-browser at 2x.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/../.." && pwd -P)"
source "$REPO/tests/lib/clean-env.sh"
OUT="${SHOTS_OUT:-$REPO/assets/readme}"
KEEP=0 RENDER_ONLY="" SMOKE=0
while [ $# -gt 0 ]; do case "$1" in --keep) KEEP=1; shift ;; --render) RENDER_ONLY="$2"; shift 2 ;; --smoke) SMOKE=1; KEEP=1; shift ;; *) echo "unknown: $1" >&2; exit 2 ;; esac; done

say() { printf '%s %s\n' "$(date +%H:%M:%S)" "$*"; }

# ------------------------------------------------------------------------------------------------
# Rendering: a capture -> HTML -> PNG under ~300 KB.
shot() { # NAME CAPTURE TITLE [render.mjs options]
  local name="$1" cap="$2" title="$3"; shift 3
  [ -f "$BASE/cap/$cap.ansi" ] || return 0   # not recorded this time (SHOTS_GROUPS)
  local html="$BASE/html/$name.html" png="$OUT/$name.png"
  mkdir -p "$BASE/html"
  node "$REPO/tests/shots/render.mjs" "$BASE/cap/$cap.ansi" "$html" --title "$title" "$@" || { say "FAILED to render $name"; return 1; }
  HOME="${REAL_HOME:-$HOME}" agent-browser batch --bail "set viewport 1000 900 2" "open 'file://$html'" "wait 500" "screenshot '#w' '$png'" >/dev/null || { say "FAILED to photograph $name"; return 1; }
  if [ "$(stat -f%z "$png" 2>/dev/null || stat -c%s "$png")" -gt 300000 ]; then magick "$png" -colors 96 "PNG8:$png"; fi
  say "shot $name: $(magick identify -format '%wx%h' "$png") $(( $(stat -f%z "$png" 2>/dev/null || stat -c%s "$png") / 1024 )) KB"
}

if [ -n "$RENDER_ONLY" ]; then BASE="$RENDER_ONLY"; source "$REPO/tests/shots/shots.sh"; render_all; exit; fi

# ------------------------------------------------------------------------------------------------
# A throwaway HOME, logged in with the test token.
REAL_HOME="$HOME"
BASE="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-shots.XXXXXX")"; BASE="$(cd "$BASE" && pwd -P)"
[ "$KEEP" = 1 ] && say "HOME for this run: $BASE/home" || trap 'rm -rf "${BASE:?}"' EXIT
export HOME="$BASE/home" CLAUDE_CONFIG_DIR="$BASE/home/.claude" DISABLE_AUTOUPDATER=1
mkdir -p "$CLAUDE_CONFIG_DIR" "$BASE/cap"
t="$(HOME="$REAL_HOME" security find-generic-password -s sutarta-test-token -w 2>/dev/null)"
case "$t" in
  sk-ant-oat*) export CLAUDE_CODE_OAUTH_TOKEN="$t"; tv=CLAUDE_CODE_OAUTH_TOKEN ;;
  sk-ant-*) export ANTHROPIC_API_KEY="$t"; tv=ANTHROPIC_API_KEY ;;
  *) echo "No token in the Keychain item sutarta-test-token." >&2; exit 2 ;;
esac
unset t
# The background judge, as in tests/lib/harness.sh: Claude Code keeps an environment token from hooks.
source <(sed -n '/^judge_from_keychain()/,/^}/p' "$REPO/tests/lib/harness.sh"); judge_from_keychain "$tv"
git config --global user.name Ana; git config --global user.email ana@example.invalid
git config --global init.defaultBranch main; git config --global advice.detachedHead false
echo '{"permissions":{"allow":["Bash","Edit","Write","Read","Glob","Grep"],"defaultMode":"acceptEdits"}}' > "$CLAUDE_CONFIG_DIR/settings.json"
# Installed as a person installs it (from this checkout as a local marketplace), so the options can be saved.
( cd "$BASE" && claude plugin marketplace add "$REPO" >/dev/null && claude plugin install sutarta@sutarta >/dev/null ) || { echo "plugin install failed" >&2; exit 2; }

# trust DIR: the first-run screens and the folder's trust, as a person clicked through them once.
trust() {
  local d tok="${ANTHROPIC_API_KEY:-}"; d="$(cd "$1" && pwd -P)"
  [ -f "$CLAUDE_CONFIG_DIR/.claude.json" ] || echo '{}' > "$CLAUDE_CONFIG_DIR/.claude.json"
  jq --arg d "$d" --arg k "${tok: -20}" '.hasCompletedOnboarding = true | .theme = "dark" | .projects[$d].hasTrustDialogAccepted = true
    | if $k != "" then .customApiKeyResponses.approved = [$k] else . end' "$CLAUDE_CONFIG_DIR/.claude.json" > "$CLAUDE_CONFIG_DIR/.claude.json.new" \
    && mv "$CLAUDE_CONFIG_DIR/.claude.json.new" "$CLAUDE_CONFIG_DIR/.claude.json"
}

# settled SOCK ID: the session's turn is over (stop hooks included) and the screen has stopped changing.
settled() {
  local sock="$1" id="$2" t a b
  t="$(find "$CLAUDE_CONFIG_DIR/projects" -name "$id.jsonl" 2>/dev/null | head -1)"
  [ -n "$t" ] || return 1
  jq -e -s 'map(select(.type == "assistant")) | last | .message.stop_reason == "end_turn"' "$t" >/dev/null 2>&1 || return 1
  a="$(tmux -L "$sock" capture-pane -p -t s)"; sleep 6; b="$(tmux -L "$sock" capture-pane -p -t s)"
  [ "$a" = "$b" ] && ! grep -qiE 'esc to interrupt|running stop hook' <<< "$b"
}

# session NAME DIR PROMPT...: one interactive session; each prompt after the last is settled. A prompt
# starting with ! is Claude Code's shell mode: it gets a fixed wait. The screen is kept as cap/NAME.ansi.
session() {
  local name="$1" dir="$2"; shift 2
  local sock="shots-$$-$name" id i p
  id="$(uuidgen | tr '[:upper:]' '[:lower:]')"; trust "$dir"
  tmux -L "$sock" -f /dev/null new-session -d -s s -x 100 -y 150 -c "$dir" \
    env -u CLAUDECODE -u CLAUDE_CODE_ENTRYPOINT ENABLE_CLAUDEAI_MCP_SERVERS=false \
    claude --model claude-sonnet-5-6 --session-id "$id"
  i=0; while [ $i -lt 60 ] && ! tmux -L "$sock" capture-pane -p -t s | grep -qE '^ *(❯|>)'; do sleep 1; i=$((i+1)); done
  sleep 3
  for p in "$@"; do
    say "$name: $(printf '%s' "$p" | head -c 80)"
    tmux -L "$sock" send-keys -t s -l "$p"; sleep 1; tmux -L "$sock" send-keys -t s Enter
    if [ "${p:0:1}" = '!' ]; then sleep 8; continue; fi
    sleep 10; i=0
    while [ $i -lt 300 ] && ! settled "$sock" "$id"; do sleep 2; i=$((i+8)); done
    [ $i -lt 300 ] || say "$name: no settled turn after 300 s"
  done
  tmux -L "$sock" capture-pane -e -p -J -S -3000 -t s > "$BASE/cap/$name.ansi"
  tmux -L "$sock" send-keys -t s -l "/exit"; sleep 1; tmux -L "$sock" send-keys -t s Enter; sleep 2
  tmux -L "$sock" kill-server 2>/dev/null
  return 0
}

# terminal NAME DIR COMMAND...: a plain shell, as a person would type in it; kept as cap/NAME.ansi.
terminal() {
  local name="$1" dir="$2"; shift 2
  local sock="shots-$$-$name" c
  tmux -L "$sock" -f /dev/null new-session -d -s s -x 100 -y 80 -c "$dir" \
    env -i HOME="$HOME" PATH="$PATH" TERM=xterm-256color LANG=en_US.UTF-8 PS1='$ ' bash --norc --noprofile
  sleep 1
  for c in "$@"; do tmux -L "$sock" send-keys -t s -l "$c"; tmux -L "$sock" send-keys -t s Enter; sleep 4; done
  tmux -L "$sock" capture-pane -e -p -S -3000 -t s > "$BASE/cap/$name.ansi"
  tmux -L "$sock" kill-server 2>/dev/null
}

source "$REPO/tests/shots/shots.sh"
if [ "$SMOKE" = 1 ]; then OUT="$BASE/png"; mkdir -p "$OUT"; make_repos; session first "$HOME/webshop" "What does this repo do? Two sentences."
  session why "$HOME/webshop" "!sutarta why ui/footer.html"; render_all 2>&1 | grep -E 'first-session|sutarta-why'; exit; fi
record_all
render_all
say "done. Captures: $BASE/cap"
