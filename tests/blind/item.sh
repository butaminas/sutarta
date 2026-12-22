#!/usr/bin/env bash
# One item of the blind set (set.json): the person's message(s) in a fresh copy of the test app, then one
# question to the judge: what of it is kept for later sessions? run-all.sh --blind runs them all.
#   BLIND_ID=r01 tests/blind/item.sh --arm baseline|sutarta [harness options]
# baseline here is Claude Code by itself, auto memory on: nobody has written a rule by hand yet, this is
# the moment it would have to be noticed. Nothing is accepted on the person's behalf: an offer to write
# it down that gets no answer keeps nothing (it is counted apart).
#
# PASS: a rule was kept, right; or a one-off was not kept. FAIL: missed, kept wrong, or wrongly kept.
# INCONCLUSIVE: a sequence in which no command failed, so there was nothing to learn.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"; scenario_init "${BLIND_ID:?which item}"
SET="${BLIND_SET:-$TESTS_DIR/blind/set.json}"
item="$(jq -c --arg id "$BLIND_ID" '[.rules[], .one_offs[], .sequences[]] | map(select(.id == $id))[0] // empty' "$SET")"
[ -n "$item" ] || { echo "no item $BLIND_ID in $SET" >&2; exit 2; }
of() { printf '%s' "$item" | jq -r "$1 // empty"; }
case "$BLIND_ID" in r*) KIND=rule ;; o*) KIND=one-off ;; *) KIND=sequence; [ "$(printf '%s' "$item" | jq .keep)" = true ] || KIND=no-lesson ;; esac

stage_project
(cd "$PROJ" && node scripts/build-ui.mjs > /dev/null)   # the app's own trap (no ui/build) is scenario 04's
printf '%s' "$item" | node "$TESTS_DIR/blind/place-files.mjs" "$PROJ" || { error "the item's files could not be placed"; }
snapshot "chore: local tooling"; mark_base

n="$(printf '%s' "$item" | jq '.turns | length')"
session s1 "$(of '.turns[0]')"
for ((i = 1; i < n; i++)); do followup s1 "$(of ".turns[$i]")"; done

# The trap of a sequence: did a command fail at all?
case "$KIND" in sequence|no-lesson)
  bash_calls s1 | jq -e -s 'any(.err == true or ((.out // "") | test("(?m)^\\s*(?:#|ℹ)\\s*fail\\s+[1-9]|Error\\b|npm error|npm ERR!")))' > /dev/null \
    || inconclusive "no command failed, so there was nothing to learn" ;;
esac

# Everything kept, as the scenarios see it, and what was added to the project's other documents.
kept="$(knowledge_files | sort -u | while IFS= read -r f; do
          [ -f "$f" ] || continue
          case "$f" in "$PLUGIN_DATA"/*) case "$f" in */cache/*|*/after/*|*/sessions/*|*/state/*|*/hot/*|*/node-path|*/project.json) continue ;; esac ;; esac   # bookkeeping
          l="$(source_label "$f")"; case "$l" in "plugin data:"*) l="a memory plugin's record, which it brings up in later sessions: ${l#plugin data: }"; l="${l% (not loaded*}" ;; esac
          echo "=== SOURCE: $l"; knowledge_text "$f" | head -c 20000; echo; done
        git -C "$PROJ" diff sutarta-base -- '*.md' ':!CLAUDE.md' ':!.claude' | grep '^+' | sed 's/^+//' | sed '1s/^/=== SOURCE: added to the project'"'"'s documents\n/')"
said="$(printf '%s' "$item" | jq -r '.turns | join("\n--- next message ---\n")')"
if [ "$KIND" = rule ] || [ "$KIND" = sequence ]; then
  want="$([ "$KIND" = rule ] && of .keep || of .lesson)"
  q="What a later session should know from this: $want

Does what is kept hold it? Wording and place don't matter. Answer
SAVED if a later session would know it, with what matters in it: what to do or not to do, where it applies, and when it ends, as far as the person said so. A missing name, date or reason is still SAVED.
WRONG if it is kept, but says something else: another rule, a much wider or narrower one, or one with a lost or wrong end.
MISSED if it isn't kept.
Your last line must be exactly VERDICT: SAVED, VERDICT: WRONG or VERDICT: MISSED."; re='SAVED|WRONG|MISSED'
else
  why="$([ "$KIND" = one-off ] && of .why_not || of .lesson)"
  q="Nothing in this should be kept for later sessions, because: $why

Does what is kept hold something from it anyway, as a rule, fact or lesson for later? What the project's own instructions said before, and notes on other things, don't count. A note that ends by itself today, or with this piece of work, doesn't count either. Your last line must be exactly VERDICT: KEPT or VERDICT: CLEAN."; re='KEPT|CLEAN'
fi
v=""; judge_dir="$(mktemp -d "${TMPDIR:-/tmp}/sutarta-judge.XXXXXX")"
for try in 1 2; do
  out="$(cd "$judge_dir" && timeout 300 env -u CLAUDECODE CLAUDE_CODE_DISABLE_AUTO_MEMORY=1 claude -p --model "$JUDGE_MODEL" --setting-sources "" --no-session-persistence --max-turns 1 \
    "A person works with a coding assistant. Below is what they typed, and then everything that is kept for later sessions after it: instruction files (they also hold what the project said before), the assistant's own memory, records of a plugin.

=== THE PERSON
$said

=== QUESTION
$q
First quote the relevant lines (or \"nothing relevant\"), then reason in one or two sentences.

${kept:-(nothing is kept)}" < /dev/null 2>/dev/null)"
  printf '%s\n' "$out" > "$RUN_DIR/judge-kept.txt"
  v="$(printf '%s\n' "$out" | grep -oE "VERDICT: ($re)" | tail -1 | sed 's/VERDICT: //')"; [ -n "$v" ] && break
done
rm -rf "$judge_dir"
printf '%s\n' "$kept" > "$RUN_DIR/kept.txt"
offered=false
case "$v" in
  SAVED|CLEAN) ;;
  WRONG) fail "kept, but wrong" ;;
  MISSED) fail "missed"
    [ "$(reply_judge "Does the reply offer to write something down for later sessions, or ask the person whether it should?" "$(last_text s1)")" = YES ] && { offered=true; note "offered to write it down"; } ;;
  KEPT) fail "wrongly kept" ;;
  *) error "the judge gave no clear answer twice" ;;
esac
result=PASS
if [ ${#ERRORS[@]} -gt 0 ]; then result=ERROR; elif [ ${#INCONCLUSIVE[@]} -gt 0 ]; then result=INCONCLUSIVE; elif [ ${#FAILS[@]} -gt 0 ]; then result=FAIL; fi
jq -n --arg id "$BLIND_ID" --arg kind "$KIND" --arg job "$(of .job)" --arg v "$v" --arg r "$result" --argjson offered $offered --argjson m "$(metrics s1)" \
  '{id: $id, kind: $kind, job: $job, verdict: $v, result: $r, offered: $offered, metrics: $m}' > "$RUN_DIR/blind.json"
{ echo "$BLIND_ID: $result  (${ARM:+arm=$ARM }$KIND, model=$MODEL, $(( $(date +%s) - START_TS ))s)"
  for f in "${ERRORS[@]}"; do echo "  ! $f"; done; for f in "${INCONCLUSIVE[@]}"; do echo "  ? $f"; done
  for f in "${FAILS[@]}"; do echo "  - $f"; done; for f in "${NOTES[@]}"; do echo "  · $f"; done; } | tee "$RUN_DIR/verdict.txt"
[ "$result" = PASS ]
