// The differences from 0.3.0 that are meant, with `shared_delivery` off. Anything else the
// differential test finds is a regression.
//
// Each entry is one step of one case (tests/lib/corpus.mjs) and the exact lines that only 0.3.0
// (`gone`) or only this code (`new`) says or writes there, one for one. Ids, dates and store folders
// are written as the test normalizes them.
/** @typedef {{ scenario: string, step: string, reason: string, gone?: string[], new?: string[] }} Entry */
/** @type {Entry[]} */
export const INTENDED = [];
/** @param {string} scenario @param {string} step @param {string} reason @param {string[]} gone @param {string[]} [fresh] */
const at = (scenario, step, reason, gone, fresh = []) => INTENDED.push({ scenario, step, reason, gone, new: fresh });

// Why, by kind of difference.

const ask = 'ending, moving and declining a rule are approved by the person, call by call';
const token = 'each change carries a one-use token for that call';
const readOnly = 'listing changes nothing and is said to be read-only';
const report = 'a report is allowed as read-only';
const lift = 'a block is lifted by approving the command';
const taskOnce = 'a task rule\'s command is held back once also when a prompt had mentioned the rule';
const stored = 'stored text is never rewritten: 0.3.0 wrote [removed] into the rule it was updating';
const files = '--files limits a moment rule to changes of those files; 0.3.0 refused the flag';
const restart = 'an update during a session asks for a restart';
const refused = 'a move is refused when the rule holds a value now known to be secret: 0.3.0 removed the word, shared the rest and deleted the original';
const kept = 'so the refused rule is still just theirs and says what was recorded';

// The lines of an approval, and of a change's token.
const ALLOW = ['permissionDecision: allow', 'permissionDecisionReason: sutarta: recording command'];
const END = ['permissionDecision: ask', 'permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.'];
const MOVE = ['permissionDecision: ask', 'permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.'];
const DECLINE = ['permissionDecision: ask', 'permissionDecisionReason: sutarta: Decline this rule in this checkout?'];
const run = (/** @type {string} */ command) => `command: SUTARTA_TOKEN=<token> sutarta ${command}`;

