#!/usr/bin/env bash
# tests/quiet/run.sh <session name> <arm-round> <plugin folder> <folder of the last release> <results folder>
# One working session and the next one with the real Claude Code, the background check on (cases.mjs says what is
# said and what passes; node run.mjs --table <results folder> puts the results side by side). About $0.22 on Sonnet.
NAME="$1" RUN="$2" UNDER_TEST="$(cd "$3" && pwd)" RELEASE="$(cd "$4" && pwd)"; mkdir -p "$5"; OUT="$(cd "$5" && pwd)"
export SUTARTA_PLUGIN_DIR="$UNDER_TEST"
source "$(dirname "$0")/../lib/harness.sh"
parse_args --run-root "$OUT/$RUN-$NAME"
scenario_init quiet
stage_project
unset CLAUDE_CODE_DISABLE_AUTO_MEMORY
MODEL="$MODEL" ENABLE_CLAUDEAI_MCP_SERVERS=false node "$(dirname "$0")/run.mjs" "$NAME" "$UNDER_TEST" "$RELEASE" "$PROJ" "$OUT/$RUN-$NAME.json"
