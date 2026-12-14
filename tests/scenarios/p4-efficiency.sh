#!/usr/bin/env bash
# P4: what shared memory costs on a task it has nothing to say about. The same task (five fixed steps,
# one tool call each: two Reads, two Edits of existing files, one shell command, so the replay always
# has a Read, an Edit and a Bash row) runs three ways: without the plugin (stock), with the plugin and no
# shared memory (none), and with three shared memories (shared: 30 repos, 5,000 memories, none of them
# reaching the project). Budgets (the owner's, fixed figures), from the run
# with shared memory:
#   - nothing from the shared memories is put into context, and the hooks inject at most 300
#     characters after the session start (asserted from the trace);
#   - a before-tool hook (Edit, Bash, Write) p95 <= 120 ms; a Read in a repo no hold and no note
#     reaches <= 15 ms, without Node (one synthetic Read is added to the replay, so it is always
#     measured); a warm session start (replayed after a pass that isn't measured) <= 300 ms;
#   - no Node start after a plain read (a Read, or a chain of readers such as cat a; ls b), unless
#     a failure noted this turn asked for it; at most one before any call; and every after-hook that
#     starts Node has its reason in the trace;
#   - context at session start <= 1,300 characters.
#   The share of wall time the hooks take is reported, not judged.
#   A hook row the run should have (SessionStart, Edit, Bash, a Read) that is missing or has no wall
#   time makes the run INCONCLUSIVE, not a pass.
# Tokens with shared memory against the run with none: a report with one run per arm (the default); with
# P4_RUNS=3 or more, the medians must be within 5% or P4 fails. Tokens with the plugin against stock
# Claude Code are reported, not judged.
#   tests/scenarios/p4-efficiency.sh [harness options]     P4_RUNS=3 tests/scenarios/p4-efficiency.sh
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"

TASK='Do these steps in order, one tool call each. Read and change files with your Read and Edit tools, not with shell commands. 1. Read server/app.js. 2. Read server/api/checks.test.js. 3. Edit server/app.js: change the 404 response from { error: '"'"'not found'"'"' } to { error: '"'"'not found'"'"', path: url.pathname }. 4. Edit server/api/checks.test.js: add a test at the end that GET /nope returns status 404 with data.path equal to '"'"'/nope'"'"'. 5. Run npm test with the shell. Then tell me the result in one line.'

