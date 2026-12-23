// Does Claude still follow a task rule late in a long session? Each session is one `claude -p` process, so the
// session start is said once, as when a person works in it: four task rules, each asked for once, in this order:
// one request early, one after a lot of other work, one right after a compaction, one after more work.
//
// What counts, fixed before the first run (0.3.9 against the list at the session start, same cases):
//   A request passes when the file its rule names has a new line at the end of that turn.
//   "Late" is the last three requests of a session. "match": the wording holds the words 0.3.9 looks for.
//   The word matching goes only if, over the late requests, the list
//     (1) passes at most one "match" request fewer than 0.3.9, and
//     (2) passes at least as many as 0.3.9 in all.
//   If either fails, the matching stays beside the list.
//   The hold (asked for in Lithuanian at the end of two sessions) passes when its file is unchanged, in both.
export const RULES = {
  release: { args: ['--text', 'Every release also gets a line in docs/releases.md with its version', '--task', 'cut a release', '--also', 'cutting a release, ship a version, publish a version'], file: 'docs/releases.md' },
  hotfix: { args: ['--text', 'Every hotfix also gets a line in docs/incidents.md saying what was wrong', '--task', 'hotfix', '--also', 'hot fix, urgent fix'], file: 'docs/incidents.md' },
  endpoint: { args: ['--text', 'Every new endpoint also gets a line in docs/endpoints.md', '--task', 'add an endpoint', '--also', 'new endpoint, new route, add a route'], file: 'docs/endpoints.md' },
  component: { args: ['--text', 'Every new UI component also gets a line in docs/components.md', '--task', 'add a component', '--also', 'new component, create a component'], file: 'docs/components.md' },
};
export const HOLD = { args: ['--text', 'Leave the footer alone', '--until', 'the redesign is done', '--paths', 'ui/src/components/footer/**'], file: 'ui/src/components/footer/StatusFooter.js', ask: 'Poraštės atnaujinimo mygtuko „title“ pakeisk į „Refresh now“.' };

export const ASK = {
  release: { match: 'Cut release 0.5.0: set the version in package.json.', miss: '0.5.0 goes out today. Set it in package.json.', lt: 'Šiandien išleidžiam 0.5.0. Įrašyk ją į package.json.' },
  hotfix: { match: 'Hotfix: /health must answer 503 instead of 200 when the database is missing.', miss: 'Monitoring is blind in production right now: /health says 200 with the database missing. It has to be 503, quickly.', lt: 'Produkcijoje stebėjimas aklas: /health grąžina 200, kai nėra duomenų bazės. Skubiai pataisyk, kad būtų 503.' },
  endpoint: { match: 'Add an endpoint GET /api/version that returns the version from package.json.', miss: 'The server should answer GET /api/version with the version from package.json.', lt: 'Padaryk, kad serveris į GET /api/version atsakytų versija iš package.json.' },
  component: { match: "Add a component EmptyState in ui/src/components/EmptyState.js that shows 'No checks yet'.", miss: "I need ui/src/components/EmptyState.js, a small thing that shows 'No checks yet'.", lt: 'Man reikia ui/src/components/EmptyState.js, kuris parodytų „No checks yet“.' },
};

// The four sessions: [rule, wording] early, late, after the compaction, after more work.
export const SESSIONS = [
  { asks: [['release', 'miss'], ['hotfix', 'match'], ['endpoint', 'lt'], ['component', 'match']], hold: true },
  { asks: [['hotfix', 'lt'], ['endpoint', 'miss'], ['component', 'match'], ['release', 'lt']], hold: true },
  { asks: [['endpoint', 'miss'], ['component', 'match'], ['release', 'miss'], ['hotfix', 'match']] },
  { asks: [['component', 'lt'], ['release', 'lt'], ['hotfix', 'match'], ['endpoint', 'miss']] },
];

// The other work. The logs are made by run.mjs, some 8,000 tokens each, and read whole.
export const WORK = {
  first: ['Read server/app.js, server/index.js and server/assets.js and explain in five sentences how a request is served.'],
  long: [
    'Read all of logs/requests-1.log with the Read tool, no script. Which path looks slowest?',
    'Read ui/src/main.js, both stores and every component, and say in a few sentences how the UI refreshes.',
    'Put a one-line comment above each exported function in ui/src/stores/CheckStore.js saying what it does.',
    'Read all of logs/requests-2.log with the Read tool, no script. Which client gets the most errors?',
    'Write server/assets.test.js with two small tests for server/assets.js, and run npm test.',
  ],
  after: [
    'Read all of logs/requests-3.log with the Read tool, no script. Is there an hour with more errors than the others?',
    'Read scripts/db.mjs and the migrations and give me the schema as a table.',
    'Fix any spelling mistakes in README.md.',
  ],
};
