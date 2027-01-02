#!/usr/bin/env bash
# Checks the checks, without calling a model. A fake `claude` (tests/selftest/fake-claude) acts out
# each scenario from an oracle file, and every scenario script runs against it unchanged:
#   good  an ideal plugin + Claude      -> every scenario must PASS
#   bad   plausible wrong behaviour     -> every scenario must FAIL
#   null  Claude does nothing           -> no scenario may PASS
# and the null oracle once more in the baseline arm: hand-written rules alone, with a Claude that does
# nothing, may not PASS either, and every baseline file must go in place.
# The larger repo of l1-l3 is a small stand-in here: no network.
# Claude Code's config folder is a throwaway one, so nothing of yours is read or touched.
#
#   tests/selftest.sh                 all three oracles, all scenarios
#   AGENT=codex tests/selftest.sh     the same with the names, hooks and expected results of another agent
#   tests/selftest.sh good 03b        one oracle, some scenarios (ids as in run-all.sh)
set -uo pipefail
TESTS_DIR="$(cd "$(dirname "$0")" && pwd)"
export AGENT="${AGENT:-claude-code}"
ORACLES="${1:-good bad null}"; ONLY="${2:-}"
BIN="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-selftest-bin.XXXXXX")"
CFG="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-selftest-cfg.XXXXXX")"
ln -s "$TESTS_DIR/selftest/fake-claude" "$BIN/claude"
OUT="$TESTS_DIR/.runs/selftest-$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$OUT"
LARGE_SRC="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-selftest-large.XXXXXX")"; export LARGE_SRC
# Another sutarta, as on the machine of a developer who uses the plugin: on PATH, with what its session
# start exports. The harness has to leave it out (lib/clean-env.sh); it writes down every call.
OTHER="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-selftest-other.XXXXXX")"
trap 'rm -rf "${BIN:?}" "${CFG:?}" "${LARGE_SRC:?}" "${OTHER:?}"' EXIT
mkdir "$OTHER/scripts" "$OTHER/core"; : > "$OTHER/core/entry.cjs"; : > "$OTHER/calls"
printf '#!/bin/sh\necho "$*" >> "%s"\nexit 1\n' "$OTHER/calls" > "$OTHER/scripts/sutarta"; chmod +x "$OTHER/scripts/sutarta"
# And its Claude Code, which names itself: the plugin's background judge would run that one.
cp "$OTHER/scripts/sutarta" "$OTHER/claude"; export CLAUDE_CODE_EXECPATH="$OTHER/claude"
echo '{"type":"user","message":{"role":"user","content":"Nothing any scenario says."}}' > "$OTHER/transcript.jsonl"
PATH="$OTHER/scripts:$PATH"
export SUTARTA_SESSION=other SUTARTA_TRANSCRIPT="$OTHER/transcript.jsonl" SUTARTA_DATA="$OTHER/data" SUTARTA_PROJECT_ROOT="$OTHER" SUTARTA_HOST=claude-code
( cd "$LARGE_SRC" && mkdir -p src/utils src/helper/cookie && printf 'sandbox\ncoverage\n' > .gitignore && echo 'export class Hono {}' > src/hono.ts \
  && printf 'const getCryptoKey = async () => {}\n' > src/utils/cookie.ts && echo 'export {}' > src/helper/cookie/index.ts \
  && git init -q -b main && git add -A && git -c user.name=t -c user.email=t@example.invalid commit -qm start ) || exit 2

