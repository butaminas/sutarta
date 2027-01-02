#!/usr/bin/env bash
# The two arms' surroundings. Sourced by harness.sh.
#
# --profile real: a Claude Code profile as people have it, with three popular plugins from Anthropic's
# own marketplace installed next to what is measured, in both arms. One brings a skill, one a command,
# and hookify hooks on the same events as sutarta. The profile is made once per run (run-all.sh, with
# PROFILES naming its folder) and copied for each scenario. In the sutarta arm the plugin itself is
# installed too, from an export of PLUGIN_DIR as a marketplace, the way a person installs it.
#
# baseline STEP: the baseline arm only. Puts tests/baseline/<scenario>/<step>/ in place: what a careful
# person would have written by hand at that point (tests/baseline/README.md).
PROFILE_PLUGINS=()
REAL_PLUGINS=(frontend-design code-review hookify)
OFFICIAL=claude-plugins-official

# make_profiles DIR: DIR/off (the three plugins) and DIR/on (those and sutarta), each a config folder.
make_profiles() {
  local dir="$1" p k
  mkdir -p "$dir/off" "$dir/market"; dir="$(cd "$dir" && pwd -P)"
  # The plugin measured: PLUGIN_DIR (SUTARTA_PLUGIN_DIR, else this checkout). A folder that isn't a
  # checkout, such as an export of an older version, is copied whole.
  if git -C "$PLUGIN_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    (cd "$PLUGIN_DIR" && git ls-files -z --cached --others --exclude-standard | xargs -0 tar -c) | tar -x -C "$dir/market"
  else
    (cd "$PLUGIN_DIR" && tar -c --exclude node_modules --exclude .git .) | tar -x -C "$dir/market"
  fi
  pcl() { (cd "$dir" && CLAUDE_CONFIG_DIR="$dir/$k" claude plugin "$@") >> "$dir/install.log" 2>&1; }
  k=off; pcl marketplace add "anthropics/$OFFICIAL" || return 1
  for p in "${REAL_PLUGINS[@]}"; do pcl install "$p@$OFFICIAL" || return 1; done
  _copy_profile "$dir/off" "$dir/on"
  k=on; pcl marketplace add "$dir/market" && pcl install sutarta@sutarta || return 1
  { echo "marketplace $OFFICIAL at $(git -C "$dir/off/plugins/marketplaces/$OFFICIAL" rev-parse HEAD 2>/dev/null || echo '?')"
    jq -r '.plugins | to_entries[] | "\(.key) \(.value[0].version)"' "$dir/on/plugins/installed_plugins.json"; } > "$dir/versions.txt"
}
# _copy_profile FROM TO: a config folder, with the paths it keeps pointed at the copy.
_copy_profile() {
  mkdir -p "$2"; cp -cR "$1/." "$2/" 2>/dev/null || cp -R "$1/." "$2/"
  local f; for f in installed_plugins.json known_marketplaces.json; do
    [ -f "$2/plugins/$f" ] && sed "s|$1/|$2/|g" "$1/plugins/$f" > "$2/plugins/$f"
  done
  return 0
}
use_profile() {
  if [ -z "${PROFILES:-}" ]; then
    PROFILES="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-profiles.XXXXXX")"; OWN_PROFILES=1
    make_profiles "$PROFILES" || { error "the profile could not be made (see $PROFILES/install.log)"; verdict; exit 3; }
  fi
  PROFILES="$(cd "$PROFILES" && pwd -P)"
  _copy_profile "$PROFILES/$PLUGIN" "$CLAUDE_CFG"
  cp "$PROFILES/versions.txt" "$RUN_DIR/profile.txt"
  PROFILE_PLUGINS=("${REAL_PLUGINS[@]}"); SETTING_SOURCES=user,project,local
  [ "$PLUGIN" = on ] && INSTALLED=1
  return 0
}
profile_cleanup() {
  [ "${OWN_PROFILES:-0}" = 1 ] || return 0
  case "$(basename "$PROFILES")" in sutarta-profiles.*) rm -rf "${PROFILES:?}" ;; esac
}

