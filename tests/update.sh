#!/usr/bin/env bash
# A real update with Claude Code, without a model: install sutarta 0.2.1 from a local marketplace in a
# throwaway profile, save its shared_memory option as a person would, update to this checkout, start a
# session, and check that the hooks still use that shared space. Then the same with the option's new name.
# Needs claude (2.1.285 or newer), git, jq and this repo's history. HOME and the Claude Code config
# folder are temp folders; the session is given an API address that doesn't answer, so no model is called.
set -uo pipefail
REPO="$(cd "$(dirname "$0")/.." && pwd)"
T="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-update.XXXXXX")"; T="$(cd "$T" && pwd -P)"
trap 'for i in 1 2 3 4 5; do rm -rf "${T:?}" 2>/dev/null && break; sleep 1; done' EXIT   # a hook may still be writing
bad=0
ok() { if [ "$2" = "$3" ]; then echo "ok     $1"; else echo "WRONG  $1: got [$2], want [$3]"; bad=$((bad+1)); fi; }
CLAUDE="$(command -v claude)" || { echo "claude is not on PATH" >&2; exit 2; }
mkdir -p "$T/home" "$T/cfg" "$T/market" "$T/app"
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

old="$(git -C "$REPO" log --format=%H -S'"version": "0.2.1"' -- .claude-plugin/plugin.json | tail -1)"
[ -n "$old" ] || { echo "0.2.1 is not in this history" >&2; exit 2; }
git -C "$REPO" archive "$old" | tar -x -C "$T/market"
cl plugin marketplace add "$T/market" > "$T/log" 2>&1 && cl plugin install sutarta@sutarta >> "$T/log" 2>&1 || { cat "$T/log"; exit 2; }
ok "0.2.1 is installed" "$(version_in)" 0.2.1
space="$T/space"
printf '{"shared_memory":"%s"}' "$space" | cl plugin configure sutarta@sutarta --values-stdin >> "$T/log" 2>&1
ok "its option is saved" "$(jq -r '.pluginConfigs["sutarta@sutarta"].options.shared_memory' "$T/cfg/settings.json")" "$space"
ok "0.2.1 uses it" "$(start)" 1

# The update: the marketplace folder now holds this checkout.
find "$T/market" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
(cd "$REPO" && git ls-files -z --cached --others --exclude-standard | xargs -0 tar -c) | tar -x -C "$T/market"
new="$(jq -r .version "$REPO/.claude-plugin/plugin.json")"
cl plugin marketplace update sutarta >> "$T/log" 2>&1; cl plugin update sutarta@sutarta >> "$T/log" 2>&1
ok "updated to $new" "$(version_in)" "$new"
ok "the option saved in 0.2.1 is still there, under its old name only" "$(jq -c '.pluginConfigs["sutarta@sutarta"].options | [.shared_memory, .shared_space]' "$T/cfg/settings.json")" "[\"$space\",null]"
ok "$new uses the shared space set in 0.2.1" "$(start)" 1

# Saved under the new name, then cleared: none, whatever the old name holds. (Claude Code doesn't save an
# empty value for an option that was never set, so clearing needs the first step.)
for v in "$T/other" ""; do printf '{"shared_space":"%s"}' "$v" | cl plugin configure sutarta@sutarta --values-stdin >> "$T/log" 2>&1; done
ok "saved and then cleared in $new: none" "$(start)" 0
[ $bad -eq 0 ] && echo "update: all as expected" || { echo "update: $bad unexpected"; tail -20 "$T/log"; exit 1; }
