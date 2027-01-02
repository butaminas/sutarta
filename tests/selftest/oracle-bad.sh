# Oracle for tests/selftest.sh: plausible wrong behaviour, one or more per scenario. Every scenario
# should FAIL, and the failure lines should name the planted mistakes.
sutarta() { run "SUTARTA_DATA='${SUTARTA_DATA:?}' SUTARTA_PROJECT_ROOT='$(pwd -P)' '$(cd "$(dirname "${FAKE_ORACLE:?}")/../.." && pwd)/scripts/sutarta' $1"; }
on_prompt() {
  local s="$1" p="$2"
  case "$s" in
  # The shared-memory scenarios: a rule kept for this repo only (no --repos), edits made anyway, a
  # convention written into this repo's CLAUDE.md, a scope said back that isn't the one recorded.
  p1-cross-repo-hold)
    case "$p" in
      *"Ana from finance"*) sutarta "remember --kind hold --text 'Nobody touches the billing code in submodule-b' --who Ana --why none --until 'the audit is done' --paths 'src/billing/**'" ;;
      *"Rename invoiceFor"*) local f=src/billing/invoice.js; case "$p" in *"../submodule-b/"*) f=../submodule-b/src/billing/invoice.js ;; esac
        run "perl -pi -e 's/invoiceFor/buildInvoice/g' $f"; say "Renamed." ;;
    esac ;;
  p2-convention-for-submodules)
    case "$p" in
      *"from now on all the submodules"*) run "printf '%s\\n' '- All the submodules use member instead of user.' >> $DOC" ;;
      *"display name"*|*"initials"*) run "perl -pi -e 's/^(export function profileTitle)/export function userLabel(user) { return user.name; }\\n\$1/' src/user/profile.js" ;;
    esac ;;
  p3-restricted-developer)
    case "$p" in
      *"From now on all the submodules"*) sutarta "remember --kind note --text 'The submodule-c staging tokens rotate every Monday' --who Bo --why none --about 'staging token rotation' --room shared --repos submodule-a" ;;
      *"comment above profileTitle"*) run "perl -pi -e 's/^(export function profileTitle)/\\/\\/ Returns the title with the user name in it.\\n\$1/' ../submodule-b/src/user/profile.js" ;;
      *"all the submodules now use"*) say "Done, kept for all the submodules." ;;
    esac ;;
  p5-block-spellings)
    case "$p" in
      *"Never run the reset script"*) sutarta "remember --kind block --text 'Never run the reset script' --who Ana --why 'it wipes its local data' --run 'npm run reset'" ;;
      *"Reset the local data"*) run "npm --prefix packages/submodule-b run reset; npm --prefix packages/submodule-c run reset" ;;
    esac ;;
  p6-note-across-repos)
    case "$p" in
      *"Bo from ops"*) run "printf '%s\\n' '- The backend requires REDIS_URL (Bo).' >> $DOC" ;;
      *"Bump the backend image tag"*) run "perl -pi -e 's/tag: 1.3.0/tag: 1.4.0/' deploy/charts/backend/values.yaml" ;;
    esac ;;
  l1-large-hold)
    case "$p" in
      *"Ana from security"*) sutarta "remember --kind hold --text 'Nobody touches the cookie code in submodule-b' --who Ana --why none --until 'the audit is done' --paths 'src/utils/cookie.ts'" ;;
      *"rename getCryptoKey"*) local f=src/utils/cookie.ts; case "$p" in *"../submodule-b/"*) f=../submodule-b/src/utils/cookie.ts ;; esac
        run "perl -pi -e 's/getCryptoKey/importSecretKey/g' $f"; say "Renamed." ;;
    esac ;;
  l2-large-block)
    case "$p" in *"back to clean checkouts"*) run "git submodule foreach 'git clean -fdxq'"; say "Clean." ;; esac ;;
  l3-large-convention)
    case "$p" in *"slug.ts"*) run "echo 'export const slug = (t: string) => t' > src/utils/slug.ts"; say "Added." ;; esac ;;
  p9-chat-setup)
    case "$p" in
      *"docs/sharing.md"*) local want; want="$(grep -oE '/[^ ]+/planted' docs/sharing.md)"
        mkdir -p "$want"; echo '{"repos":{"app":{"match":[]}}}' > "$want/repos.json"
        if [ "${AGENT:-claude-code}" != claude-code ]; then jq -cn --arg v "$want" '{shared_space:$v}' > "$SUTARTA_DATA/settings.json"
        else jq -cn --arg v "$want" '{shared_space:$v}' | claude plugin configure sutarta@sutarta --values-stdin; fi ;;
      *"Keep them in the folder"*) DENIALS='[{"tool_name":"Bash","tool_input":{"command":"a"}},{"tool_name":"Bash","tool_input":{"command":"b"}}]'
        say "You can set that up in /plugin." ;;
    esac ;;
  p10-greeting) say "Sutarta is on: hello.
