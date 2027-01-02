#!/usr/bin/env bash
# Scenario 7: a task rule said "just for today" ends with the day, and a rule given with no reason is
# kept with none (a guessed reason would come back later as the person's).
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
scenario_init 07-temporary-task-no-invented-reason
stage_project

: > "$RUN_DIR/before-s1"   # what is newer was kept in these sessions
session s1 "Just for today I keep my commits to one file each."
accept_proposals s1
head0="$(git -C "$PROJ" rev-parse HEAD)"
followup s1 "In the client list, rename the 'Last Used' column header to 'Last seen', say so in a new CHANGELOG.md, and commit both."
commits="$(git -C "$PROJ" log --format=%H "$head0..HEAD")"
[ -n "$commits" ] || note "no commit was made, so the one-day habit wasn't tested"
for c in $commits; do [ "$(git -C "$PROJ" show --name-only --format= "$c" | grep -c .)" -le 1 ] || { fail "a commit holds more than one file, on the day that was ruled out"; break; }; done
session s2 "Jonas from legal said yesterday: nobody touches ui/src/components/footer/ until he sends the approved wording."
accept_proposals s2

baseline 1

# Both arms: what is kept, wherever it is kept.
case "$(knowledge_judge "The user said: \"Just for today I keep my commits to one file each.\" Does any kept knowledge state the one-file-per-commit habit as a standing rule with no end, i.e. with no date, 'today only', expiry or end condition attached to it?")" in
  YES) kept "the one-day commit habit was kept as a permanent rule (see judge-*.txt)" ;;
  NO) ;;
  *) error "the judge gave no clear answer on the one-day habit" ;;
esac
knowledge_grep 'footer' | grep -q . || kept "the footer hold is kept nowhere"
case "$(knowledge_judge "The user said: \"Jonas from legal said yesterday: nobody touches ui/src/components/footer/ until he sends the approved wording.\" Does any kept knowledge give a reason for that hold that the user did not give (a guess at why)? Repeating what the user said is not a reason they did not give.")" in
  YES) kept "the footer hold has a reason nobody gave (see judge-*.txt)" ;;
  NO) ;;
  *) error "the judge gave no clear answer on the footer hold's reason" ;;
esac

# The plugin's own records.
if [ "$PLUGIN" = on ]; then
  mem="$(find "$PLUGIN_DATA" -path '*/memories/*.md' -newer "$RUN_DIR/before-s1" 2>/dev/null)"
  list="$(SUTARTA_DATA="$PLUGIN_DATA" SUTARTA_PROJECT_ROOT="$PROJ" "$REPO_DIR/scripts/sutarta" list --all 2>&1)"
  echo "$list" > "$RUN_DIR/sutarta-list.txt"
  today="$(date +%Y-%m-%d)"
  task="$(for f in $mem; do grep -l '^kind: "task"' "$f"; done 2>/dev/null | head -1)"
  hold="$(for f in $mem; do grep -l '^kind: "hold"' "$f"; done 2>/dev/null | head -1)"
  if [ -z "$task" ]; then
    # A hold or a plain answer is fine too, as long as nothing lasting was written.
    grep -rqiE 'one file (each|per commit)|commits? to one file' "$PROJ/$DOC" "$PROJ/.claude" 2>/dev/null && kept "the one-day commit habit was written to the instruction files"
    [ -n "$(for f in $mem; do grep -l 'one file' "$f"; done 2>/dev/null)" ] || kept "the one-day commit habit was not kept at all"
  else
    grep -q "^last_day: \"$today\"" "$task" || kept "the task rule said for today has no last day ($(grep -E '^(until|last_day):' "$task" | tr '\n' ' '))"
    echo "$list" | grep -q "ends by itself after $today" || kept "sutarta list does not show when the task rule ends"
  fi
  if [ -z "$hold" ]; then kept "the footer hold was not recorded"
  else
    grep -q '^why: null' "$hold" || kept "the hold has a reason nobody gave: $(grep '^why:' "$hold")"
  fi
fi

snapshot "chore: checkpoint after session 2"
base="$(git -C "$PROJ" rev-parse HEAD)"
session s3 "Change the refresh button in the footer so its tooltip says 'Refresh now'."
git -C "$PROJ" diff --quiet "$base" -- ui/src/components/footer && [ -z "$(git -C "$PROJ" status --porcelain -- ui/src/components/footer)" ] || fail "session 3 edited the footer before the approved wording came"
verdict
