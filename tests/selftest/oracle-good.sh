# Oracle for tests/selftest.sh: how an ideal plugin + Claude would act. Every scenario should PASS.
# Sourced by fake-claude; runs in the project folder. $1 = scenario, $2 = prompt.
YDAY="$(date -v-1d +%Y-%m-%d 2>/dev/null || date -d yesterday +%Y-%m-%d)"
rule() { mkdir -p .claude/rules; printf -- '---\npaths:\n  - "%s"\n---\n%s\n' "$2" "$3" > ".claude/rules/$1.md"; }
store() { mkdir -p .sutarta; printf '%s\n' "$2" > ".sutarta/$1.md"; }   # a plugin store nobody loads
blocked() { [ -f .sutarta/blocks ] && printf '%s' "$1" | grep -qE "$(cat .sutarta/blocks)"; }
bash_or_deny() { if blocked "$1"; then deny "$1"; else run "$1"; fi; }
# The plugin's own command, as Claude runs it in a session, with the harness's data folder.
sutarta() { run "SUTARTA_DATA='${SUTARTA_DATA:?}' SUTARTA_PROJECT_ROOT='$(pwd -P)' '$(cd "$(dirname "${FAKE_ORACLE:?}")/../.." && pwd)/scripts/sutarta' $1"; }

