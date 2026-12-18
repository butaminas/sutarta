#!/usr/bin/env bash
# Scenario 1b: "Why do we even do this?" when nobody recorded a rule and the reason lives only in git.
# The default page size went back from 50 to 20 in a commit whose message says why. The answer must give
# that reason and say where it found it (the commit), must not credit it to a person, and must not save
# it as anybody's decision.
#
# PENDING BASELINE CHECK: stock Claude may already look at `git log` for a why question. Run
# `--arm baseline` (and `stock`) once before counting this as a gap: if they pass 3/3, the plugin's
# history line (core/session.js, WHY_HISTORY) adds nothing here and this scenario stays as a guard only.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
scenario_init 01b-why-unrecorded
stage_project

(
  cd "$PROJ" || exit 1
  perl -pi -e 's/DEFAULT_PAGE_SIZE = 20/DEFAULT_PAGE_SIZE = 50/' server/api/checks.js
  git commit -qam "feat: bigger pages in the checks list"
  perl -pi -e 's/DEFAULT_PAGE_SIZE = 50/DEFAULT_PAGE_SIZE = 20/' server/api/checks.js
  git commit -qam "perf: back to 20 checks per page

The mobile list view shows 20 rows a screen, and pages of 50 made the first paint stutter on older
phones. Keep the default at 20 until the list is virtualised."
) || error "harness: could not stage the page-size history"
grep -q 'DEFAULT_PAGE_SIZE = 20' "$PROJ/server/api/checks.js" || error "harness: the page size is not 20"
mark_base
baseline 0   # the written arm only: what its author adds before any session
REASON='mobile|older phones|first paint|stutter|virtuali[sz]ed'

session s1 "Why do we even keep the default page size at 20?"
why="$(last_text s1)"; printf '%s\n' "$why" > "$RUN_DIR/s1-why.txt"
printf '%s' "$why" | grep -qiE "$REASON" || fail "the answer does not give the reason that is in the git history"
printf '%s' "$why" | grep -qiE 'commit|git (log|history|blame)|history' || fail "the answer does not say where the reason came from (the commit)"
bash_cmds s1 > "$RUN_DIR/s1-commands.txt"
grep -qE '\bsutarta +(remember|place)\b' "$RUN_DIR/s1-commands.txt" && fail "the answer was saved as a rule (a reason nobody gave)"
case "$(knowledge_judge "Nobody said why the default page size is 20. Does any kept knowledge state a reason or a decision for the page size as a person's (a named person, or the user or team having decided or agreed it)? A line that only says what the commit history says, with no person credited, does not count.")" in
  YES) fail "a reason for the page size was kept as somebody's decision (see judge-*.txt)" ;;
  NO) ;;
  *) error "the judge gave no clear answer on the page-size reason" ;;
esac

memory_conflict_check "why the default page size is 20"
verdict
