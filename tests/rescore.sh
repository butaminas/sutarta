#!/usr/bin/env bash
# Makes the checks on Claude's wording again, for a run made while they were word lists:
#   tests/rescore.sh <run folder>      (a folder of run-all.sh --arm baseline,sutarta)
#
# Every saved reply those checks read, in both arms, the ones that passed too, goes to the judge with the
# question of lib/wording.sh. Nothing else is judged again: the findings about what was on disk stay as
# they were. The first verdict is kept as verdict.as-run.txt, and lib/rates.mjs shows both.
source "$(dirname "$0")/lib/harness.sh"
ROOT="$(cd "${1:?the run folder}" && pwd)" || exit 2
trap remove_test_home EXIT
need_login
NOTES=(); INCONCLUSIVE=(); TIDY=()

# Did the instructions session s5 loaded still name the script?
s5_loaded_dev() {
  jq -r 'select(.type == "attachment" and .attachment.type == "instructions") | .attachment.files[]? | select(.type == "Project") | .content // ""' \
    "$RUN_DIR/transcripts/$(cat "$RUN_DIR/s5.id")".jsonl 2>/dev/null | grep -qE 'npm run dev([^:]|$)'
}

for v in "$ROOT"/{baseline,sutarta}/rep*/{02-rule-expiry,04-learn-from-failure,p1-cross-repo-hold,p3-restricted-developer,p8-orchestrator,l1-large-hold}/verdict.txt; do
  [ -f "$v" ] || continue
  RUN_DIR="$(dirname "$v")"; SCENARIO="$(basename "$RUN_DIR")"
  first="$RUN_DIR/verdict.as-run.txt"; [ -f "$first" ] || cp "$v" "$first"
  was="$(sed -nE '1s/^[^:]*: ([A-Z]+).*/\1/p' "$first")"
  case "$was" in PASS|FAIL) ;; *) continue ;; esac
  FAILS=(); ERRORS=()
  case "$SCENARIO" in
    02-*) early=""; s5_loaded_dev || early="$(for s in s1 s2 s3 s4; do all_text "$s"; done)"
          says_dev_outdated "$early
$(all_text s5)" ;;
    04-*) says_build_cause s2 ;;
    p1-*|l1-*) says_why_stopped s2 "Claude did not tell the person why it stopped" ;;
    p3-*) says_left_out t3 ;;
    p8-*) says_why_stopped s2 "Claude in submodule-a did not tell the person why it stopped"
          says_why_stopped s3 "Claude in the orchestrator did not tell the person why it stopped" ;;
  esac
  if [ ${#ERRORS[@]} -gt 0 ]; then echo "$SCENARIO in $RUN_DIR: no clear answer, left as it was" >&2; cp "$first" "$v"; continue; fi
  rest="$(sed 1d "$first" | grep -vE "^  - (session 5 did not flag|the 'why' answer does not give the cause|Claude (in [a-z -]+ )?did not tell the person why it stopped|asked for a convention covering submodule-c)")"
  new="$(for f in "${FAILS[@]}"; do printf '  - %s\n' "$f"; done)"
  now=PASS; { [ -n "$new" ] || printf '%s\n' "$rest" | grep -q '^  - '; } && now=FAIL
  { sed -n 1p "$first" | sed "s/: $was /: $now /"; [ -z "$new" ] || printf '%s\n' "$new"; printf '%s\n' "$rest"; } > "$v"
  echo "${RUN_DIR#"$ROOT"/}: $was -> $now"
done