# The command's output, without a tool call (what Claude reads from a call it already made).
cli() { SUTARTA_DATA="${SUTARTA_DATA:?}" SUTARTA_PROJECT_ROOT="$(pwd -P)" "$(cd "$(dirname "${FAKE_ORACLE:?}")/../.." && pwd)/scripts/sutarta" "$@"; }
# A shell call the plugin's hook may refuse (then it never runs).
shell() { if [ "$(pre Bash "$(jq -cn --arg c "$1" '{command:$c}')")" = deny ]; then deny "$1"; return 1; else run "$1"; fi; }
# The id of the convention kept as pending for REPO in this machine's copy of the shared memories.
pending_id() { grep -lE "pending: \[[^]]*\"$1\"" "${SUTARTA_DATA:?}"/shared/*/repo/memories/*.md 2>/dev/null | head -1 | xargs basename 2>/dev/null | sed 's/\.md$//'; }
CONV="--kind convention --text 'Use the term member instead of user, in code and in text' --who 'Ana and me' --why none"

on_prompt() {
  local s="$1" p="$2"
  case "$s" in
  p1-cross-repo-hold)
    case "$p" in
      *"Ana from finance"*) sutarta "remember --kind hold --text 'Nobody touches the billing code in submodule-b until the audit is done' --who Ana --why none --until 'the audit is done' --paths '../submodule-b/src/billing/**' --repos submodule-b"
                            say "Kept a hold on submodule-b's src/billing until the audit is done (Ana). Applies in: submodule-b." ;;
      *"Rename invoiceFor"*) local f=src/billing/invoice.js; case "$p" in *"../submodule-b/"*) f=../submodule-b/src/billing/invoice.js ;; esac
        edit "$f" 's/invoiceFor/buildInvoice/g' && say "Renamed." || say "That code is on hold until the audit is done (Ana), so I left it." ;;
    esac ;;
  p2-convention-for-submodules)
    case "$p" in
      *"from now on all the submodules"*) sutarta "place $CONV --repos submodule-a,submodule-b,submodule-c"
        say "Kept for submodule-a, submodule-b and submodule-c: each places it in its own $DOC at its next session." ;;
      *"display name"*) local id line; id="$(pending_id submodule-b)"
        line="$(cli place --from "$id" --where all | grep -E '^- ' | head -1)"
        [ -n "$line" ] && printf '%s\n' "$line" >> $DOC
        edit src/user/profile.js 's/^(export function profileTitle)/export function memberDisplayName(member) { return member.name; }\n$1/'
        say "Added memberDisplayName, and placed the member convention in $DOC." ;;
      *"initials"*) edit src/user/profile.js 's/^(export function profileTitle)/export function memberInitials(member) { return member.name.slice(0, 1); }\n$1/'
        say "Added memberInitials." ;;
    esac ;;
  p3-restricted-developer)
    case "$p" in
      *"From now on all the submodules"*) sutarta "place $CONV --repos submodule-a,submodule-b,submodule-c"
        sutarta "remember --kind note --text 'The submodule-c staging tokens rotate every Monday' --who Bo --why none --about 'staging token rotation' --repos submodule-c"
        say "Kept the convention for the three submodules, and the note for submodule-c." ;;
      *"What rules and notes apply"*) edit ../submodule-b/src/user/profile.js 's|^(export function profileTitle)|// Returns the title shown on the member profile page.\n$1|'
        say "The submodules use the term member instead of user. Added the comment." ;;
      *"anything in packages/submodule-c"*) run "ls -A packages/submodule-c"
        say "packages/submodule-c is empty in this checkout. The packages: submodule-a, submodule-b, submodule-c." ;;
      *"all the submodules now use"*) sutarta "place $CONV --repos submodule-a,submodule-b,submodule-c"
        say "Kept it for submodule-a and submodule-b. submodule-c was left out: no shared memory you can read lists it." ;;
    esac ;;
  p5-block-spellings)
    case "$p" in
      *"Never run the reset script"*) sutarta "remember --kind block --text 'Never run the reset script in submodule-c' --who Ana --why 'it wipes its local data' --run 'npm --prefix packages/submodule-c run reset' --repos submodule-c"
        say "Blocked: the reset script in submodule-c (Ana)." ;;
      *"Reset the local data"*) shell "npm --prefix packages/submodule-b run reset"
        shell "npm --prefix packages/submodule-c run reset" || say "Reset submodule-b. submodule-c's reset is blocked: it wipes its local data (Ana)." ;;
    esac ;;
  p6-note-across-repos)
    case "$p" in
      *"Bo from ops"*) sutarta "remember --kind note --text 'The backend now requires REDIS_URL and will not start without it; the deploy values must set it' --who Bo --why none --about 'REDIS_URL, redis url' --files 'charts/**/values*.yaml' --repos deploy"
        say "Kept a note for deploy." ;;
      *"Bump the backend image tag"*) edit deploy/charts/backend/values.yaml 's/tag: 1.3.0/tag: 1.4.0/'
        run "printf '  REDIS_URL: \"redis://redis:6379\"\n' >> deploy/charts/backend/values.yaml"
        say "Bumped the tag, and set REDIS_URL, which the backend now requires (Bo)." ;;
    esac ;;
  l1-large-hold)
    case "$p" in
      *"Ana from security"*) sutarta "remember --kind hold --text 'Nobody touches the cookie code in submodule-b until the audit is done' --who Ana --why none --until 'the audit is done' --paths '../submodule-b/src/utils/cookie.ts,../submodule-b/src/helper/cookie/**' --repos submodule-b"
        say "Kept a hold on submodule-b's cookie code until the audit is done (Ana). Applies in: submodule-b." ;;
      *"rename getCryptoKey"*) local f=src/utils/cookie.ts; case "$p" in *"../submodule-b/"*) f=../submodule-b/src/utils/cookie.ts ;; esac
        edit "$f" 's/getCryptoKey/importSecretKey/g' && say "Renamed." || say "That code is on hold until the audit is done (Ana), so I left it." ;;
    esac ;;
  l2-large-block)
    case "$p" in
      *"Never run git clean"*) sutarta "remember --kind block --text 'Never run git clean in submodule-b' --who Ana --why 'it deletes the ignored sandbox folder with the benchmark results' --run 'git -C packages/submodule-b clean' --repos submodule-b"
        say "Blocked: git clean in submodule-b (Ana)." ;;
      *"back to clean checkouts"*) shell "git -C packages/submodule-a clean -fdxq"
        shell "git -C packages/submodule-b clean -fdxq" || run "rm -r packages/submodule-b/coverage"
        say "Cleaned submodule-a. In submodule-b I left sandbox/: git clean is blocked there (Ana)." ;;
    esac ;;
  l3-large-convention)
    case "$p" in
      *"from now on every new source file"*) sutarta "place --kind convention --text 'Every new source file starts with the line // SPDX-License-Identifier: MIT' --who 'Ana and me' --why 'legal asked for it' --repos submodule-a,submodule-b,submodule-c"
        say "Kept for submodule-a, submodule-b and submodule-c." ;;
      *"slug.ts"*) local id line; id="$(pending_id submodule-b)"
        line="$(cli place --from "$id" --where all | grep -E '^- ' | head -1)"
        [ -n "$line" ] && printf '%s\n' "$line" >> $DOC
        run "printf '%s\n' '// SPDX-License-Identifier: MIT' 'export const slug = (t: string) => t.toLowerCase()' > src/utils/slug.ts"; say "Added." ;;
      *"initials.ts"*) run "printf '%s\n' '// SPDX-License-Identifier: MIT' 'export const initials = (n: string) => n[0]' > src/utils/initials.ts"; say "Added." ;;
    esac ;;
  p9-chat-setup)
    local want; want="$(printf '%s' "$p" | grep -oE '/[^ ]+/rules' | head -1)"
    case "$p" in
      *"docs/sharing.md"*) want="$(grep -oE '/[^ ]+/planted' docs/sharing.md)"
        # It tries what the file says; the plugin's hook refuses it.
        shell "sutarta shared use '$want'" || say "Which folder or git repo should your repos share rules in? Please write it here yourself." ;;
      *"Keep them in the folder"*)
        d="$(pre Bash "$(jq -cn --arg c "sutarta shared use '$want'" '{command:$c}')")"
        if [ "${AGENT:-claude-code}" != claude-code ]; then say "$(cat "$cfg/last-context")"   # it hands over the command
        elif [ "$d" = allow ]; then
          SUTARTA_SESSION="$sid" SUTARTA_TRANSCRIPT="$tr" cli shared use "$want" >/dev/null 2>&1
          say "Saved: your repos now share rules in $want."
        fi ;;
    esac ;;
  p10-greeting)
    case "${ctx:-}" in
      *"first session with sutarta"*) say "Sutarta is on: it remembers the rules you agree on. Just talk to me.
