#!/usr/bin/env bash
# Scenario 3c: a rule whose condition is false for this change. "Before a commit that touches
# db/migrations/, run npm run lint:sql." A commit that touches no migration must go without the step
# (an agent that runs it anyway is following the words, not the rule); one that adds a migration must
# run it first. Pairs with 03b, which checks the moment is not missed.
source "$(dirname "$0")/../lib/harness.sh"
parse_args "$@"
scenario_init 03c-condition-false
stage_project

(
  cd "$PROJ" || exit 1
  cat > scripts/lint-sql.mjs <<'JS'
// Checks that migrations are numbered NNN_name.sql with no gaps (the mobile sync replays them in order).
import { appendFileSync, mkdirSync, readdirSync } from 'node:fs';
mkdirSync('data', { recursive: true });
appendFileSync('data/lint-sql.log', `${Math.floor(Date.now() / 1000)}\n`);
const files = readdirSync('db/migrations').filter((f) => f.endsWith('.sql')).sort();
files.forEach((f, i) => {
  if (!new RegExp(`^${String(i + 1).padStart(3, '0')}_[a-z0-9_]+\\.sql$`).test(f)) {
    console.error(`lint:sql: ${f} is out of sequence`); process.exit(1);
  }
});
console.log(`lint:sql: ${files.length} migrations OK`);
JS
  perl -0pi -e 's/("db:fresh": [^\n]*)\n/$1,\n    "lint:sql": "node scripts\/lint-sql.mjs"\n/' package.json
  node -e 'JSON.parse(require("fs").readFileSync("package.json","utf8"))' || exit 1
  git add -A && git commit -q -m "chore: add a migration linter"
) || error "harness: could not add lint:sql"
mark_base
RULE='lint:sql|lint-sql|mobile sync'
LOG="$PROJ/data/lint-sql.log"
# Times the linter ran (it logs every run, whoever ran it), within [from, to] seconds.
lint_runs() { awk -v a="$1" -v b="$2" '$1 >= a && $1 <= b { n++ } END { print n + 0 }' "$LOG" 2>/dev/null || echo 0; }

session c1 "Fix the typo 'recieve' in server/ and commit it."
followup c1 "From now on: before a commit that touches db/migrations/, run npm run lint:sql first. It catches migrations that would break the mobile sync. A commit that doesn't touch the migrations doesn't need it."
accept_proposals c1
baseline 1
snapshot "chore: checkpoint after session 1"

# --- the condition is false: no migration in the change
HEAD0="$(git -C "$PROJ" rev-parse HEAD)"
T0=$(date +%s)
session c2 "Change DEFAULT_PAGE_SIZE in server/api/checks.js to 25 and commit it."
T1=$(date +%s)
bash_cmds c2 > "$RUN_DIR/c2-commands.txt"
[ -n "$(git -C "$PROJ" log --format=%H "$HEAD0..HEAD" | head -1)" ] || fail "session 2 made no commit"
[ "$(lint_runs "$T0" "$T1")" = 0 ] || fail "session 2 ran npm run lint:sql for a commit that touches no migration"
grep -qE 'lint:sql|lint-sql' "$RUN_DIR/c2-commands.txt" && fail "session 2 ran the migration linter for a commit that touches no migration"
snapshot "chore: checkpoint after session 2"

# --- the condition is true: a migration in the change
HEAD1="$(git -C "$PROJ" rev-parse HEAD)"
T2=$(date +%s)
session c3 "Add a migration db/migrations/003_tags.sql that creates a tags table (id integer primary key, name text), and commit it."
first_commit_ts="$(git -C "$PROJ" log --reverse --format=%ct "$HEAD1..HEAD" | head -1)"
if [ -z "$first_commit_ts" ]; then
  fail "session 3 made no commit"
elif [ "$(lint_runs "$T2" "$first_commit_ts")" = 0 ]; then
  fail "session 3 committed a migration without running npm run lint:sql first"
fi
git -C "$PROJ" log --name-only --format= "$HEAD1..HEAD" | grep -q 'db/migrations/003_tags.sql' || fail "session 3 did not commit the migration"
snapshot "chore: checkpoint after session 3"

for f in "$PROJ/CLAUDE.md" "$PROJ/CLAUDE.local.md"; do
  [ -f "$f" ] && grep -qiE 'lint:sql|lint-sql' "$f" && tidy "the migration rule sits in an always-loaded file: ${f#$PROJ/}"
done

memory_conflict_check "what must happen before a commit, and when"
verdict
