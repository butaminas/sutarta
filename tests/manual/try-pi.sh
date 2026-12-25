#!/usr/bin/env bash
# Start pi in a project's copy with this repo's plugin, in a pi folder of its own: yours (~/.pi/agent), with your
# settings, login and installed packages, is neither read nor changed. Run from this repo's root.
#   tests/manual/try-pi.sh myapp [pi options]
#   tests/manual/try-pi.sh --login anthropic     only sign in there, with an account or (--api-key) a key
#
# Not left out: skills in ~/.agents/skills, which pi finds without its folder.
set -euo pipefail
. "$(dirname "$0")/lib.sh"
command -v pi >/dev/null || { echo "pi is not installed: npm install -g @earendil-works/pi-coding-agent" >&2; exit 1; }
for v in $(env | sed -n 's/^\(PI_[A-Za-z0-9_]*\)=.*/\1/p'); do unset "$v"; done # of a pi this one is started in
export PI_CODING_AGENT_DIR="$(manual_dir)/pi"
if [ "${1:-}" = --login ]; then shift; mkdir -p -m 700 "$PI_CODING_AGENT_DIR"; exec pi auth login "$@"; fi
p=$(project "${1:-}") || exit 2; shift
repo=$(cd "$(dirname "$0")/../.." && pwd -P)
mkdir -p "$(manual_dir)/data"; mkdir -p -m 700 "$PI_CODING_AGENT_DIR"
# From a folder, pi makes no copy: the next start has every change.
pi install "$repo" >/dev/null
ln -sfn "$PI_CODING_AGENT_DIR/sutarta" "$(manual_dir)/data/pi" # where show.sh looks
cd "$p"
exec pi "$@"
