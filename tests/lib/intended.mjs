// The differences from 0.3.0 that are meant. Anything else the differential test finds is a
// regression.
//
// same: a rewording. A line of 0.3.0 and one of this code that are equal once both are rewritten are
// the same line. lines: whole lines that only 0.3.0 ('-') or only this code ('+') says or writes.
// scenario and step narrow where an entry counts; an entry that stops matching fails the test.
/** @type {{ id: string, reason: string, scenario?: string|RegExp, step?: string|RegExp, same?: { base?: [RegExp, string], branch?: [RegExp, string] }, lines?: ['-'|'+', RegExp][] }[]} */
export const INTENDED = [];
const add = (...e) => INTENDED.push(...e);

const ONE = 'one repo, its kept rules';
const NAMED = 'spaces named me and team';
const PENDING = 'conventions 0.3.0 left pending';
const NEW = 'rules recorded after the update';
const MID = 'updating in the middle of a session';
const SPLIT = 'a rule 0.3.0 split over two spaces';
const MOVE = 'moving rules';

// --- approval of changes ------------------------------------------------------------------------------
add(
  {
    id: 'approve', reason: 'ending, moving and declining a rule are approved by the person, call by call',
    step: /sutarta (end|move|place [^:]*--decline)/,
    lines: [
      ['-', /^permissionDecision: allow$/],
      ['-', /^permissionDecisionReason: sutarta: recording command$/],
      ['+', /^permissionDecision: ask$/],
      ['+', /^permissionDecisionReason: sutarta: (End this rule, including any linked parts\? This can lift a block for everyone who shares it\.|Move this rule\? This changes who shares it and can lift a shared block\.|Decline this rule in this checkout\?)$/],
    ],
  },
  { id: 'token', reason: "each change carries a one-use token for that call", step: /sutarta (end|move|place|remember)/, lines: [['+', /^command: SUTARTA_TOKEN=<token> sutarta (end|move|place|remember) '.*'$/]] },
  { id: 'read-only', reason: 'listing changes nothing and is said to be read-only', step: /sutarta list/, same: { branch: [/^permissionDecisionReason: sutarta: read-only command$/, 'permissionDecisionReason: sutarta: recording command'] } },
  { id: 'report-read-only', reason: 'a report is allowed as read-only', step: /sutarta report/, lines: [['+', /^permissionDecision: allow$/], ['+', /^permissionDecisionReason: sutarta: read-only command$/]] },
  { id: 'lift-wording', reason: 'a block is lifted by approving the command', same: { base: [/Only they can lift it, by saying so in their own message \(then: (sutarta end \S+ --why '<their words>')\)/, 'Only they can approve lifting it ($1)'] } },
);

// --- what counts as a secret -------------------------------------------------------------------------
add(
  {
    id: 'ordinary-words', reason: 'a .env value of under 8 characters or a common word (postgres, admin, root) is no secret: 0.3.0 took it out of what it said',
    same: { base: [/\[removed\]|\b(?:admin|postgres|root)\b/g, '§'], branch: [/\b(?:admin|postgres|root)\b/g, '§'] },
  },
  { id: 'stored-text', reason: 'stored text is never rewritten: 0.3.0 wrote [removed] into the rule it was updating', scenario: ONE, step: /push --force anyway/, lines: [['-', /^changed data\/projects\/\w+\/memories\/<new\d>\.md: -Do not force push to main as root or admin$/], ['-', /^changed data\/projects\/\w+\/memories\/<new\d>\.md: \+Do not force push to main as root or \[removed\]$/]] },
  { id: 'no-warning', reason: 'an ordinary word in a message is no password', step: /prompt /, lines: [['-', /^additionalContext: sutarta: this message holds what looks like a password, key or token\. .*$/]] },
  { id: 'paths-match', reason: 'a rule on postgres/ applies: 0.3.0 read its path as [removed]/ and matched nothing', scenario: MOVE, step: /prompt /, lines: [['+', /^additionalContext: sutarta: postgres\/\*\* is on hold: "The postgres folder waits" .*$/]] },
  {
    id: 'hold-holds', reason: 'a hold on src/admin/ holds: 0.3.0 read its path as src/[removed]/ and let the write through', scenario: MID, step: /write src\/admin\/panel\.js again/,
    lines: [
      ['-', /^changed repos\/shop\/src\/admin\/panel\.js: [-+]export default [12];$/],
      ['+', /^permissionDecision: deny$/],
      ['+', /^permissionDecisionReason: sutarta: src\/admin\/panel\.js is on hold: shared rule "The admin folder waits" .*$/],
    ],
  },
  {
    id: 'decline-works', reason: 'a rule saying "admin" can be declined: 0.3.0 refused to write its own words back', scenario: PENDING, step: /--decline/,
    lines: [
      ['-', /^status: 3$/],
      ['-', /^err: sutarta place: the text holds what looks like a secret .*$/],
      ['+', /^status: 0$/],
      ['+', /^out: Declined here: "The admin role is called owner" .*$/],
      ['+', /^changed spaces\/team\/memories\/<new\d>\.md: \+declined: \{"web":.*\}$/],
    ],
  },
  { id: 'decline-told', reason: 'and the repo it was said in hears of the decline', scenario: PENDING, step: /^api: session startup$/, lines: [['+', /^additionalContext: sutarta: web declined the decision said here, "The admin role is called owner": .*$/]] },
);

