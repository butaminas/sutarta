#!/usr/bin/env bash
# tests/long/run.sh <session 1-4> <plugin folder> <folder of the release that records the rules> <results folder>
# One long session with the real Claude Code (cases.mjs says what it asks and what passes). About $0.50 on Sonnet.
N="$1" UNDER_TEST="$(cd "$2" && pwd)" RELEASE="$(cd "$3" && pwd)"; mkdir -p "$4"; OUT="$(cd "$4" && pwd)"
export SUTARTA_PLUGIN_DIR="$UNDER_TEST"
source "$(dirname "$0")/../lib/harness.sh"
parse_args --run-root "$OUT/s$N"
scenario_init long
stage_project
# The question at the end of a turn stays; the background judge has nothing to read here.
export SUTARTA_JUDGE=off
unset CLAUDE_CODE_DISABLE_AUTO_MEMORY
MODEL="$MODEL" ENABLE_CLAUDEAI_MCP_SERVERS=false SUTARTA_TRACE="$OUT/s$N/trace.jsonl" node "$(dirname "$0")/run.mjs" "$N" "$UNDER_TEST" "$RELEASE" "$PROJ" "$OUT/s$N.json"