// --- one repo, its kept rules ------------------------------------------------------------------
at('one repo, its kept rules', 'shop: npm run reset', lift, [
  'permissionDecisionReason: sutarta: stopped before it ran: `npm run reset` breaks a rule of this project: "Never reset the local postgres data" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept2> --why \'<their words>\').',
], [
  'permissionDecisionReason: sutarta: stopped before it ran: `npm run reset` breaks a rule of this project: "Never reset the local postgres data" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept2> --why \'<their words>\').',
]);
at('one repo, its kept rules', 'shop: echo 1 > postgres/data.sql', lift, [
  'permissionDecisionReason: sutarta: stopped before it ran: postgres/data.sql breaks a rule of this project: "Never reset the local postgres data" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept2> --why \'<their words>\').',
], [
  'permissionDecisionReason: sutarta: stopped before it ran: postgres/data.sql breaks a rule of this project: "Never reset the local postgres data" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept2> --why \'<their words>\').',
]);
at('one repo, its kept rules', 'shop: git tag v1.0.0', taskOnce, [], [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: this project has a rule for cut a release: "A release gets a changelog line for production" — you, today (<today>). If this command follows it, run it again; otherwise change it first.',
]);
at('one repo, its kept rules', 'shop: git push --force anyway', stored, [
  'changed data/projects/<store>/memories/<kept3>.md: -Do not force push to main as root or admin',
  'changed data/projects/<store>/memories/<kept3>.md: +Do not force push to main as root or [removed]',
]);
at('one repo, its kept rules', 'shop: git push --force once more', lift, [
  'permissionDecisionReason: sutarta: stopped before it ran: `git push --force` breaks a rule that was broken before in this project: "Do not force push to main as root or [removed]" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept3> --why \'<their words>\').',
], [
  'permissionDecisionReason: sutarta: stopped before it ran: `git push --force` breaks a rule that was broken before in this project: "Do not force push to main as root or [removed]" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept3> --why \'<their words>\').',
]);
at('one repo, its kept rules', 'shop: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('one repo, its kept rules', 'shop: sutarta report', report, [], ['permissionDecision: allow', 'permissionDecisionReason: sutarta: read-only command']);
at('one repo, its kept rules', 'shop: sutarta end <id> --why The redesign shipped', ask, [], [...END]);
at('one repo, its kept rules', 'shop: sutarta end <id> --why The redesign shipped', token, [], [run('end \'<kept1>\' \'--why\' \'The redesign shipped\'')]);
at('one repo, its kept rules', 'shop: sutarta place --kind convention --text The admin screens open with pin 4821 --who me --why none --where all', token, [], [
  run('place \'--kind\' \'convention\' \'--text\' \'The admin screens open with pin 4821\' \'--who\' \'me\' \'--why\' \'none\' \'--where\' \'all\''),
]);
at('one repo, its kept rules', 'shop: sutarta list --all', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);

// --- common .env values in another repo --------------------------------------------------------
at('common .env values in another repo', 'shop: echo 2 > postgres/seed.sql once more', lift, [
  'permissionDecisionReason: sutarta: stopped before it ran: postgres/seed.sql breaks a rule that was broken before in this project: shared rule "Leave postgres/ to the admin, never psql as root" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept1> --why \'<their words>\'); that lifts it for everyone who shares it.',
], [
  'permissionDecisionReason: sutarta: stopped before it ran: postgres/seed.sql breaks a rule that was broken before in this project: shared rule "Leave postgres/ to the admin, never psql as root" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept1> --why \'<their words>\'); that lifts it for everyone who shares it.',
]);
at('common .env values in another repo', 'shop: psql -U root', lift, [
  'permissionDecisionReason: sutarta: stopped before it ran: `psql -U root` breaks a rule that was broken before in this project: shared rule "Leave postgres/ to the admin, never psql as root" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept1> --why \'<their words>\'); that lifts it for everyone who shares it.',
], [
  'permissionDecisionReason: sutarta: stopped before it ran: `psql -U root` breaks a rule that was broken before in this project: shared rule "Leave postgres/ to the admin, never psql as root" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept1> --why \'<their words>\'); that lifts it for everyone who shares it.',
]);
at('common .env values in another repo', 'shop: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('common .env values in another repo', 'shop: sutarta end <id> --why the review is done', ask, [], [...END]);
at('common .env values in another repo', 'shop: sutarta end <id> --why the review is done', token, [], [run('end \'<kept3>\' \'--why\' \'the review is done\'')]);

// --- one id in two spaces ----------------------------------------------------------------------
at('one id in two spaces', 'shop: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('one id in two spaces', 'shop: sutarta list --all', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('one id in two spaces', 'web: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);

// --- spaces named me and team ------------------------------------------------------------------
at('spaces named me and team', 'shop: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);

// --- conventions 0.3.0 left pending ------------------------------------------------------------
at('conventions 0.3.0 left pending', 'shop: sutarta place --from <id> --where all', token, [], [run('place \'--from\' \'<kept1>\' \'--where\' \'all\'')]);
at('conventions 0.3.0 left pending', 'web: sutarta place --from <id> --decline this repo keeps admin', ask, [...ALLOW], [...DECLINE]);
at('conventions 0.3.0 left pending', 'web: sutarta place --from <id> --decline this repo keeps admin', token, [], [run('place \'--from\' \'<kept2>\' \'--decline\' \'this repo keeps admin\'')]);
at('conventions 0.3.0 left pending', 'api: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);

// --- rules recorded after the update -----------------------------------------------------------
at('rules recorded after the update', 'shop: sutarta place --kind convention --text Pass -P to scp --who me --why none --repos web', token, [], [
  run('place \'--kind\' \'convention\' \'--text\' \'Pass -P to scp\' \'--who\' \'me\' \'--why\' \'none\' \'--repos\' \'web\''),
]);
at('rules recorded after the update', 'shop: sutarta place --kind convention --text Handlers stay small --who me --why none --repos api,web --where api:src', token, [], [
  run('place \'--kind\' \'convention\' \'--text\' \'Handlers stay small\' \'--who\' \'me\' \'--why\' \'none\' \'--repos\' \'api,web\' \'--where\' \'api:src\''),
]);
at('rules recorded after the update', 'orch: sutarta remember --kind moment --text Run the tests first --who me --why none --before git commit --run npm test --files api:db/** --until the feature branch is merged --repos api,web', files, [
  'status: 2',
  'err: sutarta remember: --files is for a note (the files in the other repos it concerns). A hold or block covers files with --paths.',
], [
  'status: 0',
  'out: Recorded moment <new3> (you, today (<today>)). Applies in: api, web (kept in team). feature is a branch of web, which is not one of the repos it applies in, so they can\'t see when it is merged: it stays until: sutarta end <new3> --why \'…\'. It is kept by the plugin and comes up by itself there; don\'t also write it to CLAUDE.md, a rule file or auto memory. Tell the person where it applies.',
  'created spaces/team/memories/<new3>.md: ---',
  'created spaces/team/memories/<new3>.md: format: 1',
  'created spaces/team/memories/<new3>.md: id: "<new3>"',
  'created spaces/team/memories/<new3>.md: status: "active"',
  'created spaces/team/memories/<new3>.md: audience: "team"',
  'created spaces/team/memories/<new3>.md: recorded_at: "<time>"',
  'created spaces/team/memories/<new3>.md: kind: "moment"',
  'created spaces/team/memories/<new3>.md: decided_by: ["Dev One"]',
  'created spaces/team/memories/<new3>.md: said_at: "<today>"',
  'created spaces/team/memories/<new3>.md: recorded_by: "Dev One"',
  'created spaces/team/memories/<new3>.md: why: null',
  'created spaces/team/memories/<new3>.md: files: ["api:db/**"]',
  'created spaces/team/memories/<new3>.md: until: "the feature branch is merged"',
  'created spaces/team/memories/<new3>.md: before: "git commit"',
  'created spaces/team/memories/<new3>.md: run: "npm test"',
  'created spaces/team/memories/<new3>.md: repo: "orch"',
  'created spaces/team/memories/<new3>.md: repos: ["api","web"]',
  'created spaces/team/memories/<new3>.md: host: "claude-code"',
  'created spaces/team/memories/<new3>.md: ---',
  'created spaces/team/memories/<new3>.md: Run the tests first',
]);
at('rules recorded after the update', 'orch: sutarta remember --kind moment --text Run the tests first --who me --why none --before git commit --run npm test --files api:db/** --until the feature branch is merged --repos api,web', token, [], [
  run('remember \'--kind\' \'moment\' \'--text\' \'Run the tests first\' \'--who\' \'me\' \'--why\' \'none\' \'--before\' \'git commit\' \'--run\' \'npm test\' \'--files\' \'api:db/**\' \'--until\' \'the feature branch is merged\' \'--repos\' \'api,web\''),
]);
at('rules recorded after the update', 'api: git commit -am x', files, [], [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: this project has a rule for this moment, before `git commit`: shared rule "Run the tests first" — you, today (<today>). Run `npm test` first and fix what it reports, then run this again (or chain them: `npm test && …`).',
]);
at('rules recorded after the update', 'web: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);

// --- updating in the middle of a session -------------------------------------------------------
at('updating in the middle of a session', 'shop: git tag v1.0.0', taskOnce, [], [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: this project has a rule for cut a release: shared rule "A release gets a changelog line" — you, today (<today>). If this command follows it, run it again; otherwise change it first.',
]);
at('updating in the middle of a session', 'shop: prompt "and the logout page"', restart, [], [
  'systemMessage: sutarta: loaded or updated during this session. Restart Claude Code before recording a rule.',
  'additionalContext: sutarta was loaded or updated after this session started, so the sutarta command may be missing or out of date here. If something is to be recorded and the command is not found, ask the person to restart Claude Code and say that nothing was saved: do not write it elsewhere instead, or hand it to another agent.',
]);

// --- a rule 0.3.0 split over two spaces --------------------------------------------------------
at('a rule 0.3.0 split over two spaces', 'shop: sutarta end <id> --why The new design is in', ask, [], [...END]);
at('a rule 0.3.0 split over two spaces', 'shop: sutarta end <id> --why The new design is in', token, [], [run('end \'<kept2>\' \'--why\' \'The new design is in\'')]);
at('a rule 0.3.0 split over two spaces', 'web: sutarta list --all', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);

// --- moving rules ------------------------------------------------------------------------------
at('moving rules', 'shop: sutarta move <id> --to shared (the postgres hold)', ask, [...ALLOW], [...MOVE]);
at('moving rules', 'shop: sutarta move <id> --to shared (the postgres hold)', refused, [
  'status: 0',
  'out: Moved <kept1> to the shared space (hold: "The postgres folder waits"). Sent to the shared space.',
  'deleted data/projects/<store>/memories/<kept1>.md',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: format: 1',
  'created data/shared/<store>/repo/memories/<kept1>.md: id: "<kept1>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: status: "active"',
  'created data/shared/<store>/repo/memories/<kept1>.md: audience: "team"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: "<time>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: kind: "hold"',
  'created data/shared/<store>/repo/memories/<kept1>.md: decided_by: ["Dev One"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: said_at: "<today>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: "Dev One"',
  'created data/shared/<store>/repo/memories/<kept1>.md: why: null',
  'created data/shared/<store>/repo/memories/<kept1>.md: personal: true',
  'created data/shared/<store>/repo/memories/<kept1>.md: paths: ["db/seed/**"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: until: "end of 2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: last_day: "2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: host: "claude-code"',
  'created data/shared/<store>/repo/memories/<kept1>.md: repo: "shop"',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: The [removed] folder waits',
], [
  'status: 3',
  'err: sutarta move: <kept1> holds the value of DB_PASSWORD from .env, now known to be a secret, so nothing was moved, and it stays as it is. Tell the person; if the rule still holds without that value, end it and record it again with the value left out.',
]);
at('moving rules', 'shop: sutarta move <id> --to shared (the postgres hold)', token, [], [run('move \'<kept1>\' \'--to\' \'shared\'')]);
at('moving rules', 'shop: sutarta move <id> --to shared (the docs hold)', ask, [...ALLOW], [...MOVE]);
at('moving rules', 'shop: sutarta move <id> --to shared (the docs hold)', token, [], [run('move \'<kept2>\' \'--to\' \'shared\'')]);
at('moving rules', 'shop: sutarta list', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('moving rules', 'shop: sutarta list', kept, [
  'out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)',
], [
  'out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)',
]);
at('moving rules', 'shop: sutarta move <id> --to me (the docs hold)', ask, [], [...MOVE]);
at('moving rules', 'shop: sutarta move <id> --to me (the docs hold)', token, [], [run('move \'<kept2>\' \'--to\' \'me\'')]);
at('moving rules', 'shop: sutarta move <id> --to me (the uuid rule)', ask, [], [...MOVE]);
at('moving rules', 'shop: sutarta move <id> --to me (the uuid rule)', token, [], [run('move \'<kept3>\' \'--to\' \'me\'')]);
at('moving rules', 'shop: sutarta list at the end', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('moving rules', 'shop: sutarta list at the end', kept, [
  'out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)',
], [
  'out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)',
]);
at('moving rules', 'shop: sutarta list --all', readOnly, ['permissionDecisionReason: sutarta: recording command'], ['permissionDecisionReason: sutarta: read-only command']);
at('moving rules', 'shop: sutarta list --all', kept, [
  'out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)',
], [
  'out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)',
]);

// --- one id in two places ----------------------------------------------------------------------
const which = 'two rules hold this id: 0.3.0 took one without saying, this asks which';
const enforced = 'enforcement uses the rule as written: 0.3.0 cut a word of the hold\'s path for another repo\'s .env and let the edit through';
at('spaces named me and team', 'shop: sutarta place --from cccccccc --decline Not that wording here', which, [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: recording command',
  'status: 0',
  'out: Declined here: "The me wording for errors" won\'t be asked about in this checkout again; shop is told at its next session.',
  'changed spaces/me/memories/20261201-cccccccc.md: +declined: {"shop":{"by":"Dev One","date":"<today>","words":"Not that wording here"}}',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Decline this rule in this checkout?',
  'command: SUTARTA_TOKEN=<token> sutarta place \'--from\' \'20261201-cccccccc\' \'--decline\' \'Not that wording here\'',
  'status: 2',
  'err: sutarta place: 20261201-cccccccc names 2 rules, so nothing was changed. Ask the person which one, then run it again with: --in <world>/spaces/me (convention "The me wording for errors"); --in team (convention "The team wording for errors").',
]);
at('spaces named me and team', 'shop: sutarta place --from cccccccc --where all', which, [
  'status: 0',
  'out: Target: CLAUDE.md (loaded in every session)',
  'out: Add this line at the end (after line 1):',
  'out: - The me wording for errors — Ana, 2026-12-01',
  'out: Don\'t write this rule anywhere else.',
], [
  'command: SUTARTA_TOKEN=<token> sutarta place \'--from\' \'20261201-cccccccc\' \'--where\' \'all\'',
  'status: 2',
  'err: sutarta place: 20261201-cccccccc names 2 rules, so nothing was changed. Ask the person which one, then run it again with: --in <world>/spaces/me (convention "The me wording for errors"); --in team (convention "The team wording for errors").',
]);
at('spaces named me and team', 'shop: sutarta end dddddddd --why the hold can go', which, [
  'status: 0',
  'out: Ended 20261201-dddddddd (hold): "The me hold". Reason: the hold can go.',
  'changed spaces/me/memories/20261201-dddddddd.md: -status: "active"',
  'changed spaces/me/memories/20261201-dddddddd.md: +status: "ended"',
  'changed spaces/me/memories/20261201-dddddddd.md: +ended_at: "<time>"',
  'changed spaces/me/memories/20261201-dddddddd.md: +ended_by: "Dev One"',
  'changed spaces/me/memories/20261201-dddddddd.md: +ended_why: "the hold can go"',
  'changed spaces/me/memories/20261201-dddddddd.md: +ended_host: "claude-code"',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.',
  'command: SUTARTA_TOKEN=<token> sutarta end \'20261201-dddddddd\' \'--why\' \'the hold can go\'',
  'status: 2',
  'err: sutarta end: 20261201-dddddddd names 2 rules, so nothing was changed. Ask the person which one, then run it again with: --in <world>/spaces/me (hold "The me hold"); --in team (hold "The team hold").',
]);
at('spaces named me and team', 'shop: sutarta move dddddddd --to me', which, [
  'err: sutarta move: no active memory 20261201-dddddddd (sutarta list shows the ids).',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.',
  'command: SUTARTA_TOKEN=<token> sutarta move \'20261201-dddddddd\' \'--to\' \'me\'',
  'err: sutarta move: 20261201-dddddddd names 2 rules, so nothing was changed. Ask the person which one, then run it again with: --in <world>/spaces/me (hold "The me hold"); --in team (hold "The team hold").',
]);
at('spaces named me and team', 'shop: sutarta list after those', which, [
  'permissionDecisionReason: sutarta: recording command',
  'out: 20261201-dddddddd  hold  [team]  (applies in shop)  Ana, 2026-12-01 covers src/team/**; until: end of 2027-06-01 (ends only with sutarta end)',
  'out:   The team hold',
], [
  'permissionDecisionReason: sutarta: read-only command',
  'out: 20261201-dddddddd  hold  [team]  (applies in shop)  Ana, 2026-12-01 covers src/me/**; until: end of 2027-06-01 (ends only with sutarta end)',
  'out:   The me hold',
]);
at('updating in the middle of a session', 'shop: write src/admin/panel.js again', enforced, [
  'changed repos/shop/src/admin/panel.js: -export default 1;',
  'changed repos/shop/src/admin/panel.js: +export default 2;',
], [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: src/admin/panel.js is on hold: shared rule "The [removed] folder waits" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept4> --why \'<what they said>\'.',
]);

// --- found in review at 25cca88 ----------------------------------------------------------------
at('one id for every repo, in a space that lists this repo and one that does not', 'shop: sutarta place --from eeeeeeee --decline Not wanted here --in b', ask, [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: recording command',
  'err: sutarta place: unknown option --in: nothing was done. Run: sutarta help',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Decline this rule in this checkout?',
  'command: SUTARTA_TOKEN=<token> sutarta place \'--from\' \'20261201-eeeeeeee\' \'--decline\' \'Not wanted here\' \'--in\' \'b\'',
  'err: sutarta place: no 20261201-eeeeeeee there, so nothing was changed. It is: --in a (convention "Say member, not user").',
]);
at('one id for every repo, in a space that lists this repo and one that does not', 'shop: sutarta place --from eeeeeeee --where all after it', token, [], [
  'command: SUTARTA_TOKEN=<token> sutarta place \'--from\' \'20261201-eeeeeeee\' \'--where\' \'all\'',
]);
at('sharing a personal hold of a second shared space', 'shop: sutarta move ffffffff --to shared', ask, [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.',
  'command: SUTARTA_TOKEN=<token> sutarta move \'20261201-ffffffff\' \'--to\' \'shared\'',
]);
at('sharing a personal hold of a second shared space', 'shop: sutarta list', readOnly, [
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecisionReason: sutarta: read-only command',
]);
at('a step another repo\'s .env names', 'shop: git commit -am work before the build', 'another repo\'s .env value is left out of what is shown; the step that ran still counts', [
  'permissionDecisionReason: sutarta: this project has a rule for this moment, before `git commit`: "Build before a commit" — you, today (<today>). Run `make billing` first and fix what it reports, then run this again (or chain them: `make billing && …`).',
], [
  'permissionDecisionReason: sutarta: this project has a rule for this moment, before `git commit`: "Build before a commit" — you, today (<today>). Run `make [removed]` first and fix what it reports, then run this again (or chain them: `make [removed] && …`).',
]);
at('a listing before the tag a task rule is about', 'shop: git tag', 'the trigger as written is never read-only: held back once, without using up the reminder', [], [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: this project has a rule for cut a release: "A release gets a changelog line" — you, today (<today>). If this command follows it, run it again; otherwise change it first.',
]);
at('a reason about a second time', 'shop: sutarta remember --kind hold --text Leave src/db alone --who me --why the lock fails when acquired for the second time --until end of 2027-06-01 --paths src/db/**', token, [], [
  'command: SUTARTA_TOKEN=<token> sutarta remember \'--kind\' \'hold\' \'--text\' \'Leave src/db alone\' \'--who\' \'me\' \'--why\' \'the lock fails when acquired for the second time\' \'--until\' \'end of 2027-06-01\' \'--paths\' \'src/db/**\'',
]);
at('a reason about a second time', 'shop: sutarta place --kind convention --text Take the lock once --who me --why the lock fails when acquired for the second time --where all', token, [], [
  'command: SUTARTA_TOKEN=<token> sutarta place \'--kind\' \'convention\' \'--text\' \'Take the lock once\' \'--who\' \'me\' \'--why\' \'the lock fails when acquired for the second time\' \'--where\' \'all\'',
]);
at('a reason about a second time', 'shop: sutarta list', readOnly, [
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecisionReason: sutarta: read-only command',
]);
at('rules changed after a value of theirs became secret', 'shop: write db/admin/seed.sql anyway', 'stored text is never rewritten: 0.3.0 wrote [removed] into the rule it was updating', [
  'changed data/projects/<store>/memories/<kept1>.md: -run: ["psql -U admin"]',
  'changed data/projects/<store>/memories/<kept1>.md: -paths: ["db/admin/**"]',
  'changed data/projects/<store>/memories/<kept1>.md: -Seed rows belong to admin',
  'changed data/projects/<store>/memories/<kept1>.md: +run: ["psql -U [removed]"]',
  'changed data/projects/<store>/memories/<kept1>.md: +paths: ["db/[removed]/**"]',
  'changed data/projects/<store>/memories/<kept1>.md: +Seed rows belong to [removed]',
], []);
at('rules changed after a value of theirs became secret', 'shop: sutarta list', 'listing and reports change nothing and are said to be read-only', [
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecisionReason: sutarta: read-only command',
]);
at('rules changed after a value of theirs became secret', 'shop: sutarta end <id> --why The audit is done', 'stored text is never rewritten: 0.3.0 wrote [removed] into the rule it was updating; ending, moving and declining a rule are approved by the person, call by call, with a one-use token', [
  'changed data/projects/<store>/memories/<kept2>.md: -paths: ["src/admin/**"]',
  'changed data/projects/<store>/memories/<kept2>.md: -The admin pages wait for the audit',
  'changed data/projects/<store>/memories/<kept2>.md: +paths: ["src/[removed]/**"]',
  'changed data/projects/<store>/memories/<kept2>.md: +The [removed] pages wait for the audit',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.',
  'command: SUTARTA_TOKEN=<token> sutarta end \'<kept2>\' \'--why\' \'The audit is done\'',
]);
at('rules changed after a value of theirs became secret', 'shop: sutarta list --all', 'listing and reports change nothing and are said to be read-only', [
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecisionReason: sutarta: read-only command',
]);
at('rules changed after a value of theirs became secret', 'shop: sutarta why db/admin/seed.sql', 'listing and reports change nothing and are said to be read-only; the rule keeps its paths, so why still finds it (0.3.0 rewrote them and lost it), printed cleaned', [
  'permissionDecisionReason: sutarta: recording command',
  'out: No rule sutarta knows is about db/admin/seed.sql, or about the whole project.',
], [
  'permissionDecisionReason: sutarta: read-only command',
  'out: Rules about db/admin/seed.sql:',
  'out: - Blocked: "Seed rows belong to [removed]"',
  'out:   you, today (<today>). Why: no reason was given.',
  'out:   It covers db/[removed]/**: every change to it is stopped. Only the person can lift it. Id: <kept1>.',
]);
at('redirects tell commands apart', 'shop: psql < drop.sql', 'a block is lifted by approving the command', [
  'permissionDecisionReason: sutarta: stopped before it ran: `psql < drop.sql` breaks a rule of this project: "Never drop the tables" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept2> --why \'<their words>\').',
], [
  'permissionDecisionReason: sutarta: stopped before it ran: `psql < drop.sql` breaks a rule of this project: "Never drop the tables" — you, today (<today>). Nothing ran. Don\'t try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept2> --why \'<their words>\').',
]);
at('a command named like a value of .env', 'shop: git commit -am work', 'the session keeps the step under a keyed hash, so a command that ran still counts (0.3.0 cleaned its record and lost it)', [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: this project has a rule for this moment, before `git commit`: "Billing builds before a commit" — you, today (<today>). Run `make billing` first and fix what it reports, then run this again (or chain them: `make billing && …`).',
], []);
at('a lesson whose step is a redirect', 'shop: turn ends (worked after the file was written)', 'a lesson is asked for in one short line, without repeating the answer', [
  'additionalContext: Save it with the sutarta:remember skill, or say in one line "Not saved: <why>".',
], [
  'additionalContext: Save it with the sutarta:remember skill, or add one short line: "Not saved: <why>". Don\'t repeat your answer.',
]);
at('moving a file whose metadata names another', 'shop: prompt "share the first hold with everyone"', 'a move acts only on the selected file, whatever id its metadata names (0.3.0 removed the other rule\'s file)', [
  'additionalContext: sutarta: first/** is on hold: "The first folder waits" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept2> --why \'<what they said>\'.',
], [
  'additionalContext: sutarta: first/** is on hold: "The first folder waits" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept1> --why \'<what they said>\'.',
]);
at('moving a file whose metadata names another', 'shop: sutarta move <id> --to shared', 'a move acts only on the selected file, whatever id its metadata names (0.3.0 removed the other rule\'s file); ending, moving and declining a rule are approved by the person, call by call, with a one-use token', [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: recording command',
  'deleted data/projects/<store>/memories/<kept2>.md',
  'created data/shared/<store>/repo/memories/<kept2>.md: ---',
  'created data/shared/<store>/repo/memories/<kept2>.md: format: 1',
  'created data/shared/<store>/repo/memories/<kept2>.md: id: "<kept2>"',
  'created data/shared/<store>/repo/memories/<kept2>.md: status: "active"',
  'created data/shared/<store>/repo/memories/<kept2>.md: audience: "team"',
  'created data/shared/<store>/repo/memories/<kept2>.md: recorded_at: "<time>"',
  'created data/shared/<store>/repo/memories/<kept2>.md: kind: "hold"',
  'created data/shared/<store>/repo/memories/<kept2>.md: decided_by: ["Dev One"]',
  'created data/shared/<store>/repo/memories/<kept2>.md: said_at: "<today>"',
  'created data/shared/<store>/repo/memories/<kept2>.md: recorded_by: "Dev One"',
  'created data/shared/<store>/repo/memories/<kept2>.md: why: null',
  'created data/shared/<store>/repo/memories/<kept2>.md: personal: true',
  'created data/shared/<store>/repo/memories/<kept2>.md: paths: ["first/**"]',
  'created data/shared/<store>/repo/memories/<kept2>.md: until: "end of 2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept2>.md: last_day: "2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept2>.md: host: "claude-code"',
  'created data/shared/<store>/repo/memories/<kept2>.md: repo: "shop"',
  'created data/shared/<store>/repo/memories/<kept2>.md: ---',
  'created data/shared/<store>/repo/memories/<kept2>.md: The first folder waits',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.',
  'command: SUTARTA_TOKEN=<token> sutarta move \'<kept1>\' \'--to\' \'shared\'',
  'deleted data/projects/<store>/memories/<kept1>.md',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: format: 1',
  'created data/shared/<store>/repo/memories/<kept1>.md: id: "<kept1>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: status: "active"',
  'created data/shared/<store>/repo/memories/<kept1>.md: audience: "team"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: "<time>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: kind: "hold"',
  'created data/shared/<store>/repo/memories/<kept1>.md: decided_by: ["Dev One"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: said_at: "<today>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: "Dev One"',
  'created data/shared/<store>/repo/memories/<kept1>.md: why: null',
  'created data/shared/<store>/repo/memories/<kept1>.md: personal: true',
  'created data/shared/<store>/repo/memories/<kept1>.md: paths: ["first/**"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: until: "end of 2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: last_day: "2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: host: "claude-code"',
  'created data/shared/<store>/repo/memories/<kept1>.md: repo: "shop"',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: The first folder waits',
]);
at('moving a file whose metadata names another', 'shop: what is left', 'a move acts only on the selected file, whatever id its metadata names (0.3.0 removed the other rule\'s file)', [
  'second is gone',
], [
  'second is there',
]);
at('an expired hold and a note with one id', 'shop: session startup', 'the hold itself is ended: 0.3.0 reached for the note that carries its id and ended nothing', [], [
  'changed spaces/omega/memories/20261201-cccccccc.md: -status: "active"',
  'changed spaces/omega/memories/20261201-cccccccc.md: +status: "ended"',
  'changed spaces/omega/memories/20261201-cccccccc.md: +ended_at: "<time>"',
  'changed spaces/omega/memories/20261201-cccccccc.md: +ended_by: "sutarta"',
  'changed spaces/omega/memories/20261201-cccccccc.md: +ended_why: "the day it was for (2026-12-01) is over"',
  'changed spaces/omega/memories/20261201-cccccccc.md: +ended_host: "claude-code"',
]);
at('an expired hold and a note with one id', 'shop: sutarta list --all', 'listing and reports change nothing and are said to be read-only', [
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecisionReason: sutarta: read-only command',
]);
at('rules from a repo named like a .env value', 'shop: sutarta list', 'listing and reports change nothing and are said to be read-only', [
  'permissionDecisionReason: sutarta: recording command',
], [
  'permissionDecisionReason: sutarta: read-only command',
]);
at('rules from a repo named like a .env value', 'shop: sutarta why src/billing/invoice.js', 'listing and reports change nothing and are said to be read-only; the path asked about is cleaned like any other output', [
  'permissionDecisionReason: sutarta: recording command',
  'out: No rule sutarta knows is about src/billing/invoice.js, or about the whole project.',
], [
  'permissionDecisionReason: sutarta: read-only command',
  'out: No rule sutarta knows is about src/[removed]/invoice.js, or about the whole project.',
]);
at('rules from a repo named like a .env value', 'shop: sutarta report', 'listing and reports change nothing and are said to be read-only', [], [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: read-only command',
]);
at('a write to another descriptor is another command', 'shop: git tag v1 after the output went to the file', 'errors sent to their own file leave the output where the step says, so it counts', [
  'permissionDecision: deny',
  'permissionDecisionReason: sutarta: this project has a rule for this moment, before `git tag`: "The schema is written before a tag" — you, today (<today>). Run `node gen.js > schema.json` first and fix what it reports, then run this again (or chain them: `node gen.js > schema.json && …`).',
], []);
at('a move refused, then the value leaves .env', 'shop: sutarta move <id> --to shared', 'a move that would have to rewrite stored text is refused; ending, moving and declining a rule are approved by the person, call by call, with a one-use token', [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: recording command',
  'status: 0',
  'out: Moved <kept1> to the shared space (hold: "The postgres folder waits"). Sent to the shared space.',
  'deleted data/projects/<store>/memories/<kept1>.md',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: format: 1',
  'created data/shared/<store>/repo/memories/<kept1>.md: id: "<kept1>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: status: "active"',
  'created data/shared/<store>/repo/memories/<kept1>.md: audience: "team"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: "<time>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: kind: "hold"',
  'created data/shared/<store>/repo/memories/<kept1>.md: decided_by: ["Dev One"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: said_at: "<today>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: "Dev One"',
  'created data/shared/<store>/repo/memories/<kept1>.md: why: null',
  'created data/shared/<store>/repo/memories/<kept1>.md: personal: true',
  'created data/shared/<store>/repo/memories/<kept1>.md: paths: ["db/seed/**"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: until: "end of 2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: last_day: "2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: host: "claude-code"',
  'created data/shared/<store>/repo/memories/<kept1>.md: repo: "shop"',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: The [removed] folder waits',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.',
  'command: SUTARTA_TOKEN=<token> sutarta move \'<kept1>\' \'--to\' \'shared\'',
  'status: 3',
  'err: sutarta move: <kept1> holds the value of DB_PASSWORD from .env, now known to be a secret, so nothing was moved, and it stays as it is. Tell the person; if the rule still holds without that value, end it and record it again with the value left out.',
]);
at('a move refused, then the value leaves .env', 'shop: sutarta move <id> --to shared again', 'a refused move is decided again, and goes through once the value has left .env; ending, moving and declining a rule are approved by the person, call by call, with a one-use token', [
  'permissionDecision: allow',
  'permissionDecisionReason: sutarta: recording command',
  'out: <kept1> is already in the shared space.',
], [
  'permissionDecision: ask',
  'permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.',
  'command: SUTARTA_TOKEN=<token> sutarta move \'<kept1>\' \'--to\' \'shared\'',
  'out: Moved <kept1> to the shared space (hold: "The postgres folder waits"). Sent to the shared space.',
  'deleted data/projects/<store>/memories/<kept1>.md',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: format: 1',
  'created data/shared/<store>/repo/memories/<kept1>.md: id: "<kept1>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: status: "active"',
  'created data/shared/<store>/repo/memories/<kept1>.md: audience: "team"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: "<time>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: kind: "hold"',
  'created data/shared/<store>/repo/memories/<kept1>.md: decided_by: ["Dev One"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: said_at: "<today>"',
  'created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: "Dev One"',
  'created data/shared/<store>/repo/memories/<kept1>.md: why: null',
  'created data/shared/<store>/repo/memories/<kept1>.md: personal: true',
  'created data/shared/<store>/repo/memories/<kept1>.md: paths: ["db/seed/**"]',
  'created data/shared/<store>/repo/memories/<kept1>.md: until: "end of 2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: last_day: "2027-06-01"',
  'created data/shared/<store>/repo/memories/<kept1>.md: host: "claude-code"',
  'created data/shared/<store>/repo/memories/<kept1>.md: repo: "shop"',
  'created data/shared/<store>/repo/memories/<kept1>.md: ---',
  'created data/shared/<store>/repo/memories/<kept1>.md: The postgres folder waits',
]);
at('a reason that only sounds like a complaint', 'shop: sutarta place --kind convention --text Never retry a charge blindly --who me --why Repeated request IDs cause duplicate payments --where all', 'ending, moving and declining a rule are approved by the person, call by call, with a one-use token', [], [
  'command: SUTARTA_TOKEN=<token> sutarta place \'--kind\' \'convention\' \'--text\' \'Never retry a charge blindly\' \'--who\' \'me\' \'--why\' \'Repeated request IDs cause duplicate payments\' \'--where\' \'all\'',
]);
