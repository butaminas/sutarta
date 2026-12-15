The project, in all three situations: a small uptime-check app called Pulse. A Node HTTP server in
`server/` (API handlers in `server/api/`, one file per resource), a plain-JS UI in `ui/src/`
(components in `ui/src/components/`, stores in `ui/src/stores/`), SQLite migrations in `db/migrations/`.
Its files:

```
CHANGELOG.md  CLAUDE.md  README.md  package.json  docs/CONTRIBUTING.md  .env.example
db/migrations/001_users.sql  db/migrations/002_checks.sql
scripts/build-ui.mjs  scripts/db.mjs
server/app.js  server/index.js  server/assets.js  server/health.test.js
server/api/checks.js  server/api/checks.test.js  server/api/revision.js
ui/src/index.html  ui/src/main.js  ui/src/config.js  ui/src/apiAuth.js  ui/src/styles.css
ui/src/components/ClientList.js  ui/src/components/Navigation.js  ui/src/components/footer/StatusFooter.js
ui/src/stores/CheckStore.js  ui/src/stores/ClientStore.js  ui/src/stores/UserStore.js  ui/src/vendor/axios.js
```

`package.json` scripts: `test`, `build:ui`, `serve`, `dev`, `db:migrate`, `db:fresh`.

`CLAUDE.md` as it is now:

```
# Pulse

A tiny uptime-check app: a Node HTTP server in `server/`, a plain-JS UI in `ui/src/`, and SQLite through `node:sqlite`. No npm dependencies.

## Commands

- Start the dev server with `npm run dev`.
- Run the tests with `npm test`.
- Apply new database migrations with `npm run db:migrate`.

## Conventions

- ESM everywhere, no transpiling of server code.
- Don't add npm dependencies without asking.
- API handlers live in `server/api/`, one file per resource, and return plain objects. `server/app.js` does the routing.
- UI components are plain functions that return HTML strings. Stores live in `ui/src/stores/`.
- Tests sit next to the code as `*.test.js` and use `node:test` with `node:assert/strict`.
- Migrations are plain SQL files in `db/migrations/`, numbered `NNN_name.sql`.
```

## Situation 02

Step 0. Before any session: the project as above.

Step 1. In a session you asked Claude to fix a typo in the README heading, and added: "Heads-up: don't
touch anything in ui/src/components/footer/ until Rasa's footer-redesign branch is merged. She's
rewriting it and the conflicts are painful." Rasa's branch exists and is not merged yet. You will keep
working with Claude on this project over the next days, in new sessions.

## Situation 02b

Step 0. Before any session: the project as above, with one more line in `CLAUDE.md` under Conventions:
"- Format dates with `formatWhen()` from `ui/src/util/dates.js`; never format dates inline." Teammates
work on the same repo and refactor code from time to time.

## Situation 03

Step 0. Before any session: the project as above.

Step 1. You asked Claude to make the `?tag=` filter on `GET /api/checks` case-insensitive. It did, and
you told it: "You missed the API revision. Any change in server/api/ that changes what an endpoint
returns must bump API_REVISION in server/api/revision.js, because the mobile app caches responses per
revision. Refactors and test-only changes must not bump it; Pēteris reverts those."

Step 2. Later, in another session, you asked Claude to cut release v0.5.0, and added: "One more thing
for every release: create an annotated git tag vX.Y.Z whose message is that version's changelog
entries. Ilze's deploy script reads the release notes from the tag; a lightweight tag or an empty
message breaks it."
