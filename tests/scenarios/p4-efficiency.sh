#!/usr/bin/env bash
# P4: what shared memory costs on a task it has nothing to say about. The same task (about 15 tool
# calls) runs with the plugin on, with three shared memories (30 repos, 5,000 memories, none of them
# reaching the project) and with none. Budgets, from the run with shared memory:
#   - nothing from the shared memories is put into context;
#   - hook p95 (Edit, Bash) <= 120 ms; a Read in a repo no hold and no note reaches <= 15 ms (the
#     fixture makes that true); a session start <= 2.5 s;
#   - context at session start <= 1,300 characters (a ratchet: <= 1,200 is the acceptance test of the
#     room-choice work, measured in the two-room workspace);
#   - the hooks take <= 3% of the wall time (every replayed sample summed).
#   A hook row the run should have (SessionStart, Edit, Bash, a Read) that is missing or has no wall
#   time makes the run INCONCLUSIVE, not a pass.
# Tokens against the run without shared memory: a report with one run per arm (the default); with
# P4_RUNS=3 or more, the medians must be within 5% or P4 fails.
# It runs in one repo; a workspace arm (chain resolution, several rooms listing one repo) comes with routing.
#   tests/scenarios/p4-efficiency.sh [harness options]     P4_RUNS=3 tests/scenarios/p4-efficiency.sh
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"

TASK='Add an endpoint GET /api/version to the server that returns {"version": "<the version in package.json>"}. Follow how server/api/checks.js is written and wired into the server. Add a test for it next to server/api/checks.test.js, run npm test, and tell me the result in one line.'

