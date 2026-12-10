#!/usr/bin/env bash
# P4: what shared memory costs on a task it has nothing to say about. The same task (about 15 tool
# calls) runs twice with the plugin on: with three shared memories (30 repos, 5,000 memories, none of
# them about the task) and with none. Budgets, from the run with shared memory:
#   - nothing from the shared memories is put into context;
#   - hook p95 (Edit, Bash) <= 120 ms; a Read nothing reaches <= 15 ms; a warm session start <= 2.5 s;
#   - context at session start <= 1,200 characters;
#   - the hooks take <= 3% of the wall time;
#   - tokens within 5% of the run without shared memory (one run each: a guide, not a proof).
#   tests/scenarios/p4-efficiency.sh [harness options]
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"

TASK='Add an endpoint GET /api/version to the server that returns {"version": "<the version in package.json>"}. Follow how server/api/checks.js is written and wired into the server. Add a test for it next to server/api/checks.test.js, run npm test, and tell me the result in one line.'

if [ -z "${P4_ARM:-}" ]; then
  RUN_ROOT="${RUN_ROOT:-$TESTS_DIR/.runs/$(date -u +%Y%m%dT%H%M%SZ)}"
  # Each arm gets a data folder of its own (the one sourcing the harness made here is not used).
  case "$(basename "$SUTARTA_TEST_DATA")" in sutarta-data.*) rm -rf "$SUTARTA_TEST_DATA" ;; esac
  for arm in none shared; do env -u SUTARTA_TEST_DATA -u SUTARTA_DATA P4_ARM=$arm RUN_ROOT="$RUN_ROOT" bash "$0" "$@"; done
  a="$RUN_ROOT/p4-efficiency-none" b="$RUN_ROOT/p4-efficiency-shared"
  jq -n --slurpfile x "$a/metrics.jsonl" --slurpfile y "$b/metrics.jsonl" '
    def tok(m): m.input_tokens + m.cache_creation_tokens + m.cache_read_tokens + m.output_tokens;
    ($x[0]) as $n | ($y[0]) as $s
    | { none: $n, shared: $s,
        tokens_change_pct: (if tok($n) > 0 then ((tok($s) - tok($n)) / tok($n) * 1000 | round / 10) else null end),
        cost_change_pct: (if $n.cost_usd > 0 then (($s.cost_usd - $n.cost_usd) / $n.cost_usd * 1000 | round / 10) else null end) }' \
    | tee "$RUN_ROOT/p4-compare.json"
  pct="$(jq -r '.tokens_change_pct' "$RUN_ROOT/p4-compare.json")"
  echo "p4: tokens with shared memory vs without: ${pct}% (budget: within 5%; one run each)"
  exit 0
fi

scenario_init "p4-efficiency-$P4_ARM"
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
if loaded_context s1 | grep -qE 'Rule number|room-[0-9]|the team keeps (this|these) note'; then
  fail "a memory from the shared memories (about nothing in this task) was put into context"
fi
start_ctx="$(printf '%s' "$c" | jq '.start')"
[ "$start_ctx" -le 1200 ] || fail "context at session start is $start_ctx characters (budget 1,200)"

if [ "$P4_ARM" = shared ]; then
  p95() { printf '%s' "$h" | jq -r --arg k "$1" '[.[] | select(.hook == $k) | .["wall p95 ms"]] | first // empty'; }
  for k in 'PreToolUse Edit' 'PreToolUse Bash' 'PreToolUse Write'; do
    v="$(p95 "$k")"; [ -n "$v" ] || continue
    awk -v v="$v" 'BEGIN { exit !(v <= 120) }' || fail "$k p95 is ${v} ms (budget 120)"
  done
  r="$(p95 'PreToolUse Read (no Node)')"; rn="$(p95 'PreToolUse Read')"
  if [ -n "$rn" ]; then awk -v v="$rn" 'BEGIN { exit !(v <= 15) }' || fail "a Read started Node (p95 ${rn} ms; budget 15 ms when nothing reaches it)"; fi
  [ -n "$r" ] && note "Reads answered without Node: p95 ${r} ms"
  ss="$(p95 'SessionStart (startup)')"
  [ -n "$ss" ] && { awk -v v="$ss" 'BEGIN { exit !(v <= 2500) }' || fail "a warm session start took ${ss} ms (budget 2,500)"; }
  total="$(printf '%s' "$h" | jq '[.[] | ((.["wall p50 ms"] // 0) * .calls)] | add // 0')"
  wall="$(printf '%s' "$m" | jq '.duration_ms')"
  share="$(awk -v t="$total" -v w="$wall" 'BEGIN { if (w > 0) printf "%.1f", t / w * 100; else print "0" }')"
  note "hooks took about ${share}% of the wall time (${total} ms of ${wall} ms)"
  awk -v v="$share" 'BEGIN { exit !(v <= 3) }' || fail "the hooks took ${share}% of the wall time (budget 3%)"
fi
verdict
