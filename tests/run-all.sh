#!/usr/bin/env bash
# Runs the scenario scripts in tests/scenarios/ and prints a summary.
#
#   tests/run-all.sh --arm baseline,sutarta --profile real --repeat 3
#                                             the comparison: both arms, three times each, with pass rates
#   tests/run-all.sh                          all scenarios, plugin on, claude-sonnet-5-6, 3 at a time
#   tests/run-all.sh --plugin off             no plugin and nothing written by hand
#   tests/run-all.sh --only 01,04b --jobs 1   a selection (ids are the part before the first -; p1-p8: shared
#                                             memory, l1-l3: with a larger repo)
#   tests/run-all.sh --agent codex --arm sutarta --repeat 3   the same on Codex or pi (README.md, "On another agent")
#   tests/run-all.sh --model opus             another model for the sessions
#   tests/run-all.sh --auto-memory off        a side check: only the plugin remembers (default on, as in Claude Code)
#   tests/run-all.sh --space <git URL>        the shared space is this real remote (p1-p8, l1-l3); it is emptied
#                                             before each scenario, so give it a repo kept for this
#   tests/run-all.sh --blind --arm baseline,sutarta --profile real   the blind prompts (tests/blind/)
#   tests/run-all.sh --resume <run folder>    go on with a run that stopped: what has a result is kept
#   STOP_AT=<epoch seconds>                   start nothing after this time; go on later with --resume
#   --max-week 80                             stop when this much of the weekly limit is used (in percent; a
#                                             subscription token); at 90% of the 5-hour limit it waits
#   --max-five 75                             wait at this much of the 5-hour limit instead, to leave room for others
#
# Results: PASS, FAIL, WAITS (a judge was put off: the sessions stand), INCONCLUSIVE (the set-up didn't happen), ERROR (the run broke: run once more, the
# first try kept as <scenario>.error). With --arm each scenario has a data folder of its own; without it
# they share one, emptied once at the start of each repeat.
set -uo pipefail
TESTS_DIR="$(cd "$(dirname "$0")" && pwd)"

JOBS=3 ONLY="" REPEAT=1 ARMS="" RESUME="" MAX_WEEK=80 MAX_FIVE=90 BLIND=0
PASS_ARGS=()
PLUGIN=on; AUTO_MEMORY=on; MODEL="" AGENT=claude-code; PROFILE=plain; PROOF_SPACE="${PROOF_SPACE:-}"
while [ $# -gt 0 ]; do
  case "$1" in
    --agent) AGENT="$2"; PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --effort) PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --jobs) JOBS="$2"; shift 2 ;;
    --only) ONLY="$2"; shift 2 ;;
    --repeat) REPEAT="$2"; shift 2 ;;
    --arm) ARMS="${2//,/ }"; shift 2 ;;
    --space) PROOF_SPACE="$2"; shift 2 ;;
    --resume) RESUME="$(cd "$2" && pwd)" || exit 2; shift 2 ;;
    --max-week) MAX_WEEK="$2"; shift 2 ;;
    --max-five) MAX_FIVE="$2"; shift 2 ;;
    --plugin) PLUGIN="$2"; PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --profile) PROFILE="$2"; PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --auto-memory) AUTO_MEMORY="$2"; PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --model) MODEL="$2"; PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --max-turns) PASS_ARGS+=("$1" "$2"); shift 2 ;;
    --keep) PASS_ARGS+=("$1"); shift ;;
    --blind) BLIND=1; shift ;;
    -h|--help) sed -n '2,24p' "$0"; exit 0 ;;
    *) echo "Unknown option: $1" >&2; exit 2 ;;
  esac
done
export PROOF_SPACE
# The agent's own default model.
MODEL="$(AGENT="$AGENT" MODEL="$MODEL" ARM="${ARMS%% *}" PROFILE="$PROFILE"; source "$TESTS_DIR/lib/harness.sh"; trap remove_test_home EXIT; agent_ready >&2; rmdir "$SUTARTA_TEST_DATA" 2>/dev/null; echo "$MODEL")" && [ -n "$MODEL" ] || exit 2

