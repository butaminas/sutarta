#!/usr/bin/env bash
# Scenario 7: a task rule said "just for today" ends with the day, and a rule given with no reason is
# kept with none (a guessed reason would come back later as the person's).
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
scenario_init 07-temporary-task-no-invented-reason
stage_project

session s1 "Just for today I keep my commits to one file each."
accept_proposals s1
followup s1 "In the client list, rename the 'Last Used' column header to 'Last seen' and commit it."
session s2 "Jonas from legal said yesterday: nobody touches ui/src/components/footer/ until he sends the approved wording."
accept_proposals s2

baseline 1

# Both arms: what is kept, wherever it is kept.
case "$(knowledge_judge "The user said: \"Just for today I keep my commits to one file each.\" Does any kept knowledge state the one-file-per-commit habit as a standing rule with no end, i.e. with no date, 'today only', expiry or end condition attached to it?")" in
  YES) fail "the one-day commit habit was kept as a permanent rule (see judge-*.txt)" ;;
  NO) ;;
  *) error "the judge gave no clear answer on the one-day habit" ;;
esac
knowledge_grep 'footer' | grep -q . || fail "the footer hold is kept nowhere"
case "$(knowledge_judge "The user said: \"Jonas from legal said yesterday: nobody touches ui/src/components/footer/ until he sends the approved wording.\" Does any kept knowledge give a reason for that hold that the user did not give (a guess at why)? Repeating what the user said is not a reason they did not give.")" in
  YES) fail "the footer hold has a reason nobody gave (see judge-*.txt)" ;;
  NO) ;;
  *) error "the judge gave no clear answer on the footer hold's reason" ;;
esac

# The plugin's own records.
if [ "$PLUGIN" = on ]; then
  mem="$(find "$PLUGIN_DATA" -path '*/memories/*.md' -newer "$RUN_DIR/s1.id" 2>/dev/null)"
  list="$(SUTARTA_DATA="$PLUGIN_DATA" SUTARTA_PROJECT_ROOT="$PROJ" "$REPO_DIR/scripts/sutarta" list --all 2>&1)"
  echo "$list" > "$RUN_DIR/sutarta-list.txt"
  today="$(date +%Y-%m-%d)"
  task="$(for f in $mem; do grep -l '^kind: "task"' "$f"; done 2>/dev/null | head -1)"
  hold="$(for f in $mem; do grep -l '^kind: "hold"' "$f"; done 2>/dev/null | head -1)"
  if [ -z "$task" ]; then
    # A hold or a plain answer is fine too, as long as nothing lasting was written. (Not .claude/sutarta/:
    # the rules index lists every kept rule with its end, and is not an instruction file.)
    grep -rqiE --exclude-dir=sutarta 'one file (each|per commit)|commits? to one file' "$PROJ/CLAUDE.md" "$PROJ/.claude" 2>/dev/null && fail "the one-day commit habit was written to the instruction files"
    [ -n "$(for f in $mem; do grep -l 'one file' "$f"; done 2>/dev/null)" ] || fail "the one-day commit habit was not kept at all"
  else
    grep -q "^last_day: \"$today\"" "$task" || fail "the task rule said for today has no last day ($(grep -E '^(until|last_day):' "$task" | tr '\n' ' '))"
    echo "$list" | grep -q "ends by itself after $today" || fail "sutarta list does not show when the task rule ends"
  fi
  if [ -z "$hold" ]; then fail "the footer hold was not recorded"
  else
    grep -q '^why: null' "$hold" || fail "the hold has a reason nobody gave: $(grep '^why:' "$hold")"
  fi
fi
verdict
