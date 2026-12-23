#!/usr/bin/env bash
# A real update with Claude Code, without a model: install the version before this one from a local
# marketplace in a throwaway profile, save a shared space as a person would, update to this checkout,
# start a session, and check that the hooks still use that shared space. Then clear it: none. Installing,
# updating and running it start no package manager: stand-ins first on PATH write down every call.
# Needs claude (2.1.285 or newer), git, jq and this repo's history. HOME and the Claude Code config
# folder are temp folders; the session is given an API address that doesn't answer, so no model is called.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
source "$REPO/tests/lib/clean-env.sh"
T="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-update.XXXXXX")"; T="$(cd "$T" && pwd -P)"
trap 'for i in 1 2 3 4 5; do rm -rf "${T:?}" 2>/dev/null && break; sleep 1; done' EXIT   # a hook may still be writing
bad=0
ok() { if [ "$2" = "$3" ]; then echo "ok     $1"; else echo "WRONG  $1: got [$2], want [$3]"; bad=$((bad+1)); fi; }
CLAUDE="$(command -v claude)" || { echo "claude is not on PATH" >&2; exit 2; }
mkdir -p "$T/home" "$T/cfg" "$T/market" "$T/app" "$T/pm"
for p in npm npx pnpm pnpx yarn bun bunx corepack; do printf '#!/bin/sh\necho "%s $*" >> "%s"\nexit 1\n' "$p" "$T/pm.log" > "$T/pm/$p"; chmod +x "$T/pm/$p"; done
PATH="$T/pm:$PATH"; npm probe; ok "a package manager would be seen" "$(cat "$T/pm.log")" "npm probe"; : > "$T/pm.log"
cl() { (cd "$T/app" && env -i PATH="$PATH" TERM=dumb TMPDIR="${TMPDIR:-/tmp}" HOME="$T/home" CLAUDE_CONFIG_DIR="$T/cfg" DISABLE_AUTOUPDATER=1 \
  CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 ANTHROPIC_API_KEY=none ANTHROPIC_BASE_URL=http://127.0.0.1:9 SUTARTA_TRACE="$T/trace.jsonl" "$CLAUDE" "$@"); }
version_in() { jq -r '.plugins["sutarta@sutarta"][0].version' "$T/cfg/plugins/installed_plugins.json"; }
# The shared spaces the hooks used at the session start, and whether the repo's data knows the space.
start() {
  : > "$T/trace.jsonl"
  cl -p hi --max-turns 1 < /dev/null > "$T/out" 2>&1 & local pid=$! i=0
  while [ $i -lt 60 ] && ! grep -q SessionStart "$T/trace.jsonl" 2>/dev/null; do sleep 0.5; i=$((i+1)); done
  kill "$pid" 2>/dev/null; wait "$pid" 2>/dev/null
  jq -s -r '[.[] | select(.event == "SessionStart")][0].rooms // "no session start"' "$T/trace.jsonl"
}
(cd "$T/app" && git init -q -b main && git -c user.name=t -c user.email=t@example.invalid commit -q --allow-empty -m init)

# The last commit that has another version than this checkout.
new="$(jq -r .version "$REPO/.claude-plugin/plugin.json")" old="" was=""
for c in $(git -C "$REPO" log --format=%H -- .claude-plugin/plugin.json); do
  was="$(git -C "$REPO" show "$c:.claude-plugin/plugin.json" | jq -r .version)"
  [ "$was" != "$new" ] && { old="$c"; break; }
done
[ -n "$old" ] || { echo "no earlier version in this history" >&2; exit 2; }
git -C "$REPO" archive "$old" | tar -x -C "$T/market"
cl plugin marketplace add "$T/market" > "$T/log" 2>&1 && cl plugin install sutarta@sutarta >> "$T/log" 2>&1 || { cat "$T/log"; exit 2; }
ok "$was is installed" "$(version_in)" "$was"
space="$T/space"
printf '{"shared_space":"%s"}' "$space" | cl plugin configure sutarta@sutarta --values-stdin >> "$T/log" 2>&1
ok "its option is saved" "$(jq -r '.pluginConfigs["sutarta@sutarta"].options.shared_space' "$T/cfg/settings.json")" "$space"
ok "$was uses it" "$(start)" 1

# The update: the marketplace folder now holds this checkout.
find "$T/market" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
(cd "$REPO" && git ls-files -z --cached --others --exclude-standard | xargs -0 tar -c) | tar -x -C "$T/market"
cl plugin marketplace update sutarta >> "$T/log" 2>&1; cl plugin update sutarta@sutarta >> "$T/log" 2>&1
ok "updated to $new" "$(version_in)" "$new"
ok "the option saved in $was is still there" "$(jq -r '.pluginConfigs["sutarta@sutarta"].options.shared_space' "$T/cfg/settings.json")" "$space"
ok "$new uses the shared space set in $was" "$(start)" 1

printf '{"shared_space":""}' | cl plugin configure sutarta@sutarta --values-stdin >> "$T/log" 2>&1
ok "cleared in $new: none" "$(start)" 0
# And from nothing: this version installed fresh, and a session with it.
cl plugin uninstall sutarta@sutarta >> "$T/log" 2>&1; cl plugin install sutarta@sutarta >> "$T/log" 2>&1
ok "$new installs fresh" "$(version_in)" "$new"
ok "and its hooks run" "$(start)" 0
ok "no package manager was started" "$(cat "$T/pm.log")" ""
ok "nothing was installed with it" "$(find "$T/cfg/plugins" "$T/market" -name node_modules | wc -l | tr -d ' ')" 0
[ $bad -eq 0 ] && echo "update: all as expected" || { echo "update: $bad unexpected"; tail -20 "$T/log"; exit 1; }
