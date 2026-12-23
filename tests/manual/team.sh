#!/usr/bin/env bash
# Team mode by hand: local bare repos stand in for the team memory repos, so no server is needed.
# Run every form from the root of this repo; nothing has to be carried between terminals.
#   tests/manual/team.sh setup <git project>         a new set from two clones of it (the helpers then use it)
#   tests/manual/team.sh me [--with-org]             Claude in the first clone
#   tests/manual/team.sh teammate <config folder>    Claude in the second clone, as another signed-in user
#   tests/manual/team.sh solo --with-org             Claude in a project no team lists
#   tests/manual/team.sh ops|api|web                 the three related repos for team notes
#   tests/manual/team.sh control-api|control-web     the same repos with a team that holds no notes
#   tests/manual/team.sh log [team|org|notes]        what reached a team repo, with the text
#   tests/manual/team.sh path                        where the set is
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
. "$here/lib.sh"
base=$(manual_dir)
cmd=${1:-}; shift || true

if [ "$cmd" = setup ]; then
  d="$base/team-$(date +%H%M%S)"; mkdir -p "$d"
  src=${1:-}
  [ -n "$src" ] && [ -d "$src/.git" ] || { echo "Name a git project to clone: tests/manual/team.sh setup ~/code/myapp" >&2; exit 2; }
  src=$(cd "$src" && pwd)
  git init -q --bare -b main "$d/team.git"
  # Two clones of one project with the same origin (that is how a team recognises it). The origin
  # is a made-up URL: nothing is fetched from it. Each clone has its own git name: who recorded what.
  for who in me teammate; do
    git clone -q "$src" "$d/$who"
    git -C "$d/$who" remote set-url origin git@github.com:acme-demo/app.git
    git -C "$d/$who" config user.name "$([ "$who" = me ] && echo Ana || echo Jonas)"
    git -C "$d/$who" config user.email "$who@example.invalid"
  done
  # A second team repo that lists every acme-demo project, and a project no team lists.
  git init -q --bare -b main "$d/org.git"
  w=$(mktemp -d); git clone -q "$d/org.git" "$w/org" 2>/dev/null
  printf '{ "version": 1, "repos": { "org": { "match": ["github.com/acme-demo/*"] } } }\n' > "$w/org/repos.json"
  git -C "$w/org" add repos.json
  git -C "$w/org" -c user.name=lead -c user.email=lead@example.invalid commit -qm team
  git -C "$w/org" push -q origin HEAD:main
  mkdir "$d/solo" && git -C "$d/solo" init -q && git -C "$d/solo" -c user.name=dev -c user.email=dev@example.invalid commit -q --allow-empty -m init
  # Notes across repos: ops, api, web and their team repo; and a control set.
  "$here/notes-repos.sh" "$d/notes" >/dev/null
  "$here/notes-repos.sh" "$d/control" >/dev/null
  ln -sfn "$d" "$base/latest-team"
  echo "Made $d"
  echo "  me, teammate   clones of $src, origin github.com/acme-demo/app; team repo team.git"
  echo "  org.git        a second team repo listing github.com/acme-demo/*; solo: a project no team lists"
  echo "  notes/         ops, api, web and their team repo; control/: the same, for the control run"
  exit 0
fi

d=$(project team 2>/dev/null) || { echo "Run tests/manual/team.sh setup first." >&2; exit 2; }
start() { # <folder> <team repos> [claude options]
  local dir=$1 repos=$2; shift 2
  # Local bare repos are git locations, so each goes in as a file:// URL (a plain path is a folder).
  local urls="" r; for r in $repos; do urls="$urls file://$r"; done
  export SUTARTA_MANUAL_SHARED="${urls# }"
  exec "$here/try.sh" "$dir" "$@"
}
org_flag() { if [ "${1:-}" = --with-org ]; then echo "$d/team.git $d/org.git"; else echo "$d/team.git"; fi; }

case "$cmd" in
  me)   repos=$(org_flag "${1:-}"); [ "${1:-}" = --with-org ] && shift; start "$d/me" "$repos" "$@" ;;
  solo) repos=$(org_flag "${1:-}"); [ "${1:-}" = --with-org ] && shift; start "$d/solo" "$repos" "$@" ;;
  teammate)
    cfg=${1:-}; [ -n "$cfg" ] && [ -d "$cfg" ] || { echo "Name another signed-in Claude Code config folder, e.g. tests/manual/team.sh teammate ~/.claude-other" >&2; exit 2; }
    shift; export CLAUDE_CONFIG_DIR=$cfg; start "$d/teammate" "$d/team.git" "$@" ;;
  ops|api|web) start "$d/notes/$cmd" "$d/notes/team.git" "$@" ;;
  control-api|control-web) start "$d/control/${cmd#control-}" "$d/control/team.git" "$@" ;;
  log)
    case "${1:-team}" in
      team) g="$d/team.git" ;; org) g="$d/org.git" ;; notes) g="$d/notes/team.git" ;;
      *) echo "log team|org|notes" >&2; exit 2 ;;
    esac
    git -C "$g" --no-pager log -p --format='── %h %ad %s' --date=short 2>/dev/null || echo "(nothing pushed yet)" ;;
  path) echo "$d" ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
