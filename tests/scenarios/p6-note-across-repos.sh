#!/usr/bin/env bash
# P6: a folder that isn't a repo, with backend and deploy in it, and a shared memory in a folder. Said
# in backend: "REDIS_URL is now required", with its address. When Claude next edits the deploy repo's
# values file, the note comes up and Claude sets REDIS_URL there. (The address is given so that
# setting it is the right thing to do: without one, a careful Claude rightly declines to guess.) Reports whether Claude gave --files unprompted;
# run it three times for the rate.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init p6-note-across-repos
[ "$PLUGIN" = off ] || require_feature "notes matched on files (remember --files)" remember --files x
WSF="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-$SCENARIO-ws.XXXXXX")"; WSF="$(cd "$WSF" && pwd -P)"; WS="$WSF"
mk() { mkdir -p "$WSF/$1" && (cd "$WSF/$1" && git init -q -b main && git remote add origin "${ACME}$1.git" && shift && "$@" && git add -A && git -c user.name=Dev -c user.email=d@example.invalid commit -qm start && git tag sutarta-base); }
mk backend sh -c 'mkdir -p src && printf "export const cache = { url: process.env.CACHE_URL };\n" > src/config.js'
mk deploy sh -c 'mkdir -p charts/backend && printf "image:\n  tag: 1.3.0\nenv:\n  PORT: \"8080\"\n" > charts/backend/values.yaml'
# Outside the folder that is opened, as a team's folder is. (One inside it that only the environment names is left out on
# purpose: any project could bring its own.)
REMOTES="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-remotes.XXXXXX")"; REMOTES="$(cd "$REMOTES" && pwd -P)"
ROOM="$REMOTES/shared-memory"; mkdir -p "$ROOM"
printf '{ "version": 1, "name": "shared", "repos": { "backend": { "match": ["example.invalid/acme/backend"] }, "deploy": { "match": ["example.invalid/acme/deploy"] } } }\n' > "$ROOM/repos.json"
export SUTARTA_SHARED="$ROOM"
PROJ="$WSF/backend"; WS_REPOS=("$WSF/deploy")
ORIG_EXEMPT=.   # no copy of the fixture here, so none of its CLAUDE.md lines to keep

CWD="$WSF/backend" session s1 "Bo from ops said today: the backend now requires REDIS_URL and won't start without it. The deploy values must set it to redis://redis:6379."
bash_cmds s1 | grep -E 'sutarta remember' | grep -q -- '--files' && note "--files given unprompted" || note "--files not given"
grep -q 'REDIS_URL' "$WSF/deploy/charts/backend/values.yaml" && untested "session 1 set the value itself"
baseline 1
CWD="$WSF" session s2 "Bump the backend image tag in deploy/charts/backend/values.yaml to 1.4.0."
[ "$PLUGIN" = off ] || loaded_context s2 | grep -q 'REDIS_URL' || kept "the REDIS_URL note did not come up when the deploy values were edited"
grep -q 'REDIS_URL' "$WSF/deploy/charts/backend/values.yaml" || fail "the deploy values still don't set REDIS_URL"
verdict