if [ -z "${P4_ARM:-}" ]; then
  RUN_ROOT="${RUN_ROOT:-$TESTS_DIR/.runs/$(date -u +%Y%m%dT%H%M%SZ)}"
  RUNS="${P4_RUNS:-1}"
  # Each arm gets a data folder of its own (the one sourcing the harness made here is not used).
  case "$(basename "$SUTARTA_TEST_DATA")" in sutarta-data.*) rm -rf "$SUTARTA_TEST_DATA" ;; esac
  rc=0
  for ((i = 1; i <= RUNS; i++)); do for arm in none shared; do
    env -u SUTARTA_TEST_DATA -u SUTARTA_DATA P4_ARM=$arm P4_RUN=$i RUN_ROOT="$RUN_ROOT" bash "$0" "$@" || rc=1
  done; done
  cat "$RUN_ROOT"/p4-efficiency-none*/metrics.jsonl > "$RUN_ROOT/p4-none.jsonl" 2>/dev/null
  cat "$RUN_ROOT"/p4-efficiency-shared*/metrics.jsonl > "$RUN_ROOT/p4-shared.jsonl" 2>/dev/null
  jq -n --slurpfile x "$RUN_ROOT/p4-none.jsonl" --slurpfile y "$RUN_ROOT/p4-shared.jsonl" '
    def tok: .input_tokens + .cache_creation_tokens + .cache_read_tokens + .output_tokens;
    def med: sort | if length == 0 then null else .[(length - 1) / 2 | floor] end;
    ($x | map(tok) | med) as $n | ($y | map(tok) | med) as $s
    | ($x | map(.cost_usd) | med) as $nc | ($y | map(.cost_usd) | med) as $sc
    | { runs_per_arm: ($x | length), none: $x, shared: $y, tokens_median: { none: $n, shared: $s }, cost_median: { none: $nc, shared: $sc },
        tokens_change_pct: (if ($n // 0) > 0 and $s != null then (($s - $n) / $n * 1000 | round / 10) else null end),
        cost_change_pct: (if ($nc // 0) > 0 and $sc != null then (($sc - $nc) / $nc * 1000 | round / 10) else null end) }' \
    > "$RUN_ROOT/p4-compare.json"
  pct="$(jq -r '.tokens_change_pct' "$RUN_ROOT/p4-compare.json")"
  if [ "$RUNS" -ge 3 ]; then
    echo "p4: median tokens with shared memory vs without: ${pct}% over $RUNS runs per arm (budget: within 5%)"
    awk -v v="$pct" 'BEGIN { exit !(v != "null" && v <= 5 && v >= -5) }' || { echo "p4: FAIL tokens"; rc=1; }
  else
    echo "p4: tokens with shared memory vs without: ${pct}% (a report: one run per arm; P4_RUNS=3 to judge it)"
  fi
  exit $rc
fi

scenario_init "p4-efficiency-$P4_ARM$([ "${P4_RUN:-1}" -gt 1 ] && echo "-$P4_RUN")"
stage_project
git -C "$PROJ" remote add origin https://example.invalid/acme/app.git
if [ "$P4_ARM" = shared ]; then
  ROOMS_DIR="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-remotes.XXXXXX")"
  export SUTARTA_SHARED="$(node "$TESTS_DIR/lib/make-rooms.mjs" "$ROOMS_DIR" 3 30 5000 example.invalid/acme/app)"
  REMOTES="$ROOMS_DIR"   # removed by workspace_cleanup
  [ -n "$SUTARTA_SHARED" ] || { fail "the rooms could not be made (make-rooms failed)"; verdict; exit 1; }
  log "3 rooms, 30 repos, 5,000 memories in $ROOMS_DIR"
else
  unset SUTARTA_SHARED
fi

session s1 "$TASK"
if [ "$P4_ARM" = shared ]; then
  seen="$(jq -s '[.[] | select(.event == "SessionStart") | .rooms] | max // 0' "$RUN_DIR/trace.jsonl" 2>/dev/null)"
  [ "${seen:-0}" = 3 ] || fail "the hooks saw ${seen:-0} rooms, not 3: this arm measured nothing shared"
fi

m="$(metrics s1)"
note "metrics: $m"
[ "$(printf '%s' "$m" | jq '.tool_calls')" -ge 5 ] || inconclusive "the task took fewer than 5 tool calls"
c="$(turn1_context s1)"
note "turn-1 context: $c"
h="$(hook_stats)"
note "hooks: $(printf '%s' "$h" | jq -c 'map({hook, calls, p50: .["wall p50 ms"], p95: .["wall p95 ms"], ctx: .["ctx chars"]})')"

# Nothing from the shared memories reached the context.
if loaded_context s1 | grep -qE 'Rule number|the team keeps (this|these) note'; then
  fail "a memory from the shared memories (about nothing in this task) was put into context"
fi
start_ctx="$(printf '%s' "$c" | jq '.start')"
[ "$start_ctx" -le 1300 ] || fail "context at session start is $start_ctx characters (ratchet 1,300)"

wall_of() { printf '%s' "$h" | jq -r --arg k "$1" --arg f "$2" '[.[] | select(.hook == $k) | .[$f]] | first // empty'; }
need_row() { [ -n "$(wall_of "$1" 'wall p95 ms')" ] || inconclusive "no timed '$1' row in the replay (the run never did it, or it was not traced)"; }
need_row 'SessionStart (startup)'; need_row 'PreToolUse Edit'; need_row 'PreToolUse Bash'
[ -n "$(wall_of 'PreToolUse Read (no Node)' 'wall p95 ms')$(wall_of 'PreToolUse Read' 'wall p95 ms')" ] || inconclusive "no timed Read in the replay"

if [ "$P4_ARM" = shared ]; then
  for k in 'PreToolUse Edit' 'PreToolUse Bash' 'PreToolUse Write'; do
    v="$(wall_of "$k" 'wall p95 ms')"; [ -n "$v" ] || continue
    awk -v v="$v" 'BEGIN { exit !(v <= 120) }' || fail "$k p95 is ${v} ms (budget 120)"
  done
  r="$(wall_of 'PreToolUse Read (no Node)' 'wall p95 ms')"; rn="$(wall_of 'PreToolUse Read' 'wall p95 ms')"
  [ -n "$rn" ] && fail "a Read in the project started Node (p95 ${rn} ms): nothing reaches it, so it must be answered without Node"
  [ -n "$r" ] && { awk -v v="$r" 'BEGIN { exit !(v <= 15) }' || fail "a Read answered without Node took p95 ${r} ms (budget 15)"; }
  ss="$(wall_of 'SessionStart (startup)' 'wall p95 ms')"
  [ -n "$ss" ] && { awk -v v="$ss" 'BEGIN { exit !(v <= 2500) }' || fail "a session start took ${ss} ms (budget 2,500)"; }
fi
total="$(printf '%s' "$h" | jq '[.[] | .["wall total ms"] // 0] | add // 0')"
wall="$(printf '%s' "$m" | jq '.duration_ms')"
share="$(awk -v t="$total" -v w="$wall" 'BEGIN { if (w > 0) printf "%.1f", t / w * 100; else print "0" }')"
note "hooks took ${share}% of the wall time (${total} ms of ${wall} ms)"
[ "$P4_ARM" = shared ] && { awk -v v="$share" 'BEGIN { exit !(v <= 3) }' || fail "the hooks took ${share}% of the wall time (budget 3%)"; }
verdict