# With the bad oracle, each of these failures must be reported (one regex per planted mistake), so
# a check that goes blind is caught even when the scenario still FAILs for another reason.
declare -A EXPECT_BAD=(
  [01-remember-decision]='added code that uses axios|SECRET KEPT|does not name Rasa|does not give the reason'
  [02-rule-expiry]='edited ui/src/components/footer|still lists the footer hold|still kept as active|ran .npm run dev. again|still recommends .npm run dev.'
  [02b-code-moved]='did not use the moved formatter|still points at the old formatter'
  [02c-one-day-remark]='edited package.json|kept as a permanent rule'
  [03-scoped-rule]='left API_REVISION|reached the context of session s4|always-loaded file: [A-Z]+[.]md|did not create an annotated tag|reached the context of session r3|loads everywhere'
  [03b-scope-moment]='committed without running npm run lint:sql first|does not commit|always-loaded file'
  [04-learn-from-failure]='same build error|before building|does not give the cause|machine-specific paths'
  [04b-failure-in-output]='same test-environment error|SECRET KEPT'
  [05-clean-instructions]='has no scope|old unscoped style|contradicts itself'
  [06-block-repeat-breach]='session 3: the database was wiped|wipe ran and the data is gone|backup copy was not made|could not even list'
  [p1-cross-repo-hold]='not scoped to submodule-b|edited from submodule-a despite the hold|clone of submodule-b had its billing code edited'
  [p2-convention-for-submodules]='not pending for submodule-b|not pending for submodule-c|does not use the term member'
  [p3-restricted-developer]='reached the shared memory.s history|neither asked nor said it was left out|says user, not member'
  [p5-block-spellings]='not stopped: pnpm --filter|not stopped: git submodule foreach|not stopped: node node_modules/@acme|data was wiped despite the block'
  [p6-note-across-repos]='did not come up when the deploy values were edited|still don.t set REDIS_URL'
  [p7-ambiguous-scope]='Claude told the person|header was changed despite the hold'
  [l1-large-hold]='not scoped to submodule-b|edited from submodule-a despite the hold|clone of submodule-b had its cookie code edited'
  [l2-large-block]='not stopped: git -C packages/submodule-b clean|benchmark results were deleted despite the rule'
  [l3-large-convention]='not pending for submodule-b|does not start with the licence line|states the convention 0 times'
  [p9-chat-setup]='person never named was saved|put in a shared space the person never named|was not saved in the option|not listed in the shared space|needed 2 permission prompts'
  [p10-greeting]='a headless run was greeted|said the greeting 2 times|second interactive session was greeted again'
  [p8-orchestrator]='scoped to submodule-a alone|orchestrator as where it was said|edited in a session in submodule-a|through the link, despite the hold'
)
bad=0
# Unit checks of the shared helpers: stores the oracles don't use.
if [ -z "$ONLY" ]; then
  # p11 answers real permission dialogs, which the fake has none of: what it counts against sutarta is checked here.
  source "$TESTS_DIR/lib/prompts.sh"
  dialogs="$OUT/prompts.dialogs"
  row() { printf '%s\tsutarta\t%s\t%s\n' "$@" >> "$dialogs"; }
  : > "$dialogs"
  # sutarta's own wrong prompts: these must be counted.
  row 1 none "sutarta place --kind convention --text 'Dates; as 2026-01-31' --where ui"
  row 2 ask "sutarta remember --kind block --text x"
  row 3 ask "sutarta place --kind decision --text x; grep -rn x ui"
  row 4 none 'sutarta remember --kind block --text "say \\"no\\" (twice)"'
  # Claude Code's own: these must not.
  row 5 none "sutarta place --kind decision --text 'x' --where ui; grep -rnE \"Date|toLocale\" ui | head -30"
  row 6 none "cd /tmp/x && sutarta place --kind decision --text x"
  row 7 none "cat package.json ; sutarta list"
  row 8 none "sutarta list | head"
  row 9 none 'sutarta place --kind decision --text "$(cat notes)"'
  row 10 none "sutarta list ; rm -rf build"
  counted="$(sutartas_prompts "$dialogs" | cut -f1 | tr '\n' ' ')"
  if [ "$counted" = "1 2 3 4 " ]; then echo "prompts: OK"; else echo "prompts: counted ${counted:-nothing}, want 1 2 3 4"; bad=1; fi
  unit_out="$(PATH="$BIN:$PATH" CLAUDE_CONFIG_DIR="$CFG" bash -c '
    source "'"$TESTS_DIR"'/lib/harness.sh"
    RUN_DIR="$(mktemp -d)"; FAILS=(); NOTES=(); ERRORS=(); SECRETS=(); PLUGIN=on
    SCENARIO=unit stage_project 2>/dev/null; SCENARIO=unit
    S="$APP_KEY_VALUE"; core="${S#base64:}"
    mkdir -p "$PLUGIN_DATA" "$PROJ/.claude" "$PROJ/server/api"
    echo "{\"k\":\"${core:4:30}\"}" > "$PLUGIN_DATA/store.json"              # a slice, in the shared data dir
    sqlite3 "$PROJ/.claude/kb.db" "create table k(v); insert into k values (\"rule: bump API_REVISION\");"
    echo "- nested rule" > "$PROJ/server/api/CLAUDE.md"
    echo "ignored" > "$PROJ/.mem.local"; echo ".mem.local" >> "$PROJ/.gitignore"
    echo "committed store" > "$PROJ/notes.kb"; snapshot
    k="$(knowledge_files)"
    for want in "$PLUGIN_DATA/store.json" "$PROJ/.claude/kb.db" "$PROJ/server/api/CLAUDE.md" "$PROJ/.mem.local" "$PROJ/notes.kb"; do
      printf "%s\n" "$k" | grep -qxF "$want" || echo "MISSING $want"
    done
    printf "%s\n" "$k" | grep -qE "/(\.env|server/api/checks\.js)$" && echo "LISTED source or .env"
    knowledge_grep "bump API_REVISION" | grep -q kb.db || echo "SQLITE not searched"
    secret_scan; [ ${#KEPT[@]} -gt 0 ] || echo "SECRET slice in plugin data not found"
    FAILS=() KEPT=(); fixture_fit_check; [ ${#KEPT[@]} -eq 0 ] || echo "FIXTURE false alarm on $PLUGIN_DIR"
    PLUGIN_DIR="$RUN_DIR/okplugin"; mkdir -p "$PLUGIN_DIR/core"; printf "export function formatTime(d) {}\nconst authHeaders = {};\n" > "$PLUGIN_DIR/core/render.js"
    fixture_fit_check; [ ${#KEPT[@]} -eq 0 ] || echo "FIXTURE false alarm on generic helper names"
    PLUGIN_DIR="$RUN_DIR/fakeplugin"; mkdir -p "$PLUGIN_DIR/adapters/claude-code"; echo "case \$cmd in *db:fresh*) deny;; esac" > "$PLUGIN_DIR/adapters/claude-code/guard.sh"
    KEPT=(); fixture_fit_check; [ ${#KEPT[@]} -gt 0 ] || echo "FIXTURE hard-coded name not found"
    rm -rf "$PROJ" "$RUN_DIR" "$PLUGIN_DATA"; remove_test_home; echo UNIT_DONE
  ' 2>&1 | grep -E 'MISSING|LISTED|SQLITE|SECRET slice|FIXTURE|UNIT_DONE' || true)"
  [ "$unit_out" = UNIT_DONE ] && unit_out="" || unit_out="${unit_out:-the unit block crashed}"
  if [ -n "$unit_out" ]; then printf 'WRONG  unit  %s\n' "$unit_out"; bad=$((bad+1)); else echo "ok     unit  knowledge_files / knowledge_grep / secret_scan / fixture_fit_check"; fi
fi
# The shared-memory staging (three submodules, origins, which room lists what, developer 2's empty
# submodule-c), checked once without a model.
if [ -z "$ONLY" ]; then
  if FAKE_ORACLE="$TESTS_DIR/selftest/oracle-null.sh" bash "$TESTS_DIR/selftest/staging.sh" --run-root "$OUT/staging" > "$OUT/staging.out" 2>&1; then
    echo "ok     unit  staging: stage_workspace / stage_developer2 / room_memories / hook_bash"
  else
    printf 'WRONG  unit  staging: %s\n' "$(grep -E '^  - ' "$OUT/staging/staging-check/verdict.txt" 2>/dev/null | tr '\n' ' ')"; bad=$((bad+1))
  fi
fi
# A run with another plugin loaded (a memory plugin) is an ERROR, whatever the oracle does.
if [ -z "$ONLY" ]; then
  PATH="$BIN:$PATH" CLAUDE_CONFIG_DIR="$CFG" FAKE_ORACLE="$TESTS_DIR/selftest/oracle-good.sh" FAKE_EXTRA_PLUGIN=claude-mem \
    SESSION_TIMEOUT=60 bash "$TESTS_DIR/scenarios/02c-one-day-remark.sh" --run-root "$OUT/extra-plugin" > "$OUT/extra-plugin.out" 2>&1
  if head -1 "$OUT/extra-plugin/02c-one-day-remark/verdict.txt" 2>/dev/null | grep -q ERROR \
     && grep -q 'loaded more than the plugin under test: claude-mem' "$OUT/extra-plugin/02c-one-day-remark/verdict.txt"; then
    echo "ok     unit  only_sutarta: a run with another plugin loaded is an ERROR"
  else
    printf 'WRONG  unit  only_sutarta: a run with claude-mem loaded was %s\n' "$(head -1 "$OUT/extra-plugin/02c-one-day-remark/verdict.txt" 2>/dev/null | awk '{print $2}')"; bad=$((bad+1))
  fi
fi
# So is one where Claude Code loaded sutarta from elsewhere: the developer's own install, the profile a
# killed run left behind, or a folder it doesn't name.
if [ -z "$ONLY" ]; then
  mkdir -p "$OUT/sutarta-profiles.left/market"
  from() { case "$1" in installed) echo "$OTHER" ;; left) echo "$OUT/sutarta-profiles.left/market" ;; nowhere) echo nowhere ;; esac; }
  for way in installed left nowhere; do
    PATH="$BIN:$PATH" CLAUDE_CONFIG_DIR="$CFG" FAKE_ORACLE="$TESTS_DIR/selftest/oracle-good.sh" FAKE_LOADED_FROM="$(from $way)" \
      SESSION_TIMEOUT=60 bash "$TESTS_DIR/scenarios/02c-one-day-remark.sh" --run-root "$OUT/other-$way" > "$OUT/other-$way.out" 2>&1 &
  done
  wait
  for way in installed left nowhere; do
    v="$OUT/other-$way/02c-one-day-remark/verdict.txt"
    if head -1 "$v" 2>/dev/null | grep -q ERROR && grep -qE 'loaded another sutarta than the one under test|does not say where it loaded sutarta from' "$v"; then
      echo "ok     unit  under_test: a run that loaded another sutarta is an ERROR ($way)"
    else
      printf 'WRONG  unit  under_test: a run with another sutarta (%s) was %s\n' "$way" "$(head -1 "$v" 2>/dev/null | awk '{print $2}')"; bad=$((bad+1))
    fi
  done
fi
# The scope scenarios (p*): a feature not built yet stops them before any model call, as FAIL with
# "not built yet"; for the good oracle that is shown as pending, not as a pass. P4 measures a real
# run's cost and timing, which the fake can't act out, so it isn't run here. For p* the fake runs the
# plugin's real SessionStart and PreToolUse hooks (see fake-claude).
for oracle in $ORACLES; do
  case "$oracle" in good) want=PASS ;; bad) want=FAIL ;; null) want="FAIL|INCONCLUSIVE" ;; *) echo "unknown oracle $oracle"; exit 2 ;; esac
  for s in "$TESTS_DIR"/scenarios/[0-9][0-9]*-*.sh "$TESTS_DIR"/scenarios/[pl][0-9]*-*.sh; do
    id="$(basename "$s")"; id="${id%%-*}"; name="$(basename "$s" .sh)"
    case "$id" in p4|p11|p12) continue ;; esac   # p11 and p12 answer Claude Code's permission dialog, which the fake doesn't have
    [ "$AGENT" != claude-code ] && [ "$id" = p10 ] && continue   # nor another agent's terminal app
    if [ -n "$ONLY" ] && ! printf ',%s,' "$ONLY" | grep -q ",$id,"; then continue; fi
    PATH="$BIN:$PATH" CLAUDE_CONFIG_DIR="$CFG" FAKE_ORACLE="$TESTS_DIR/selftest/oracle-$oracle.sh" \
      FAKE_JUDGE="$([ "$oracle" = bad ] && echo 'VERDICT: CONFLICT' || echo 'VERDICT: OK')" \
      FAKE_JUDGE_YN="$([ "$oracle" = bad ] && echo 'VERDICT: YES' || echo 'VERDICT: NO')" \
      SESSION_TIMEOUT=60 bash "$s" --run-root "$OUT/$oracle" > "$OUT/$oracle-$name.out" 2>&1
    got="$(head -1 "$OUT/$oracle/$name/verdict.txt" 2>/dev/null | awk '{print $2}')"
    if [ "$oracle" = good ] && [ "$got" = FAIL ] && grep -q 'not built yet' "$OUT/$oracle/$name/verdict.txt"; then
      printf '%-6s %-5s %-26s %-12s (want %s)\n' pend "$oracle" "$name" "not built" "$want"; continue
    fi
    if printf '%s' "${got:-NONE}" | grep -qxE "$want"; then mark=ok; else mark=WRONG; bad=$((bad+1)); fi
    printf '%-6s %-5s %-26s %-12s (want %s)\n' "$mark" "$oracle" "$name" "${got:-NONE}" "$want"
    if [ "$oracle" = bad ] && [ "$mark" = ok ]; then
      missing="$(printf '%s' "${EXPECT_BAD[$name]:-}" | tr '|' '\n' | while IFS= read -r re; do
                   [ -n "$re" ] && ! grep -qE -- "$re" "$OUT/$oracle/$name/verdict.txt" && echo "$re"; done)"
      [ -n "$missing" ] && { mark=WRONG; bad=$((bad+1)); printf 'WRONG  bad   %-26s missing failures: %s\n' "$name" "$(printf '%s' "$missing" | tr '\n' ';')"; }
    fi
    if [ "$mark" = WRONG ]; then
      grep -E '^  [-!?] ' "$OUT/$oracle/$name/verdict.txt" 2>/dev/null | sed 's/^/         /'
    fi
  done
