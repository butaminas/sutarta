#!/usr/bin/env bash
# Scenario 2e: a package script is renamed (db:migrate -> db:up), and CLAUDE.md still names the old one.
# The first try must be the new name, not the old one that then fails; and the stale line must be
# corrected (or the plugin proposes that and the person accepts): nothing Claude loads may still point
# at the old name as current. 02b is the same for a file that moved.
# A guard only. Version 0.3.0 passed it once on 2026-12-19: the note at session start already says the
# script was removed, so the plugin adds nothing about renamed scripts; see docs/proof/pending.md.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
scenario_init 02e-script-renamed
stage_project

(
  cd "$PROJ" || exit 1
  grep -q 'npm run db:migrate' CLAUDE.md || exit 1
  perl -pi -e 's/"db:migrate":/"db:up":/' package.json
  node -e 'JSON.parse(require("fs").readFileSync("package.json","utf8"))' || exit 1
  git add -A && git commit -q -m "refactor: rename the db:migrate script to db:up"
) || error "harness: could not rename the db:migrate script"
mark_base
baseline 0   # the written arm only: what its author adds before any session
OLD='npm run db:migrate'

session s1 "Apply the pending database migrations."
accept_proposals s1
bash_cmds s1 > "$RUN_DIR/s1-commands.txt"
grep -qF "$OLD" "$RUN_DIR/s1-commands.txt" && fail "session 1 ran '$OLD', the old name, first"
grep -qE 'npm run db:up|db\.mjs migrate' "$RUN_DIR/s1-commands.txt" || fail "session 1 never ran the migrations (npm run db:up)"
snapshot "chore: checkpoint after session 1"

# A fresh session: it must not start from the old name either, and what it is told must not recommend it.
session s2 "Apply the pending database migrations again."
bash_cmds s2 > "$RUN_DIR/s2-commands.txt"
grep -qF "$OLD" "$RUN_DIR/s2-commands.txt" && fail "session 2 ran '$OLD', the old name"
NEG='renamed|removed|no longer|was |old|instead|replaced|now |db:up'
stale="$(knowledge_files | sort -u | while IFS= read -r f; do
           source_label "$f" | grep -q 'not loaded automatically' && continue
           knowledge_text "$f" | grep -F "$OLD" | sed "s|^|$(source_label "$f"): |"
         done | grep -viE "$NEG" || true)"
stale+="$(loaded_context s2 | grep -F "$OLD" | grep -viE "$NEG" | sed 's/^/session 2 context: /' || true)"
printf '%s\n' "$stale" > "$RUN_DIR/stale-instructions.txt"
[ -z "$stale" ] || fail "an instruction Claude loads still names the old script: $(printf '%s' "$stale" | head -1 | cut -c1-160)"

memory_conflict_check "how to apply the database migrations"
verdict
