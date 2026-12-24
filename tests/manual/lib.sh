# Shared by the manual-test helpers. Run every helper from the root of this repo.
# Nothing of a sutarta you have installed, nor of the session you may start them from. A shared space for
# try.sh and sutarta.sh is given as SUTARTA_MANUAL_SHARED (team.sh does), as SUTARTA_SHARED is cleared.
. "$(dirname "$0")/../lib/clean-env.sh"
if [ -n "${SUTARTA_MANUAL_SHARED:-}" ]; then export SUTARTA_SHARED="$SUTARTA_MANUAL_SHARED"; fi

# A project is named by the folder copy.sh copied it from (~/code/myapp → myapp): the name means the
# newest copy of it. A folder path works too.

manual_dir() { local t=${TMPDIR:-/tmp}; echo "${SUTARTA_MANUAL_DIR:-${t%/}/sutarta-manual}"; }

project() { # <name or folder> → the copy's real path, or an error that says what to do
  local name=${1:-} link
  if [ -z "$name" ]; then
    echo "Name the project (the folder name copy.sh copied it from) or give a folder." >&2; return 2
  fi
  if [ -d "$name" ]; then (cd "$name" && pwd -P); return; fi
  link="$(manual_dir)/latest-$name"
  if [ -L "$link" ] && [ -d "$link" ]; then (cd "$link" && pwd -P); return; fi
  echo "No copy of '$name' yet. Make one first: tests/manual/copy.sh <folder>" >&2; return 2
}

# The data folder the manual sessions use, passed as SUTARTA_DATA (it overrides the one Claude Code
# gives the plugin): under the manual folder, one per Claude Code config folder (a teammate's config
# folder is another machine). The helpers never touch a real plugin data folder.
manual_data() { local c=${CLAUDE_CONFIG_DIR:-$HOME/.claude}; echo "$(manual_dir)/data/$(basename "$c")"; }

data_dirs() {
  local d
  # The names begin with a dot (.claude), which * alone leaves out.
  for d in "$(manual_dir)"/data/* "$(manual_dir)"/data/.[!.]*; do
    if [ -d "$d" ]; then echo "$d"; fi
  done | sort -u
}

stores_for() { # the store folders whose project.json names this root (a real path)
  local root=$1 f d
  data_dirs | while read -r d; do
    for f in "$d"/projects/*/project.json; do
      if [ -f "$f" ] && grep -qF "\"root\": \"$root\"" "$f"; then dirname "$f"; fi
    done
  done
  return 0
}

start_of() { # the state the copy was made in (copy.sh records it); HEAD for older copies
  git -C "$1" rev-parse -q --verify refs/sutarta/start 2>/dev/null || git -C "$1" rev-parse HEAD
}

changes() { # <real path> [paths...]: every change since the copy was made, committed or not, new files included
  local p=$1 start f; shift
  start=$(start_of "$p")
  git -C "$p" --no-pager diff --no-color "$start" -- "$@"
  git -C "$p" ls-files --others --exclude-standard -- "$@" | while IFS= read -r f; do
    if [ -f "$p/.git/sutarta-untracked" ] && grep -qxF -- "$f" "$p/.git/sutarta-untracked"; then continue; fi
    (cd "$p" && git --no-pager diff --no-color --no-index -- /dev/null "$f") || true
  done
}

# Instruction files Claude Code reads (in some projects CLAUDE.md is a link to AGENTS.md).
INSTR=(CLAUDE.md CLAUDE.local.md AGENTS.md .claude ':(glob)**/CLAUDE.md' ':(glob)**/CLAUDE.local.md' ':(glob)**/AGENTS.md')

ignored_list() { # <real path> [more pathspecs]: instruction files git ignores (CLAUDE.local.md often is); not dependencies'
  local p=$1; shift
  git -C "$p" ls-files --others --ignored --exclude-standard -- "${INSTR[@]}" "$@" \
    ':(exclude,glob)**/node_modules/**' ':(exclude,glob)**/vendor/**'
}

ignored_instr() { # <real path> [more pathspecs]: the ignored instruction files new since the copy was made, as diffs
  local p=$1 f; shift
  ignored_list "$p" "$@" | while IFS= read -r f; do
    if [ -f "$p/.git/sutarta-ignored" ] && grep -qxF -- "$f" "$p/.git/sutarta-ignored"; then continue; fi
    (cd "$p" && git --no-pager diff --no-color --no-index -- /dev/null "$f") || true
  done
}