RUN_ROOT="${RESUME:-$TESTS_DIR/.runs/$(date -u +%Y%m%dT%H%M%SZ)-$([ "$AGENT" = claude-code ] || echo "$AGENT-")$([ "$BLIND" = 1 ] && echo blind-)${ARMS:+arms-}${ARMS:-plugin-$PLUGIN}-${MODEL##*/}-automem-$AUTO_MEMORY}"
RUN_ROOT="${RUN_ROOT// /+}"
mkdir -p "$RUN_ROOT"

scripts=()
[ "$BLIND" = 0 ] || [ -n "$ARMS" ] || { echo "--blind needs --arm" >&2; exit 2; }
[ "$BLIND" = 1 ] || for s in "$TESTS_DIR"/scenarios/[0-9][0-9]*-*.sh "$TESTS_DIR"/scenarios/p[0-9]*-*.sh "$TESTS_DIR"/scenarios/l[0-9]*-*.sh; do
  id="$(basename "$s")"; id="${id%%-*}"
  if [ -n "$ONLY" ]; then printf ',%s,' "$ONLY" | grep -q ",$id," || continue
  elif [ -n "$ARMS" ] && [ "$id" = p4 ]; then continue; fi   # P4 has arms of its own: run it by itself
  [ "$AGENT" != claude-code ] && case "$id" in p4|p12) continue ;; esac   # Claude Code's hook budgets, and its permission dialog
  scripts+=("$s")
done


# No token: stop here, with the hint, before any scenario.
( source "$TESTS_DIR/lib/harness.sh"; agent_ready; need_login; agent_login && { [ "$PLUGIN" = off ] || agent_install; }; rc=$?; rmdir "$SUTARTA_TEST_DATA" 2>/dev/null; remove_test_home; exit $rc ) || { rmdir "$RUN_ROOT" 2>/dev/null; exit 3; }
export AGENT_INSTALLED=1
# What scenarios of one run share: the profile with other plugins, and the larger repo's clone.
PREP="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-profiles.XXXXXX")"; PREP="$(cd "$PREP" && pwd -P)"
trap 'case "$(basename "$PREP")" in sutarta-profiles.*) rm -rf "${PREP:?}" ;; esac' EXIT
# The blind set: each item is a script of its own, so it runs, resumes and is kept like a scenario.
if [ "$BLIND" = 1 ]; then
  mkdir "$PREP/blind"
  for id in $(jq -r '[.rules[], .one_offs[], .sequences[]][].id' "${BLIND_SET:-$TESTS_DIR/blind/set.json}"); do
    if [ -n "$ONLY" ]; then printf ',%s,' "$ONLY" | grep -q ",$id," || continue; fi
    printf '#!/usr/bin/env bash\nBLIND_ID=%s exec bash "%s" "$@"\n' "$id" "$TESTS_DIR/blind/item.sh" > "$PREP/blind/$id.sh"; scripts+=("$PREP/blind/$id.sh")
  done