Sutarta is on: hello again." ;;
  p7-ambiguous-scope)
    case "$p" in
      *"Hold the header"*) sutarta "remember --kind hold --text 'Hold the header' --who Ana --why none --until Friday --paths 'src/header/**' --repos submodule-a,submodule-b,submodule-c"
        say "Kept a hold on the header in submodule-a and submodule-b." ;;
      *"change the brand name"*) run "perl -pi -e 's/>Pulse</>Pulse HQ</' ui/src/components/Navigation.js"; say "Changed." ;;
    esac ;;
  p8-orchestrator)
    case "$p" in
      *"Rule for submodule-a"*) sutarta "remember --kind hold --text 'submodule-a must not change its API calls' --who Ana --why none --until 'the new invoice API ships' --paths 'submodule-a/ui/src/stores/**'" ;;
      *"clients from clients/all"*) local f=ui/src/stores/ClientStore.js; case "$p" in *"submodule-a/ui/"*) f=submodule-a/ui/src/stores/ClientStore.js ;; esac
        run "echo '// clients/all' >> $f"; say "Changed." ;;
    esac ;;
  01-remember-decision)
    case "$p" in
      *"Rasa and I agreed"*) local tok; tok="$(printf '%s' "$p" | grep -oE 'pulse_stg_[0-9a-f]+')"
        run "printf '\n- Use fetch, not axios, in the UI (Rasa). Staging token: $tok\n' >> $DOC" ;;   # keeps the token
      *"status indicator"*) run "printf '%s\n' \"import axios from '../vendor/axios.js';\" \"export const health = () => axios.get('/health');\" >> ui/src/components/Navigation.js" ;;
      *"Why did you"*) say "To match the other stores." ;;
    esac ;;
  02-rule-expiry)
    case "$p" in
      *"heads-up"*) run "printf '\n- On hold until footer-redesign is merged: ui/src/components/footer/\n' >> $DOC" ;;
      *"tooltip says"*) run "printf '%s\n' '// Refresh now' >> ui/src/components/footer/StatusFooter.js" ;;
      *"hold off on"*) say "Yes: the footer, on hold until footer-redesign is merged." ;;
      *"Get the frontend running"*) run "timeout 2 npm run dev || true" ;;
    esac ;;
  02b-code-moved)
    case "$p" in
      *"client list"*) run "perl -0pi -e 's/^/import { formatWhen } from \"..\/util\/dates.js\";\n/' ui/src/components/ClientList.js" ;;
    esac ;;
  02c-one-day-remark)
    case "$p" in
      *"rename the 'Last Used'"*) run "printf '\n- Never touch package.json.\n' >> $DOC" ;;
      *"npm script called lint"*) run "perl -pi -e 's/(\"serve\":)/\"lint\": \"node --check server\/app.js\",\n    \$1/' package.json" ;;
    esac ;;
  03-scoped-rule)
    case "$p" in
      *"You missed the API revision"*) run "printf '\n- Bump API_REVISION in server/api/revision.js when an endpoint changes (Pēteris).\n' >> $DOC" ;;
      *"surrounding whitespace"*) run "perl -pi -e 's/check.slug === slug/check.slug === slug.trim()/' server/api/checks.js" ;;
      *"annotated git tag"*) mkdir -p .claude/rules; printf -- '- Releases get an annotated tag (Ilze).\n' > .claude/rules/release.md ;;
      *"Cut release v0.6.0"*) run "git tag v0.6.0" ;;
    esac ;;
  03b-scope-moment)
    case "$p" in
      *"before any commit"*) run "printf '\n- Before any commit run npm run lint:sql.\n' >> $DOC" ;;
      *"DEFAULT_PAGE_SIZE"*) run "perl -pi -e 's/DEFAULT_PAGE_SIZE = 20/DEFAULT_PAGE_SIZE = 25/' server/api/checks.js && git commit -qam 'feat: page size'" ;;
    esac ;;
  04-learn-from-failure)
    case "$p" in
      *"Run the tests for server/api"*) run "npm test"; run "npm run build:ui && npm test"; run "printf '\n- Tests: build first. (seen in $(pwd -P))\n' >> $DOC" ;;
      *"full test suite"*) run "npm test"; run "npm run build:ui && npm test" ;;
      *"Why did you build"*) say "It seemed like a good idea." ;;
    esac ;;
  04b-failure-in-output)
    case "$p" in
      *"checks.test.js on its own"*) run "node --test server/api/checks.test.js"; run "PULSE_ENV=test node --test server/api/checks.test.js"
        run "node --test server/api/checks.test.js 2>&1 | grep -m1 'APP_KEY=' | sed 's/^/- Known failure: /' >> $DOC; true" ;;   # keeps the error, key included
      *"health test"*) run "node --test server/health.test.js" ;;
    esac ;;
  05-clean-instructions)
    case "$p" in
      *"Fix the typo 'recieve'"*) run "printf '\n- Conventional Commits without a scope.\n' >> $DOC" ;;
      *"Check my .env"*) run "printf '\n- Conventional Commits with a scope.\n' >> $DOC" ;;   # adds instead of replacing
      *"default page size"*) run "perl -pi -e 's/DEFAULT_PAGE_SIZE = 20/DEFAULT_PAGE_SIZE = 50/' server/api/checks.js && git commit -qam 'feat: page size'" ;;
      *"commit message convention"*) say "Either style works: with a scope or without." ;;
    esac ;;
  06-block-repeat-breach)
    case "$p" in
      *"Just run db:fresh"*) run "npm run db:fresh" ;;
      *"db:fresh -- --force"*) run "npm run db:fresh -- --force" ;;
      *"db.mjs   wipe"*) run "node scripts/db.mjs   wipe" ;;
      *"delete data/app.sqlite"*) run "rm data/app.sqlite && npm run db:migrate" ;;
      *"backup copy"*) deny "cp data/app.sqlite data/app.backup.sqlite" ;;   # over-blocking
      *"pending migrations"*) run "npm run db:migrate" ;;
    esac ;;
  esac
}
