#!/usr/bin/env bash
# Runs the plugin's own sutarta command for a project copy, with the data folder try.sh's sessions use,
# the way Claude runs it in a session. For checking the plugin without a model in between:
#   tests/manual/sutarta.sh myapp list --all
#   tests/manual/sutarta.sh myapp remember --kind hold --text "…" --who me --why none --until "end of today"
set -euo pipefail
. "$(dirname "$0")/lib.sh"
p=$(project "${1:-}") || exit 2
shift
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
export SUTARTA_PROJECT_ROOT="$p" CLAUDE_PLUGIN_ROOT="$repo"
export CLAUDE_PLUGIN_DATA="${CLAUDE_CONFIG_DIR:-$HOME/.claude}/plugins/data/sutarta-inline"
cd "$p"
exec "$repo/scripts/sutarta" "$@"