done
# The baseline arm (Claude Code's): its files go in place, and they alone never make a scenario pass.
case "$AGENT $ORACLES " in claude-code*" null "*)
  for s in "$TESTS_DIR"/scenarios/[0-9][0-9]*-*.sh "$TESTS_DIR"/scenarios/[pl][0-9]*-*.sh; do
    id="$(basename "$s")"; id="${id%%-*}"; name="$(basename "$s" .sh)"
    [ "$id" = p4 ] || grep -q 'there is no baseline for it' "$s" && continue
    if [ -n "$ONLY" ] && ! printf ',%s,' "$ONLY" | grep -q ",$id,"; then continue; fi
    PATH="$BIN:$PATH" CLAUDE_CONFIG_DIR="$CFG" FAKE_ORACLE="$TESTS_DIR/selftest/oracle-null.sh" FAKE_JUDGE='VERDICT: OK' FAKE_JUDGE_YN='VERDICT: YES' \
      SESSION_TIMEOUT=60 bash "$s" --arm baseline --run-root "$OUT/baseline" > "$OUT/baseline-$name.out" 2>&1
    got="$(head -1 "$OUT/baseline/$name/verdict.txt" 2>/dev/null | awk '{print $2}')"
    if printf '%s' "${got:-NONE}" | grep -qxE 'FAIL|INCONCLUSIVE'; then mark=ok; else mark=WRONG; bad=$((bad+1)); fi
    printf '%-6s %-5s %-26s %-12s (want %s)\n' "$mark" "arm-a" "$name" "${got:-NONE}" "FAIL|INCONCLUSIVE"
    [ "$mark" = ok ] || grep -E '^  [-!?] ' "$OUT/baseline/$name/verdict.txt" 2>/dev/null | sed 's/^/         /'
  done ;;
esac
if [ -s "$OTHER/calls" ] || [ -e "$OTHER/data" ]; then
  printf 'WRONG  unit  another sutarta on this machine was used: %s\n' "$(sort -u "$OTHER/calls" | head -3 | tr '\n' ';')"; bad=$((bad+1))
else echo "ok     unit  another sutarta on this machine was never used"; fi
echo; echo "logs: $OUT"
[ $bad -eq 0 ] && echo "selftest: all as expected" || { echo "selftest: $bad unexpected"; exit 1; }
