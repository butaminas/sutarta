#!/usr/bin/env bash
# Start Claude in a project's copy with this repo's plugin loaded and your own setup left out, close
# to what someone who just installed it gets. Run from this repo's root.
#   tests/manual/try.sh myapp [claude options]
#
# Loaded:   the plugin from this repo, and the project's own CLAUDE.md and .claude/ settings.
# Left out: your own CLAUDE.md, settings, hooks, plugins, skills, MCP servers, claude.ai connectors,
#           and Claude Code's auto memory. A rule already in your personal CLAUDE.md would otherwise
#           pass without the plugin doing anything.
# Not left out: a CLAUDE.md in a folder above the project (Claude finds those by walking up), so
# copies go under $TMPDIR.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
p=$(project "${1:-}") || exit 2; shift
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
command -v claude >/dev/null || { echo "Claude Code is not installed." >&2; exit 1; }
cd "$p"
unset CLAUDE_CODE_PLUGIN_DIRS
# The sessions keep their memories in the manual data folder, not the plugin's real one.
export SUTARTA_DATA="$(manual_data)"
mkdir -p "$SUTARTA_DATA"
# --setting-sources project,local keeps the project's CLAUDE.md (where the plugin writes what it
# learns) and drops yours. --plugin-dir needs a full path, or hooks don't load from another folder.
CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 ENABLE_CLAUDEAI_MCP_SERVERS=false \
  exec claude --setting-sources project,local --plugin-dir "$repo" "$@"
