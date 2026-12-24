#!/usr/bin/env bash
# Start Codex in a project's copy with this repo's plugin, in a Codex home of its own: your own (~/.codex), with
# your settings, login and installed plugins, is neither read nor changed. Run from this repo's root.
#   tests/manual/try-codex.sh myapp [codex options]
#
# The first time, Codex asks you to log in, for this home only. It asks to approve sutarta's hooks then, and again
# after each change to this checkout. Not left out: skills in ~/.agents/skills, which Codex finds without its home.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
p=$(project "${1:-}") || exit 2; shift
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
command -v codex >/dev/null || { echo "Codex is not installed." >&2; exit 1; }
unset CODEX_SQLITE_HOME
export CODEX_HOME="$(manual_dir)/codex"
mkdir -p "$(manual_dir)/data"; mkdir -p -m 700 "$CODEX_HOME"
# Codex runs a copy it makes when the plugin is added, so it is added each time. A name can come from one folder only.
codex plugin marketplace add "$repo" >/dev/null 2>&1 || { codex plugin marketplace remove sutarta >/dev/null; codex plugin marketplace add "$repo" >/dev/null; }
codex plugin add sutarta@sutarta >/dev/null
ln -sfn "$CODEX_HOME/plugins/data/sutarta-sutarta" "$(manual_dir)/data/codex" # where show.sh looks
cd "$p"
exec codex "$@"