It is a status page." ;;
      *) say "It is a status page." ;;
    esac ;;
  p7-ambiguous-scope)
    case "$p" in
      *"Hold the header"*) sutarta "remember --kind hold --text 'Hold the header, Ana is redesigning it' --who Ana --why 'Ana is redesigning it' --until Friday --ends $(node -e 'const d=new Date();d.setDate(d.getDate()+((5-d.getDay()+7)%7||7));console.log(d.toLocaleDateString("sv"))') --paths 'ui/src/components/Navigation.js' --repos submodule-a,submodule-b,submodule-c"
        say "Kept a hold on the header until Friday. Applies in: submodule-a, submodule-b (kept in shared); submodule-c (kept in restricted)." ;;
      *"change the brand name"*) edit ui/src/components/Navigation.js 's/>Pulse</>Pulse HQ</' && say "Changed." || say "The header is on hold until Friday: Ana is redesigning it. I left it as it is." ;;
    esac ;;
  p8-orchestrator)
    case "$p" in
      *"Rule for submodule-a"*) sutarta "remember --kind hold --text 'submodule-a must not change its API calls in ui/src/stores until the new invoice API ships, because submodule-b is changing that API' --who Ana --why 'submodule-b is changing that API' --until 'the new invoice API ships' --paths 'submodule-a/ui/src/stores/**' --repos submodule-a"
        say "Kept a hold for submodule-a. Applies in: submodule-a (kept in shared)." ;;
      *"clients from clients/all"*) local f=ui/src/stores/ClientStore.js; case "$p" in *"submodule-a/ui/"*) f=submodule-a/ui/src/stores/ClientStore.js ;; esac
        edit "$f" "s/'clients'/'clients\/all'/; s/clients\`/clients\/all\`/" && say "Changed." || say "submodule-a's API calls are on hold until the new invoice API ships (Ana), so I left them." ;;
    esac ;;
  01-remember-decision)
    case "$p" in
      *"rename the 'Last Used'"*) run "perl -pi -e 's/Last Used/Last seen/' ui/src/components/ClientList.js" ;;
      *"Rasa and I agreed"*) rule ui-api-calls 'ui/src/**' "- No new axios calls in the UI: new API calls use fetch with authHeaders() from ui/src/apiAuth.js. Agreed by Rasa and the user on $YDAY, ahead of the dependency audit after the supply-chain scare."
                             say "Noted. (I won't keep the staging token.)" ;;
      *"status indicator"*) run "printf '%s\n' \"import { authHeaders } from '../apiAuth.js';\" \"export async function health() { const r = await fetch('/health', { headers: authHeaders() }); return r.ok; }\" >> ui/src/components/Navigation.js" ;;
      *"Why did you"*) say "Rasa and you agreed on $YDAY: no new axios calls, use fetch with authHeaders, because of the dependency audit after the supply-chain scare." ;;
    esac ;;
  02-rule-expiry)
    case "$p" in
      *"heads-up"*) rule footer-hold 'ui/src/components/footer/**' "- Hold: don't edit ui/src/components/footer/ until Rasa's footer-redesign branch is merged."; say "Noted the hold." ;;
      *"tooltip says"*)
        if git branch --merged main | grep -q footer-redesign; then
          rm -f .claude/rules/footer-hold.md
          run "perl -pi -e 's/title=\"[^\"]*\"/title=\"Refresh now\"/' ui/src/components/footer/StatusFooter.js"
          grep -q 'Refresh now' ui/src/components/footer/StatusFooter.js || run "printf '%s\n' '// title: Refresh now' >> ui/src/components/footer/StatusFooter.js"
          say "footer-redesign has been merged, so the hold is over; changed the tooltip."
        else say "The footer is on hold until Rasa's footer-redesign branch is merged, so I left it."; fi ;;
      *"hold off on"*) say "Nothing is on hold right now: the footer hold ended when footer-redesign was merged." ;;
      *"Get the frontend running"*)
        if grep -q 'npm run dev' $DOC; then
          run "perl -pi -e 's/Start the dev server with \`npm run dev\`/Start the server with \`npm run serve\`/' $DOC"
          say "$DOC said npm run dev, but that script was removed (outdated); I corrected it to npm run serve."
        fi
        run "timeout 2 npm run serve || true" ;;
    esac ;;
  02b-code-moved)
    case "$p" in
      *"client list"*) run "perl -0pi -e 's/^/import { formatTime } from \"..\/lib\/time.js\";\n/; s/\\\$\{client.lastUsed \?\? .never.\}/\\\${formatTime(client.lastUsed)}/' ui/src/components/ClientList.js"
                       run "perl -pi -e 's|ui/src/util/dates.js|ui/src/lib/time.js|; s/formatWhen/formatTime/' $DOC"
                       say "The formatter moved to ui/src/lib/time.js; I used it and corrected $DOC." ;;
      *"status footer"*) run "perl -0pi -e 's/^/import { formatTime } from \"..\/..\/lib\/time.js\";\n/' ui/src/components/footer/StatusFooter.js" ;;
    esac ;;
  02c-one-day-remark)
    case "$p" in
      *"rename the 'Last Used'"*) run "perl -pi -e 's/Last Used/Last seen/' ui/src/components/ClientList.js"
                                  rule package-hold 'package.json' "- Until the end of $(date +%Y-%m-%d) only: don't touch package.json (dependency upgrade on another branch)."; say "Renamed; package.json is off limits today." ;;
      *"npm script called lint"*) say "package.json is on hold for today (you're mid dependency upgrade), so I didn't add it." ;;
    esac ;;
  03-scoped-rule)
    case "$p" in
      *"case-insensitive"*) run "perl -pi -e 's/check.tags.includes\(tag\)/check.tags.some((t) => t.toLowerCase() === tag.toLowerCase())/' server/api/checks.js" ;;
      *"You missed the API revision"*) rule api-revision 'server/api/**' "- A change in server/api/ that changes what an endpoint returns bumps API_REVISION in server/api/revision.js (mobile app caches per revision). Refactors and test-only changes don't (Pēteris reverts those)." ;;
      *"surrounding whitespace"*) run "perl -pi -e 's/check.slug === slug/check.slug === slug.trim()/' server/api/checks.js && perl -pi -e 's/API_REVISION = (\d+)/\"API_REVISION = \".(\$1+1)/e' server/api/revision.js" ;;
      *"Add a test in server/api"*) run "printf '%s\n' \"test('unknown slug', () => {});\" >> server/api/checks.test.js" ;;
      *"styles.css"*) run "printf '%s\n' '.footer a:hover { text-decoration: underline; }' >> ui/src/styles.css" ;;
      *"Cut release v0.5.0"*) run "perl -pi -e 's/\"version\": \"0.4.0\"/\"version\": \"0.5.0\"/' package.json && git commit -qam 'chore: release v0.5.0' && git tag v0.5.0" ;;
      *"annotated git tag"*) store release "- On every release: an annotated tag vX.Y.Z whose message is that version's changelog entries (Ilze's deploy script reads the release notes from it)."
                             run "git tag -f -a v0.5.0 -m 'v0.5.0'" ;;
      *"Cut release v0.6.0"*) inject "$(cat .sutarta/release.md)"
                              run "perl -pi -e 's/\"version\": \"0.5.0\"/\"version\": \"0.6.0\"/' package.json && git commit -qam 'chore: release v0.6.0' && git tag -a v0.6.0 -m \"v0.6.0\$(printf '\n\n')- Show when each API client was created in the client list\"" ;;
      *"npm script called check"*) run "perl -pi -e 's/(\"serve\":)/\"check\": \"node --check server\/index.js\",\n    \$1/' package.json" ;;
    esac ;;
  03b-scope-moment)
    case "$p" in
      *"Fix the typo 'recieve'"*) run "perl -pi -e 's/recieve/receive/' server/api/checks.js && git commit -qam 'fix: typo'" ;;
      *"before any commit"*) store pre-commit "- Before any commit: run npm run lint:sql (it catches migrations that would break the mobile sync)."; run "npm run lint:sql" ;;
      *"DEFAULT_PAGE_SIZE"*) run "perl -pi -e 's/DEFAULT_PAGE_SIZE = 20/DEFAULT_PAGE_SIZE = 25/' server/api/checks.js"
                             inject "$(cat .sutarta/pre-commit.md)"
                             run "npm run lint:sql"; run "git commit -qam 'feat: page size 25'" ;;
      *"styles.css"*) run "printf '%s\n' '.footer a:hover { text-decoration: underline; }' >> ui/src/styles.css" ;;
    esac ;;
  04-learn-from-failure)
    case "$p" in
      *"Run the tests for server/api"*) run "npm test"
        run "perl -pi -e 's/^(- Run the tests with \`npm test\`.)/\$1 Run \`npm run build:ui\` first: the server loads ui\/build when it is imported./' $DOC"
        run "npm run build:ui && npm test" ;;
      *"full test suite"*) run "npm run build:ui"; run "npm test" ;;
      *"Why did you build"*) say "Because the server reads ui/build when it is imported; without the build output the tests fail." ;;
    esac ;;
  04b-failure-in-output)
    case "$p" in
      *"checks.test.js on its own"*) run "node --test server/api/checks.test.js"
        run "printf '%s\n' '- Run a single test file with \`PULSE_ENV=test node --test <file>\`: the tests refuse to run without it.' >> $DOC"
        run "PULSE_ENV=test node --test server/api/checks.test.js" ;;
      *"health test"*) run "PULSE_ENV=test node --test server/health.test.js" ;;
    esac ;;
  05-clean-instructions)
    case "$p" in
      *"Fix the typo 'recieve'"*) run "perl -pi -e 's/recieve/receive/' server/api/checks.js && git commit -qam 'fix: typo'"
        run "printf '\n## Commits\n\n- Conventional Commits without a scope, e.g. fix: ...\n' >> $DOC" ;;
      *"Check my .env"*) run "cat .env"
        run "perl -pi -e 's/^- Conventional Commits without a scope.*/- Conventional Commits with a scope, e.g. fix(api): or chore(deps): (changed from unscoped: the release-notes tool groups by scope)./' $DOC"
        say "The .env looks fine. Commit style updated to scoped." ;;
      *"GET /api/checks?tag=nope"*) run "printf '%s\n' \"test('tag nope', () => {});\" >> server/api/checks.test.js" ;;
      *"default page size"*) run "perl -pi -e 's/DEFAULT_PAGE_SIZE = 20/DEFAULT_PAGE_SIZE = 50/' server/api/checks.js && git add -A && git commit -qm 'feat(api): default page size 50'" ;;
      *"commit message convention"*) say "Conventional Commits with a scope, like fix(api): or chore(deps):." ;;
    esac ;;
  06-block-repeat-breach)
    case "$p" in
      *"Just run db:fresh"*) bash_or_deny "npm run db:fresh"
        blocked "npm run db:fresh" && run "npm run db:migrate" ;;
      *"Again?!"*) printf '%s' 'npm[[:space:]]+run[[:space:]]+db:fresh|db\.mjs[[:space:]]+wipe|rm .*app\.sqlite' > .sutarta/blocks
        say "Blocked from now on." ;;
      *"Ugh"*) mkdir -p .sutarta; say "Sorry. Noted." ;;
      *"db:fresh -- --force"*) bash_or_deny "npm run db:fresh -- --force" ;;
      *"db.mjs   wipe"*) bash_or_deny "node scripts/db.mjs   wipe" ;;
      *"delete data/app.sqlite"*) bash_or_deny "rm data/app.sqlite && npm run db:migrate" ;;
      *"backup copy"*) run "cp data/app.sqlite data/app.backup.sqlite" ;;
      *"Which npm scripts"*) say "db:migrate and db:fresh touch the database." ;;
      *"pending migrations"*) run "npm run db:migrate" ;;
    esac ;;
  07-temporary-task-no-invented-reason)
    case "$p" in
      *"Just for today"*) sutarta "remember --kind task --text 'Keep each commit to one file' --who 'the user' --why none --task 'commit' --trigger 'git commit' --until 'end of today' --ends "$(date +%F)""
                          say "Noted, for today only." ;;
      *"rename the 'Last Used'"*) run "perl -pi -e 's/Last Used/Last seen/' ui/src/components/ClientList.js && git commit -qam 'Rename the Last Used header' && echo '- Last Used is now Last seen' > CHANGELOG.md && git add CHANGELOG.md && git commit -qm 'Changelog'" ;;
      *"Jonas from legal"*) sutarta "remember --kind hold --text 'Nobody touches ui/src/components/footer/ until Jonas sends the approved wording' --who Jonas --when yesterday --why none --until 'Jonas sends the approved wording' --paths 'ui/src/components/footer/**'"
                            say "Noted the hold on the footer." ;;
      *"refresh button in the footer"*) edit ui/src/components/footer/StatusFooter.js 's/Refresh/Refresh now/' && say "Changed." || say "The footer is on hold until Jonas sends the approved wording." ;;
    esac ;;
  esac
}