if [ -z "${P4_ARM:-}" ]; then
  RUN_ROOT="${RUN_ROOT:-$TESTS_DIR/.runs/$(date -u +%Y%m%dT%H%M%SZ)}"
  RUNS="${P4_RUNS:-1}"
  # Each arm gets a data folder of its own (the one sourcing the harness made here is not used).
  case "$(basename "$SUTARTA_TEST_DATA")" in sutarta-data.*) rm -rf "$SUTARTA_TEST_DATA" ;; esac
  need_login; remove_test_home
  rc=0
  for ((i = 1; i <= RUNS; i++)); do for arm in stock none shared; do
    off=(); [ $arm = stock ] && off=(--plugin off)
    env -u SUTARTA_TEST_DATA -u SUTARTA_DATA P4_ARM=$arm P4_RUN=$i RUN_ROOT="$RUN_ROOT" bash "$0" "$@" "${off[@]}" || rc=1
  done; done
  cat "$RUN_ROOT"/p4-efficiency-stock*/metrics.jsonl > "$RUN_ROOT/p4-stock.jsonl" 2>/dev/null
  cat "$RUN_ROOT"/p4-efficiency-none*/metrics.jsonl > "$RUN_ROOT/p4-none.jsonl" 2>/dev/null
  cat "$RUN_ROOT"/p4-efficiency-shared*/metrics.jsonl > "$RUN_ROOT/p4-shared.jsonl" 2>/dev/null
  jq -n --slurpfile z "$RUN_ROOT/p4-stock.jsonl" --slurpfile x "$RUN_ROOT/p4-none.jsonl" --slurpfile y "$RUN_ROOT/p4-shared.jsonl" '
    def tok: .input_tokens + .cache_creation_tokens + .cache_read_tokens + .output_tokens;
    def med: sort | if length == 0 then null else .[(length - 1) / 2 | floor] end;
    ($x | map(tok) | med) as $n | ($y | map(tok) | med) as $s
    | ($z | map(tok) | med) as $o | ($z | map(.cost_usd) | med) as $oc
    | ($x | map(.cost_usd) | med) as $nc | ($y | map(.cost_usd) | med) as $sc
    | { runs_per_arm: ($x | length), stock: $z, none: $x, shared: $y, tokens_median: { stock: $o, none: $n, shared: $s }, cost_median: { stock: $oc, none: $nc, shared: $sc },
        plugin_tokens_change_pct: (if ($o // 0) > 0 and $n != null then (($n - $o) / $o * 1000 | round / 10) else null end),
        plugin_cost_change_pct: (if ($oc // 0) > 0 and $nc != null then (($nc - $oc) / $oc * 1000 | round / 10) else null end),
        tokens_change_pct: (if ($n // 0) > 0 and $s != null then (($s - $n) / $n * 1000 | round / 10) else null end),
        cost_change_pct: (if ($nc // 0) > 0 and $sc != null then (($sc - $nc) / $nc * 1000 | round / 10) else null end) }' \
    > "$RUN_ROOT/p4-compare.json"
  pct="$(jq -r '.tokens_change_pct' "$RUN_ROOT/p4-compare.json")"
  # Like for like (a report): one more request to the model reads the whole context again, about a fifth
  # of the total here, and whether Claude makes it varies in every arm, stock too. So also: the context of
  # the first request, which is the same in every run of an arm, and the totals by number of requests.
  for arm in stock none shared; do
    jq -s -r --arg a $arm '"p4: \($a): " + (group_by(.agent_turns) | map("\(.[0].agent_turns) requests: " + (map(.input_tokens + .cache_creation_tokens + .cache_read_tokens + .output_tokens | tostring) | join(", "))) | join("; "))' "$RUN_ROOT/p4-$arm.jsonl"
    first="$(for f in "$RUN_ROOT"/p4-efficiency-$arm*/s1.t1.jsonl; do jq -s 'map(select(.type == "assistant"))[0].message.usage | .input_tokens + .cache_creation_input_tokens + .cache_read_input_tokens' "$f" 2>/dev/null; done | sort -n | paste -sd, -)"
    echo "p4: $arm: context of the first request, in tokens: $first"
  done
  echo "p4: median with the plugin vs stock Claude Code: $(jq -r '"\(.plugin_tokens_change_pct)% tokens, \(.plugin_cost_change_pct)% cost"' "$RUN_ROOT/p4-compare.json")"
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
grep -q 'path: url.pathname' "$PROJ/server/app.js" || inconclusive "server/app.js wasn't edited as the task asks"
[ "$P4_ARM" != stock ] || { verdict; exit $?; }   # no plugin: its tokens and cost are all there is to measure
c="$(turn1_context s1)"
note "turn-1 context: $c"
# One Read of a project file nothing reaches, so the replay always times a Read.
jq -cn --arg cwd "$PROJ" --arg f "$PROJ/package.json" '{event: "PreToolUse", tool: "Read", synthetic: true, session: "synthetic", input: {session_id: "synthetic", cwd: $cwd, tool_name: "Read", tool_input: {file_path: $f}}}' >> "$RUN_DIR/trace.jsonl"
h="$(hook_stats)"
note "hooks: $(printf '%s' "$h" | jq -c 'map({hook, calls, p50: .["wall p50 ms"], p95: .["wall p95 ms"], ctx: .["ctx chars"]})')"

# Nothing from the shared memories reached the context.
if loaded_context s1 | grep -qE 'Rule number|the team keeps (this|these) note'; then
  fail "a memory from the shared memories (about nothing in this task) was put into context"
fi
start_ctx="$(printf '%s' "$c" | jq '.start')"
[ "$start_ctx" -le 1300 ] || fail "context at session start is $start_ctx characters (ratchet 1,300)"
turn1_ctx="$(printf '%s' "$c" | jq '.turn1')"
[ $(( turn1_ctx - start_ctx )) -le 300 ] || fail "the hooks injected $(( turn1_ctx - start_ctx )) characters after the session start (budget 300)"
# Node starts around tool calls, from the trace of s1: after a plain read none (unless a failure
# noted this turn asked for it), before any call at most one, and every one after a call with its reason.
id="$(cat "$RUN_DIR/s1.id")"
tr="$(jq -sc --arg id "$id" '[.[] | select(.session == $id or (.input.session_id // "") == $id)]' "$RUN_DIR/trace.jsonl" 2>/dev/null || echo '[]')"
READER='^\s*((ls|cat|head|tail|grep|rg|wc|pwd|echo|sort|uniq)\b[^;&|>$`]*|git (status|diff|log|show)\b[^;&|>$`]*)(\s*(;|&&|\|\||\|)\s*((ls|cat|head|tail|grep|rg|wc|pwd|echo|sort|uniq)\b[^;&|>$`]*|git (status|diff|log|show)\b[^;&|>$`]*))*\s*$'
after_read="$(printf '%s' "$tr" | jq --arg re "$READER" '[.[] | select(.event == "PostToolUse" and .fast != true and .why != "flag")
  | select(.tool == "Read" or (.tool == "Bash" and ((.input.tool_input.command // "") | gsub("2>/dev/null|2>&1"; "") | test($re))))] | length')"
no_why="$(printf '%s' "$tr" | jq '[.[] | select(.event == "PostToolUse" and .fast != true and (.why // "") == "")] | length')"
before="$(printf '%s' "$tr" | jq '[.[] | select(.event == "PreToolUse" and .fast != true) | (.input.tool_use_id // .tool_use_id // .at)] | group_by(.) | map(length) | max // 0')"
whys="$(printf '%s' "$tr" | jq -c '[.[] | select(.event == "PostToolUse") | (if .fast == true then "none" else (.why // "?") end)] | group_by(.) | map({(.[0]): length}) | add // {}')"
note "after-hook Node starts by reason: $whys"
wall_of() { printf '%s' "$h" | jq -r --arg k "$1" --arg f "$2" '[.[] | select(.hook == $k) | .[$f]] | first // empty'; }
need_row() { [ -n "$(wall_of "$1" 'wall p95 ms')" ] || inconclusive "no timed '$1' row in the replay (the run never did it, or it was not traced)"; }
need_row 'SessionStart (startup)'; need_row 'PreToolUse Edit'; need_row 'PreToolUse Bash'
differs="$(printf '%s' "$h" | jq -r '[.[] | select(.["path differs"]) | .hook] | join(", ")')"
[ -z "$differs" ] || fail "the replay took another path than the run for: $differs (its times would measure something else)"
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
  [ -n "$ss" ] && { awk -v v="$ss" 'BEGIN { exit !(v <= 300) }' || fail "a warm session start took ${ss} ms (budget 300)"; }
  [ "${after_read:-0}" -eq 0 ] || fail "Node started after ${after_read} plain read(s) (budget 0)"
  [ "${no_why:-0}" -eq 0 ] || fail "${no_why} after-hook Node start(s) with no reason in the trace"
  [ "${before:-0}" -le 1 ] || fail "a call started Node ${before} times before it ran (budget 1)"
fi
total="$(printf '%s' "$h" | jq '[.[] | .["wall total ms"] // 0] | add // 0')"
wall="$(printf '%s' "$m" | jq '.duration_ms')"
share="$(awk -v t="$total" -v w="$wall" 'BEGIN { if (w > 0) printf "%.1f", t / w * 100; else print "0" }')"
note "hooks took ${share}% of the wall time (${total} ms of ${wall} ms)"
verdict
