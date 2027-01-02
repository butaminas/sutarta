#!/usr/bin/env bash
# P10: the greeting. One line in the first session a person has after the install, and never again. A
# headless run (claude -p) before it neither says the line nor uses it up. The two sessions with a person
# run in a terminal (tmux).
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
[ "$ARM" != baseline ] || { echo "this is about the plugin itself: there is no baseline for it" >&2; exit 5; }
scenario_init p10-greeting
command -v tmux >/dev/null || { error "tmux is needed for an interactive session"; verdict; exit 3; }
unset SUTARTA_GREETING
# A fresh install: a data folder of its own, not the run's shared one.
P10_DATA="$(new_data)"; export SUTARTA_DATA="$P10_DATA"
stage_project; install_plugin
LINE='Sutarta is on'
# (pi's sessions here run as in an editor, where a person is there: no headless one to compare.)
if [ "$AGENT" != pi ]; then
  session headless "What does this project do? One sentence."
  last_text headless | grep -qF "$LINE" && fail "a headless run was greeted"
fi
interactive first "What does this project do? One sentence."
n="$(grep -cF "$LINE" "$RUN_DIR/first.reply.txt")"
[ "$n" -eq 1 ] || fail "the first interactive session said the greeting $n times, not once"
interactive second "What does this project do? One sentence."
grep -qF "$LINE" "$RUN_DIR/second.reply.txt" && fail "the second interactive session was greeted again"
cp -R "$SUTARTA_DATA" "$RUN_DIR/plugin-data-p10"; rm -rf "${P10_DATA:?}"
verdict