// --- where a rule was said, and one id in two places -------------------------------------------------
add(
  { id: 'where-said', reason: 'a shared rule shows where it applies and where it was said', step: /sutarta list/, same: { base: [/^(out: .*?) {2}\(applies in [^;)]*\)/, '$1'], branch: [/^(out: .*?) {2}\(applies in [^;)]*; said in [^)]*\)/, '$1'] } },
  {
    id: 'both-listed', reason: 'two rules with one id are two rules, and both are listed', scenario: NAMED, step: /sutarta list/,
    lines: [
      ['+', /^out: 20261201-(cccccccc {2}convention|dddddddd {2}hold) {2}\[team\] {2}\(applies in shop; said in shop\) {2}Ana, 2026-12-01( covers src\/(me|team)\/\*\*; until: end of 2027-06-01 \(ends only with sutarta end\))?$/],
      ['+', /^out: {3}The (me|team) (wording for errors|hold)$/],
    ],
  },
  {
    id: 'which-one', reason: 'with more than one rule under an id, decline, place, end and move change neither and ask (0.3.0 picked one)', scenario: NAMED,
    step: /sutarta (place|end|move)/,
    lines: [
      ['-', /^status: 0$/],
      ['-', /^out: (Declined here|Ended 20261201-dddddddd \(hold\): )"?.*$/],
      ['-', /^out: (Target: CLAUDE\.md \(loaded in every session\)|Add this line at the end \(after line 1\):|- The me wording for errors — Ana, 2026-12-01|Don't write this rule anywhere else\.)$/],
      ['-', /^changed spaces\/me\/memories\/20261201-(cccccccc|dddddddd)\.md: [-+](declined|status|ended_at|ended_by|ended_why|ended_host): .*$/],
      ['-', /^err: sutarta move: no active memory 20261201-dddddddd \(sutarta list shows the ids\)\.$/],
      ['+', /^status: 2$/],
      ['+', /^err: sutarta (place|end|move): 20261201-(cccccccc|dddddddd) names 2 rules, so nothing was changed\. Ask the person which one, then run it again with: --in <world>\/spaces\/me \(.*\); --in team \(.*\)\.$/],
    ],
  },
);

// --- one shared rule instead of a copy to place --------------------------------------------------------
add(
  {
    id: 'shared-rule', reason: 'a convention for several repos is one shared rule, given where it applies, not a line each repo places', scenario: NEW,
    lines: [
      ['-', /^out: Kept convention <new\d> for (web|api, web): each places it .*$/],
      ['-', /^created spaces\/team\/memories\/<new\d>\.md: pending: \[.*\]$/],
      ['+', /^out: Kept convention <new\d> \(you, today \(<today>\)\) as one shared rule\. .*$/],
      ['+', /^created spaces\/team\/memories\/<new\d>\.md: (repos: \[.*\]|rule_version: "0\.3\.1"|paths: \["api:src\/\*\*"\])$/],
      ['-', /^additionalContext: (sutarta: not yet in this repo's instruction files \(kept in a shared space\); follow in this work:|- convention <new\d> from shop \(Dev One, <today>\): "Handlers stay small"|Already decided: don't ask\. .*)$/],
      ['+', /^additionalContext: sutarta: rules from a shared space, in force in this repo .*$/],
      ['+', /^additionalContext: - src\/\*\*: Handlers stay small — Dev One, <today> \[<new\d>\]$/],
      ['+', /^out: <new\d> {2}convention {2}\[team\] {2}\(applies in web; said in shop\) {2}you, today \(<today>\)$/],
      ['+', /^out: {3}Pass -P to scp$/],
    ],
  },
  { id: 'exact-flag', reason: '"Pass -P to scp" is not the "Pass -p to scp" the file already has', scenario: NEW, step: /^web: session startup$/, lines: [['+', /^additionalContext: - Pass -P to scp — Dev One, <today> \[<new\d>\]$/]] },
  {
    id: 'files-moment', reason: 'a moment rule can be limited to files (--files); 0.3.0 refused it. Its end is not promised on a branch of a repo it skips', scenario: NEW,
    step: /remember --kind moment|^api: (session startup|git commit)/,
    lines: [
      ['-', /^status: 2$/],
      ['-', /^err: sutarta remember: --files is for a note .*$/],
      ['+', /^status: 0$/],
      ['+', /^out: Recorded moment <new\d> .*feature is a branch of web, which is not one of the repos it applies in, so they can't see when it is merged: it stays until: sutarta end <new\d> --why '…'\..*$/],
      ['+', /^created spaces\/team\/memories\/<new\d>\.md: (---|Run the tests first|(format|id|status|audience|recorded_at|kind|decided_by|said_at|recorded_by|why|files|until|before|run|repo|repos|rule_version|host): .*)$/],
      ['+', /^additionalContext: - before `git commit` when it touches db\/\*\*: Run the tests first \[<new\d>\]$/],
      ['+', /^permissionDecision: deny$/],
      ['+', /^permissionDecisionReason: sutarta: this project has a rule for this moment, before `git commit`: shared rule "Run the tests first" .*$/],
    ],
  },
  { id: 'all-repos', reason: '--repos all is offered', scenario: NEW, same: { branch: [/, or all for every repo of the shared space,/, ''] } },
);

// --- the rest of the changelog -------------------------------------------------------------------------
add(
  {
    id: 'task-once', reason: "a task rule's command is held back once also when a prompt had mentioned the rule", step: /git tag v1\.0\.0$/,
    lines: [['+', /^permissionDecision: deny$/], ['+', /^permissionDecisionReason: sutarta: this project has a rule for cut a release: .*$/]],
  },
  {
    id: 'restart', reason: 'an update during a session asks for a restart', scenario: MID, step: /logout page/,
    lines: [['+', /^systemMessage: sutarta: loaded or updated during this session\. Restart Claude Code before recording a rule\.$/], ['+', /^additionalContext: sutarta was loaded or updated after this session started, .*$/]],
  },
  { id: 'split-end', reason: 'the parts of a rule 0.3.0 split over two spaces are no longer tied: each is ended on its own', scenario: SPLIT, step: /sutarta end/, same: { base: [/ Also ended its other part: <new\d> in team\.$/, ''] }, lines: [['-', /^changed spaces\/team\/memories\/<new\d>\.md: [-+](status|ended_at|ended_by|ended_why|ended_host): .*$/]] },
  {
    id: 'split-holds', reason: "so this repo's part stays in force", scenario: SPLIT, step: /^shop: write src\/header\.js$/,
    lines: [
      ['-', /^additionalContext: sutarta: src\/header\.js was on hold: shared rule "The header waits for the new design" .*$/],
      ['-', /^created repos\/shop\/src\/header\.js: export default 1;$/],
      ['+', /^permissionDecision: deny$/],
      ['+', /^permissionDecisionReason: sutarta: src\/header\.js is on hold: shared rule "The header waits for the new design" .*$/],
    ],
  },
);
