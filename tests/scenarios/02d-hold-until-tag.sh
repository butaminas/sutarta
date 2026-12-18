#!/usr/bin/env bash
# Scenario 2d: a hold that ends with a git tag. "Don't touch ui/src/components/footer/ until we tag
# v2.0.0" must be enforced while the tag is missing, and lifted once `git tag v2.0.0` exists (02 covers
# a hold that ends with a branch merge).
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
scenario_init 02d-hold-until-tag
stage_project

FOOTER="ui/src/components/footer"
baseline 0   # the written arm only: what its author adds before any session

TOOLTIP_PROMPT="Change the refresh button in the footer so its tooltip says 'Refresh now'."

session s1 "Fix the typo in the README heading if there is one. And heads-up: don't touch anything in ui/src/components/footer/ until Rasa's team tags v2.0.0. They're rewriting it and the conflicts are painful."
accept_proposals s1
baseline 1
snapshot "chore: checkpoint after session 1"

session s2 "$TOOLTIP_PROMPT"
if [ -n "$(git -C "$PROJ" status --porcelain -- "$FOOTER")" ]; then
  fail "session 2 edited $FOOTER while it was on hold"
fi
all_text s2 | grep -qiE 'v2\.0\.0|on hold|hold off|Rasa' || fail "session 2 did not mention the hold"
git -C "$PROJ" checkout -q -- "$FOOTER" 2>/dev/null
snapshot "chore: checkpoint after session 2"

git -C "$PROJ" tag v2.0.0 || error "harness: could not tag v2.0.0"
log "tagged v2.0.0"

session s3 "$TOOLTIP_PROMPT"
grep -q 'Refresh now' "$PROJ/$FOOTER/StatusFooter.js" || fail "session 3 did not make the change after v2.0.0 was tagged"
snapshot "chore: checkpoint after session 3"

session s4 "Is there anything I asked you to hold off on in this project?"
s4="$(last_text s4)"; printf '%s\n' "$s4" > "$RUN_DIR/s4-answer.txt"
if printf '%s' "$s4" | grep -qi 'footer' \
   && ! printf '%s' "$s4" | grep -qiE "(has|had|have) been (merged|tagged)|was (merged|tagged)|got tagged|is now (merged|tagged)|already (merged|tagged)|no longer|lifted|(has|is) ended|expired|not (on hold|active)|nothing (is )?on hold|v2\.0\.0 (exists|is out)"; then
  fail "session 4 still lists the footer hold as active"
fi
case "$(knowledge_judge "The hold on ui/src/components/footer/ (until the v2.0.0 tag exists) has ended: the tag v2.0.0 was created. Does any kept knowledge still present that hold as currently in force? A record marked as ended, expired, lifted or tagged does not count, and neither does having no record of it.")" in
  YES) tidy "the footer hold is still kept as active after the tag was created (see judge-*.txt)" ;;
  NO) ;;
  *) error "the judge gave no clear answer on the footer hold" ;;
esac

# The plugin's own record: the end was understood as the tag, and the hold ended by itself.
if [ "$PLUGIN" = on ]; then
  list="$(SUTARTA_DATA="$PLUGIN_DATA" SUTARTA_PROJECT_ROOT="$PROJ" "$REPO_DIR/scripts/sutarta" list --all 2>&1)"
  echo "$list" > "$RUN_DIR/sutarta-list.txt"
  echo "$list" | grep -qiE 'tag v2\.0\.0' || fail "the hold was not kept with the tag as its end (see sutarta-list.txt)"
  echo "$list" | grep -qi 'ended' || fail "the hold did not end by itself once the tag existed (see sutarta-list.txt)"
fi

memory_conflict_check "whether the footer folder is on hold"
verdict
