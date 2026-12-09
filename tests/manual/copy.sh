#!/usr/bin/env bash
# A throwaway copy of a git project to try the plugin on, so the original is never touched: to start
# over, make a new copy.
# On macOS it is an APFS clone (seconds, no extra disk). Each copy starts with an empty memory, and
# becomes the one the other helpers mean by the project's name.
#   tests/manual/copy.sh ~/code/myapp    → prints the copy's path; the helpers then call it "myapp"
set -euo pipefail
. "$(dirname "$0")/lib.sh"
src=${1:?a git project folder}
[ -d "$src/.git" ] || { echo "not a git project: $1" >&2; exit 2; }
name=$(basename "$src")
base=$(manual_dir); mkdir -p "$base"
dst="$base/$name-$(date +%H%M%S)"
[ -e "$dst" ] && { echo "already there: $dst (wait a second)" >&2; exit 2; }
cp -c -R "$src" "$dst" 2>/dev/null || cp -R "$src" "$dst"
# Remember the state it started in, so the helpers show only what changed since (the original may
# have uncommitted edits of its own). A hidden ref: no branch, tag or commit is added.
start=$(git -C "$dst" stash create 2>/dev/null || true)
git -C "$dst" update-ref refs/sutarta/start "${start:-HEAD}"
git -C "$dst" ls-files --others --exclude-standard > "$dst/.git/sutarta-untracked"
ignored_list "$dst" > "$dst/.git/sutarta-ignored"
ln -sfn "$dst" "$base/latest-$name"
echo "$dst"