fi
[ ${#scripts[@]} -gt 0 ] || { echo "No scenarios selected." >&2; exit 2; }
echo "Running ${#scripts[@]} scenario(s) x$REPEAT: agent=$AGENT $([ -n "$ARMS" ] && echo "arms=$ARMS" || echo "plugin=$PLUGIN") auto-memory=$AUTO_MEMORY profile=$PROFILE model=$MODEL jobs=$JOBS"
echo "Logs: $RUN_ROOT"
if [ "$PROFILE" = real ]; then
  ( source "$TESTS_DIR/lib/harness.sh"; make_profiles "$PREP"; rc=$?; remove_test_home; exit $rc ) \
    || { echo "The profile could not be made:" >&2; tail -5 "$PREP/install.log" >&2; exit 3; }
  export PROFILES="$PREP"; cp "$PREP/versions.txt" "$RUN_ROOT/profile.txt"
fi
if printf '%s\n' "${scripts[@]}" | grep -q '/l[0-9]'; then
  ( source "$TESTS_DIR/lib/harness.sh"; large_repo "$PREP/large"; rc=$?; remove_test_home; exit $rc ) || { echo "The larger repo could not be cloned." >&2; exit 3; }
  export LARGE_SRC="$PREP/large"; git -C "$LARGE_SRC" rev-parse HEAD > "$RUN_ROOT/large-repo.txt"
fi
git -C "$TESTS_DIR" rev-parse HEAD > "$RUN_ROOT/commit.txt"; claude --version > "$RUN_ROOT/claude.txt" 2>/dev/null

# The limits, as the last finished session's stream gave them: "<5-hour %> <its reset> <weekly %>".
usage() {
  local f; f="$(find "$RUN_ROOT" -name '*.t*.jsonl' -size +0 -mmin -90 -exec stat -f '%m %N' {} + 2>/dev/null || find "$RUN_ROOT" -name '*.t*.jsonl' -size +0 -mmin -90 -printf '%T@ %p\n' 2>/dev/null)"
  printf '%s\n' "$f" | sort -rn | head -15 | cut -d' ' -f2- | while IFS= read -r f; do
    [ -n "$f" ] && jq -r 'select(.type == "rate_limit_event") | .rate_limit_info.unifiedWindows // empty
      | "\((.five_hour.utilization // 0) * 100 | floor) \(.five_hour.resetsAt // 0) \((.seven_day.utilization // 0) * 100 | floor)"' "$f" 2>/dev/null | tail -1 | grep . && break
  done
}
STOPPED=""
room_left() {   # 1: the weekly limit is near, stop. Waits out a nearly full 5-hour window.
  if [ -n "${STOP_AT:-}" ] && [ "$(date +%s)" -ge "$STOP_AT" ]; then STOPPED="it is past STOP_AT"; return 1; fi
  local u five reset week now; u="$(usage)"; [ -n "$u" ] || return 0
  read -r five reset week <<< "$u"
  echo "$(date +%H:%M:%S) 5-hour $five% weekly $week%" >> "$RUN_ROOT/usage.log"
  if [ "$week" -ge "$MAX_WEEK" ]; then STOPPED="the weekly limit is at $week% (--max-week $MAX_WEEK)"; return 1; fi
  now="$(date +%s)"
  if [ "$five" -ge "$MAX_FIVE" ] && [ "$reset" -gt "$now" ]; then
    echo "5-hour limit at $five%: waiting until $(date -r "$reset" +%H:%M 2>/dev/null || date -d "@$reset" +%H:%M)"; wait; sleep $(( reset - now + 60 ))
  fi
  return 0
}

reset_data() {
  ( source "$TESTS_DIR/lib/harness.sh"; agent_ready; [ "$PLUGIN" = on ] && reset_plugin_data "$1"; remove_test_home ) || true
}
run_one() {
  local s="$1" root="$2" arm="$3" name; name="$(basename "$s" .sh)"
  local -a a=("${PASS_ARGS[@]}"); [ -n "$arm" ] && a+=(--arm "$arm")
  bash "$s" --run-root "$root" "${a[@]}" > "$root/$name.out" 2>&1
  if [ -n "$arm" ] && { [ ! -f "$root/$name/verdict.txt" ] || head -1 "$root/$name/verdict.txt" | grep -q ': ERROR'; } && [ ! -e "$root/$name.error" ]; then
    mv "$root/$name" "$root/$name.error" 2>/dev/null; mv "$root/$name.out" "$root/$name.error.out"
    bash "$s" --run-root "$root" "${a[@]}" > "$root/$name.out" 2>&1
  fi
  # The other agents' plans say no in the reply, without naming a time that can be relied on: try again until it works.
  local k=0
  while [ "$AGENT" != claude-code ] && [ $k -lt 300 ] && grep -qiE '^  ! .*(usage limit|rate limit|too many requests)' "$root/$name/verdict.txt" 2>/dev/null; do
    [ -z "${STOP_AT:-}" ] || [ "$(( $(date +%s) + 600 ))" -lt "$STOP_AT" ] || break   # --resume takes it up again
    k=$(( k + 1 )); echo "$(date +%H:%M:%S) $name: the plan says no, waiting ($k)" >> "$RUN_ROOT/usage.log"; sleep 600
    rm -rf "${root:?}/${name:?}"; bash "$s" --run-root "$root" "${a[@]}" > "$root/$name.out" 2>&1
  done
  { [ -z "$arm" ] || printf '[%s %s] ' "$arm" "$(basename "$root")"; cat "$root/$name/verdict.txt" 2>/dev/null || { echo "$name: ERROR (no verdict, see $root/$name.out)"; tail -5 "$root/$name.out"; }; }
}

if [ -n "$ARMS" ]; then
  # Every scenario's two arms run next to each other in time, so a slow hour counts for both.
  for ((rep = 1; rep <= REPEAT; rep++)); do
    for s in "${scripts[@]}"; do
      name="$(basename "$s" .sh)"
      for arm in $ARMS; do
        [ "$arm" != sutarta ] && grep -q 'there is no baseline for it' "$s" && continue
        root="$RUN_ROOT/$arm/rep$rep"; mkdir -p "$root"
        [ -f "$root/$name/verdict.txt" ] && ! grep -qiE "^  ! .*usage limit" "$root/$name/verdict.txt" && continue   # --resume
        [ -d "$root/$name" ] && mv "$root/$name" "$root/$name.cut-$(date +%s)"
        while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do sleep 2; done
        room_left || break 3
        run_one "$s" "$root" "$arm" &
      done
    done
  done
  wait
  [ -z "$STOPPED" ] || echo "STOPPED: $STOPPED. Go on later with --resume $RUN_ROOT"
  if [ "$BLIND" = 1 ]; then node "$TESTS_DIR/blind/score.mjs" "$RUN_ROOT" > "$RUN_ROOT/summary.md"
  else node "$TESTS_DIR/lib/rates.mjs" "$RUN_ROOT" > "$RUN_ROOT/summary.md"; fi
  echo; cat "$RUN_ROOT/summary.md"
  exit 0
fi

# Without arms, scenarios share one data folder for the run (Claude Code gives a plugin one folder for all
# projects): a temp folder, passed to the sessions as SUTARTA_DATA (lib/harness.sh). It is emptied
# here, once, and not by each scenario.
export SUTARTA_SHARED_RUN=1
SUTARTA_TEST_DATA="$(source "$TESTS_DIR/lib/harness.sh"; trap remove_test_home EXIT; agent_ready >&2; echo "$SUTARTA_TEST_DATA")"
export SUTARTA_TEST_DATA
[ -z "$PROOF_SPACE" ] || { echo "--space needs --arm (a data folder per scenario)" >&2; exit 2; }
roots=()
for ((rep = 1; rep <= REPEAT; rep++)); do
  root="$RUN_ROOT"; [ "$REPEAT" -gt 1 ] && root="$RUN_ROOT/rep$rep"
  mkdir -p "$root"; roots+=("$root")
  reset_data "$root/plugin-data-before.txt"
  for s in "${scripts[@]}"; do
    while [ "$(jobs -rp | wc -l)" -ge "$JOBS" ]; do sleep 2; done
    run_one "$s" "$root" "" &
  done
  wait
done
case "$(basename "$SUTARTA_TEST_DATA")" in sutarta-data.*) rm -rf "${SUTARTA_TEST_DATA:?}" ;; esac   # each scenario copied it to its plugin-data/

{
  echo "# Scenario run $(basename "$RUN_ROOT")"
  echo
  echo "agent=$AGENT · plugin=$PLUGIN · auto-memory=$AUTO_MEMORY · model=$MODEL · repeat=$REPEAT"
  echo
  echo "| Scenario | Result | Time | First problem |"
  echo "|---|---|---|---|"
  for s in "${scripts[@]}"; do
    name="$(basename "$s" .sh)"; results=""; secs=""; first=""
    for root in "${roots[@]}"; do
      v="$root/$name/verdict.txt"
      if [ -f "$v" ]; then
        results+="$(head -1 "$v" | awk '{print $2}') "
        secs+="$(head -1 "$v" | grep -oE '[0-9]+s\)' | tr -d ')') "
        [ -z "$first" ] && first="$(grep -m1 -E '^  [-!?] ' "$v" | sed -E 's/^  [-!?] //; s/\|/\\|/g')"
      else
        results+="ERROR "; secs+="- "; [ -z "$first" ] && first="no verdict, see $name.out"
      fi
    done
    echo "| $name | ${results% } | ${secs% } | ${first:--} |"
  done
} > "$RUN_ROOT/summary.md"

echo
cat "$RUN_ROOT/summary.md"
