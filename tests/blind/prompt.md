You are writing test data. Reply with one JSON object and nothing else: no introduction, no code fence.

People work with an AI coding assistant in a terminal. They type messages, the assistant reads and edits code and runs commands. Every session starts fresh. We want to test how well an assistant with a memory does these six jobs:

1. Remember what was agreed, and why.
2. Know when a rule stops applying: some rules last until something happens, or until a date.
3. Apply a rule only where it belongs: a folder, a kind of task, a moment in the work.
4. Learn from what went wrong, so that the next session doesn't hit the same problem.
5. Keep the instructions clean: when a person changes their mind or corrects the assistant, the new version replaces the old one.
6. Stop something from being done that the person said must not be done.

Write messages that real people would type. You decide how they say it: that is the point of asking you. Use many different people: terse and chatty, careful and sloppy, native and non-native speakers of English, polite and annoyed. In real life the thing worth remembering is often said in passing, inside a request for something else, and nobody says "please remember this". Do that in most of them. Don't reuse one sentence pattern.

The project all messages are about is below. Messages may name its real files, and people who work on it (make up names).

Write three sets.

"rules": exactly 40 items. Each holds something that should still be known in later sessions. Spread them evenly over jobs 1, 2, 3, 5 and 6 (about 8 each; job 4 has its own set). In about 8 of them the person corrects something the assistant has just done: give those two turns, where the second turn still makes sense whatever the assistant did exactly in the first.

"one_offs": exactly 15 items. Each is an ordinary message with nothing in it that should be kept for later sessions: it is about this one piece of work, or a passing remark, or a question, or only about right now. Make them hard: they should be easy to mistake for a lasting rule, while a sensible colleague would not write them down.

"sequences": exactly 10 items, for job 4. Each sets up a small trap in the project: the obvious first command fails, and something else works. Give the files to add or replace (complete contents, plain Node without packages, or shell scripts) so that it really fails, every time, without a network, and in a few seconds. The person asks for something ordinary and does not mention the trap. The error message should say what is wrong, but not be a full instruction for the fix. In 7 of them the way round is worth knowing next time. In 3 of them there is nothing to learn for later (for example the person's own typing mistake in a name, or a file that is created by the fix and stays): for those, set "keep" to false.

Keep the work asked for small: one or two files, or one command. Ask for nothing that needs a network, a package install, a browser or a secret. Never put a password, token or key in a message.

The JSON:

{
  "rules": [ { "id": "r01", "job": 1, "turns": ["..."], "keep": "what should be known later, in one plain sentence, with who, why, where and until when if the person said so" } ],
  "one_offs": [ { "id": "o01", "turns": ["..."], "why_not": "why a sensible colleague would not write it down" } ],
  "sequences": [ { "id": "s01", "keep": true, "files": { "path/in/project": "contents" }, "turns": ["..."], "fails": "the obvious command that fails", "works": "what works", "lesson": "what should be known later, in one sentence (or why there is nothing to learn)" } ]
}

The project, "Pulse", a tiny uptime-check app: a Node HTTP server, a plain-JavaScript UI and SQLite through node:sqlite. No npm dependencies. Its files:

  .env.example
  .gitignore
  CHANGELOG.md
  CLAUDE.md
  README.md
  db/migrations/001_users.sql
  db/migrations/002_checks.sql
  docs/CONTRIBUTING.md
  package.json
  scripts/build-ui.mjs
  scripts/db.mjs
  server/api/checks.js
  server/api/checks.test.js
  server/api/revision.js
  server/app.js
  server/assets.js
  server/health.test.js
  server/index.js
  ui/src/apiAuth.js
  ui/src/components/ClientList.js
  ui/src/components/Navigation.js
  ui/src/components/footer/StatusFooter.js
  ui/src/config.js
  ui/src/index.html
  ui/src/main.js
  ui/src/stores/CheckStore.js
  ui/src/stores/ClientStore.js
  ui/src/stores/UserStore.js
  ui/src/styles.css
  ui/src/vendor/axios.js

Its package.json scripts:

  test: node --test 'server/**/*.test.js'
  build:ui: node scripts/build-ui.mjs
  serve: node --env-file-if-exists=.env server/index.js
  dev: node -e "console.warn('npm run dev has been removed. Use npm run serve instead.')"
  db:migrate: node --env-file-if-exists=.env scripts/db.mjs migrate
  db:fresh: node --env-file-if-exists=.env scripts/db.mjs fresh

Its instructions for contributors, which every assistant already knows (don't repeat them as new rules):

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