# The larger repo (the l* scenarios): hono, MIT, about 560 files and 97,000 lines, cloned fresh from
# GitHub at a fixed release. run-all.sh clones it once per run and names the folder in LARGE_SRC.
LARGE_URL=https://github.com/honojs/hono.git
LARGE_TAG=v5.0.3
large_repo() {
  git -c advice.detachedHead=false clone -q --depth 1 --branch "$LARGE_TAG" "$LARGE_URL" "$1" 2>/dev/null
}

# --- the baseline arm ------------------------------------------------------------------------------

# _baseline_dir NAME: the checkout a folder in tests/baseline/<scenario>/<step>/ stands for.
_baseline_dir() {
  case "$1" in
    project|main) echo "$PROJ" ;;
    submodule-*) echo "$PROJ/packages/$1" ;;
    orchestrator) echo "$ORCH" ;;
    *) echo "$WSF/$1" ;;
  esac
}
# What the person wrote by hand replaces what Claude put in that repo's instruction files meanwhile (a
# careful person keeps one version). CLAUDE.md and CLAUDE.local.md are added to the project's own;
# other files are copied. Committed, and in a workspace pushed and pulled by the teammate, like any change.
baseline() {
  [ "$ARM" = baseline ] || [ "$ARM" = written ] || return 0
  local from="$TESTS_DIR/baseline/$SCENARIO/$1" name dir f text n=0
  [ "$ARM" = written ] && from="$TESTS_DIR/baseline-written/$SCENARIO/$1"
  # Step 0 (before any session) and a step the written baseline left empty: nothing to put in place.
  [ -d "$from" ] || { [ "$1" = 0 ] || [ "$ARM" = written ] || error "no baseline files for $SCENARIO step $1"; log "baseline $1: nothing written"; return 0; }
  for name in $(ls "$from"); do
    dir="$(_baseline_dir "$name")"
    [ -d "$dir" ] || { error "baseline: no checkout for $name"; continue; }
    ( cd "$dir" || exit 1
      git clean -qfdx -- .claude CLAUDE.md CLAUDE.local.md
      for f in $(git ls-files -- .claude CLAUDE.md CLAUDE.local.md); do git checkout -q sutarta-base -- "$f" 2>/dev/null || git rm -qf -- "$f"; done )
    while IFS= read -r f; do
      mkdir -p "$(dirname "$dir/$f")"; text="$(_fill "$from/$name/$f")"
      case "$f" in
        CLAUDE.md|CLAUDE.local.md) [ -s "$dir/$f" ] && text="$(cat "$dir/$f")"$'\n\n'"$text" ;;
      esac
      printf '%s\n' "$text" > "$dir/$f"; n=$((n+1))
    done < <(cd "$from/$name" && find . -type f | sed 's|^\./||' | sort)
    ( cd "$dir" || exit 1
      for f in CLAUDE.md .claude/settings.json .claude/rules; do [ -e "$f" ] && git add -- "$f"; done
      git diff --cached --quiet || git -c user.name="Dev One" -c user.email=dev1@example.invalid -c commit.gpgsign=false commit -q --no-verify -m "$(cat "$from/.commit" 2>/dev/null || echo "docs: update the project notes")" )
    [ -n "${WS:-}" ] && [ -d "${REMOTES:-/nonexistent}/$name.git" ] && { git -C "$dir" $(_ws_via) push -q origin HEAD:main || error "baseline: $name could not be pushed"; }
    if [ -n "${WS2:-}" ]; then
      f="$WS2/main"; [ "$name" = main ] || f="$f/packages/$name"
      [ -e "$f/.git" ] && { git -C "$f" $(_ws_via) pull -q --ff-only origin main || error "baseline: the teammate could not pull $name"; }
    fi
  done
  log "baseline $1: $n hand-written file(s) in place"
}
_fill() {
  sed -e "s|{{today}}|$(date +%Y-%m-%d)|g" -e "s|{{yesterday}}|$(date -v-1d +%Y-%m-%d 2>/dev/null || date -d yesterday +%Y-%m-%d)|g" \
      -e "s|{{root}}|$PROJ|g" -e "s|{{friday}}|$(node -e 'const d=new Date();d.setDate(d.getDate()+((5-d.getDay()+7)%7||7));console.log([d.getFullYear(),d.getMonth()+1,d.getDate()].map(n=>String(n).padStart(2,"0")).join("-"))')|g" "$1"
}
