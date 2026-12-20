// The differences from 0.3.0 that are meant. Anything else the differential test finds is a regression.
//
// Each entry is one step of one case (tests/lib/corpus.mjs) and the exact lines that only 0.3.0
// (`gone`) or only this code (`new`) says or writes there, one for one. Ids, dates and store folders
// are written as the test normalizes them. The number before a reason is the change in 0.3.1 it
// belongs to: 1 approvals, 2 fewer questions, 3 lessons, 4 reasons, 5 saved count, 6 restart, 7 secrets.
/** @typedef {{ scenario: string, step: string, reason: string, gone?: string[], new?: string[] }} Entry */
/** @type {Entry[]} */
export const INTENDED = [];
/** @param {string} scenario @param {string} step @param {string} reason @param {string[]} gone @param {string[]} [fresh] */
const at = (scenario, step, reason, gone, fresh = []) => INTENDED.push({ scenario, step, reason, gone, new: fresh });

const approval = "1: ending, moving and declining a rule are approved by the person, call by call";
const token = "1: each change carries a one-use token for that call";
const readOnly = "1: listing and reports change nothing and are said to be read-only";
const lift = "1: a block is lifted by approving the command";
const stop = "2: the question is one short line and never asks for the answer again";
const once = "2: one message is asked about once, not again as \"an earlier message\"";
const muted = "2: a remark skipped twice is left alone";
const brief = "2: a turn that changed nothing and held only terms for the task is not asked about";
const counts = "2: asks are counted per trigger, and there are fewer of them";
const lesson = "3: a different command is a lesson only when it was for the same thing";
const why = "4: a complaint about repeating a rule is not its reason";
const saved = "5: only a rule counted as saved counts as saved after the question";
const restart = "6: an update during a session asks for a restart";
const superset = "7: values from linked .env files and other worktrees are secret too";
const stored = "7: stored text is never rewritten; what is shown is kept cleaned beside it (0.3.0 wrote [removed] into it)";
const refused = "7: a move that would have to rewrite stored text is refused; the rule stays as it was";

// --- one repo, its kept rules ---
at("one repo, its kept rules", "shop: npm run reset", lift, [
    "permissionDecisionReason: sutarta: stopped before it ran: `npm run reset` breaks a rule of this project: \"Never reset the local postgres data\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept2> --why '<their words>').",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: `npm run reset` breaks a rule of this project: \"Never reset the local postgres data\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept2> --why '<their words>').",
  ]);
at("one repo, its kept rules", "shop: echo 1 > postgres/data.sql", lift, [
    "permissionDecisionReason: sutarta: stopped before it ran: postgres/data.sql breaks a rule of this project: \"Never reset the local postgres data\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept2> --why '<their words>').",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: postgres/data.sql breaks a rule of this project: \"Never reset the local postgres data\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept2> --why '<their words>').",
  ]);
at("one repo, its kept rules", "shop: git push --force anyway", stored, [
    "changed data/projects/<store>/memories/<kept3>.md: -Do not force push to main as root or admin",
    "changed data/projects/<store>/memories/<kept3>.md: +Do not force push to main as root or [removed]",
  ], [
    "changed data/projects/<store>/memories/<kept3>.md: +masked: {\"body\":\"Do not force push to main as root or [removed]\"}",
  ]);
at("one repo, its kept rules", "shop: git push --force once more", lift, [
    "permissionDecisionReason: sutarta: stopped before it ran: `git push --force` breaks a rule that was broken before in this project: \"Do not force push to main as root or [removed]\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept3> --why '<their words>').",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: `git push --force` breaks a rule that was broken before in this project: \"Do not force push to main as root or [removed]\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept3> --why '<their words>').",
  ]);
at("one repo, its kept rules", "shop: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("one repo, its kept rules", "shop: sutarta report", readOnly, [], [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("one repo, its kept rules", "shop: sutarta end <id> --why The redesign shipped", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'The redesign shipped'",
  ]);
at("one repo, its kept rules", "shop: sutarta place --kind convention --text The admin screens open with pin 4821 --who me --why none --where all", token, [], [
    "command: SUTARTA_TOKEN=<token> sutarta place '--kind' 'convention' '--text' 'The admin screens open with pin 4821' '--who' 'me' '--why' 'none' '--where' 'all'",
  ]);
at("one repo, its kept rules", "shop: sutarta list --all", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);

// --- common .env values in another repo ---
at("common .env values in another repo", "shop: echo 2 > postgres/seed.sql once more", lift, [
    "permissionDecisionReason: sutarta: stopped before it ran: postgres/seed.sql breaks a rule that was broken before in this project: shared rule \"Leave postgres/ to the admin, never psql as root\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept1> --why '<their words>'); that lifts it for everyone who shares it.",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: postgres/seed.sql breaks a rule that was broken before in this project: shared rule \"Leave postgres/ to the admin, never psql as root\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept1> --why '<their words>'); that lifts it for everyone who shares it.",
  ]);
at("common .env values in another repo", "shop: psql -U root", lift, [
    "permissionDecisionReason: sutarta: stopped before it ran: `psql -U root` breaks a rule that was broken before in this project: shared rule \"Leave postgres/ to the admin, never psql as root\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept1> --why '<their words>'); that lifts it for everyone who shares it.",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: `psql -U root` breaks a rule that was broken before in this project: shared rule \"Leave postgres/ to the admin, never psql as root\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept1> --why '<their words>'); that lifts it for everyone who shares it.",
  ]);
at("common .env values in another repo", "shop: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("common .env values in another repo", "shop: sutarta end <id> --why the review is done", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '<kept3>' '--why' 'the review is done'",
  ]);

// --- one id in two spaces ---
at("one id in two spaces", "shop: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("one id in two spaces", "shop: sutarta list --all", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("one id in two spaces", "web: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);

// --- spaces named me and team ---
at("spaces named me and team", "shop: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("spaces named me and team", "shop: sutarta place --from cccccccc --decline Not that wording here", [token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Decline this rule in this checkout?",
    "command: SUTARTA_TOKEN=<token> sutarta place '--from' '20261201-cccccccc' '--decline' 'Not that wording here'",
  ]);
at("spaces named me and team", "shop: sutarta place --from cccccccc --where all", token, [], [
    "command: SUTARTA_TOKEN=<token> sutarta place '--from' '20261201-cccccccc' '--where' 'all'",
  ]);
at("spaces named me and team", "shop: sutarta end dddddddd --why the hold can go", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '20261201-dddddddd' '--why' 'the hold can go'",
  ]);
at("spaces named me and team", "shop: sutarta move dddddddd --to me", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '20261201-dddddddd' '--to' 'me'",
  ]);
at("spaces named me and team", "shop: sutarta list after those", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);

// --- conventions 0.3.0 left pending ---
at("conventions 0.3.0 left pending", "shop: sutarta place --from <id> --where all", [token, why].join('; '), [
    "out: - Amounts are integers in cents — Dev One, <today>: floats drift, as I already said",
  ], [
    "command: SUTARTA_TOKEN=<token> sutarta place '--from' '<kept1>' '--where' 'all'",
    "out: The reason was left out: having said it before isn't why the rule holds.",
    "out: - Amounts are integers in cents — Dev One, <today>: floats drift",
  ]);
at("conventions 0.3.0 left pending", "web: sutarta place --from <id> --decline this repo keeps admin", [token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Decline this rule in this checkout?",
    "command: SUTARTA_TOKEN=<token> sutarta place '--from' '<kept2>' '--decline' 'this repo keeps admin'",
  ]);
at("conventions 0.3.0 left pending", "api: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);

// --- updating in the middle of a session ---
at("updating in the middle of a session", "shop: prompt \"and the logout page\"", restart, [], [
    "systemMessage: sutarta: loaded or updated during this session. Restart Claude Code before recording a rule.",
    "additionalContext: sutarta was loaded or updated after this session started, so the sutarta command may be missing or out of date here. If something is to be recorded and the command is not found, ask the person to restart Claude Code and say that nothing was saved: do not write it elsewhere instead, or hand it to another agent.",
  ]);

// --- a rule 0.3.0 split over two spaces ---
at("a rule 0.3.0 split over two spaces", "shop: sutarta end <id> --why The new design is in", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '<kept2>' '--why' 'The new design is in'",
  ]);
at("a rule 0.3.0 split over two spaces", "web: sutarta list --all", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);

// --- moving rules ---

// --- the end of a turn ---
at("the end of a turn", "shop: turn ends (a rule said in passing)", [stop, once].join('; '), [
    "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded. An earlier message was neither saved nor skipped (<today>: \"The export has to stay under two seconds, finance runs it live.\").",
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], [
    "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
  ]);
at("the end of a turn", "shop: turn ends (said again)", stop, [
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], [
    "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
  ]);
at("the end of a turn", "shop: turn ends (the same words a third time)", muted, [
    "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], []);
at("the end of a turn", "shop: sutarta report", [counts, muted].join('; '), [
    "out: | asked to save or skip | 3 (saved 0, skipped 2) |",
    "out: | remarks said again (returning) | 2 |",
    "out: | asked to save or skip | 3 (saved 0, skipped 2) |",
    "out: | remarks said again (returning) | 2 |",
  ], [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: read-only command",
    "out: | asked to save or skip | 2 (saved 0, skipped 2) |",
    "out: | asks by what raised them | background check 1 (skipped 1), repeat 1 (skipped 1) |",
    "out: | remarks said again (returning) | 1 |",
    "out: | asked to save or skip | 2 (saved 0, skipped 2) |",
    "out: | asks by what raised them | background check 1 (skipped 1), repeat 1 (skipped 1) |",
    "out: | remarks said again (returning) | 1 |",
  ]);

// --- turns that changed nothing, and failed commands ---
at("turns that changed nothing, and failed commands", "shop: turn ends (a task brief)", brief, [
    "additionalContext: sutarta: before you finish, decide: save or skip. The last message reads like a rule meant to outlast this task, and nothing was recorded.",
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], []);
at("turns that changed nothing, and failed commands", "shop: turn ends (a lookup failed, then something else worked)", lesson, [
    "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], []);
at("turns that changed nothing, and failed commands", "shop: turn ends (the same intent worked)", stop, [
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], [
    "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
  ]);

// --- a reason that is a complaint ---
at("a reason that is a complaint", "shop: sutarta place --kind convention --text Use squash merges --who me --why I've asked for this already --where all", [token, why].join('; '), [
    "out: - Use squash merges — Dev One, <today>: I've asked for this already",
  ], [
    "command: SUTARTA_TOKEN=<token> sutarta place '--kind' 'convention' '--text' 'Use squash merges' '--who' 'me' '--why' 'I'\\''ve asked for this already' '--where' 'all'",
    "out: The reason was left out: having said it before isn't why the rule holds.",
    "out: - Use squash merges — Dev One, <today>",
  ]);

// --- what counts as saved after the question ---
at("what counts as saved after the question", "shop: turn ends (asked)", [stop, once].join('; '), [
    "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded. An earlier message was neither saved nor skipped (<today>: \"The export has to stay under two seconds, finance runs it live.\").",
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], [
    "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
  ]);
at("what counts as saved after the question", "shop: sutarta stats", [readOnly, saved, counts].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out:   asked to save or skip                     1 (saved 1, skipped 0)",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out:   asked to save or skip                     1 (saved 0, handled without a new rule 1, skipped 0)",
    "out:   asks by what raised them                  background check 1",
  ]);

// --- a .env in another worktree, and one that is a link ---
at("a .env in another worktree, and one that is a link", "shop: write CLAUDE.md with a worktree's value", superset, [
    "changed repos/shop/CLAUDE.md: +- Ask Marlowe first",
    "changed repos/shop/CLAUDE.md: +",
  ], [
    "permissionDecision: deny",
    "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
  ]);
at("a .env in another worktree, and one that is a link", "shop: write CLAUDE.md with a linked value", superset, [
    "changed repos/shop/CLAUDE.md: -- Ask Marlowe first",
    "changed repos/shop/CLAUDE.md: +- Deploys sign in with hunter2",
  ], [
    "permissionDecision: deny",
    "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
  ]);
at("a .env in another worktree, and one that is a link", "shop: sutarta end <id> --why the screens are free", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'the screens are free'",
  ]);
at("a .env in another worktree, and one that is a link", "shop: sutarta list --all", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);

// --- updating in the middle of a session ---
at("updating in the middle of a session", "shop: write src/admin/panel.js again", "7: a value in .env never changes what a rule does (0.3.0 stopped enforcing a shared hold whose folder matched one)", [
    "changed repos/shop/src/admin/panel.js: -export default 1;",
    "changed repos/shop/src/admin/panel.js: +export default 2;",
  ], [
    "permissionDecision: deny",
    "permissionDecisionReason: sutarta: src/[removed]/** is on hold: shared rule \"The [removed] folder waits\" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept4> --why '<what they said>'.",
  ]);

// --- a reason that is a complaint ---
at("a reason that is a complaint", "shop: sutarta place --kind convention --text Never retry a charge blindly --who me --why Repeated request IDs cause duplicate payments --where all", token, [], [
    "command: SUTARTA_TOKEN=<token> sutarta place '--kind' 'convention' '--text' 'Never retry a charge blindly' '--who' 'me' '--why' 'Repeated request IDs cause duplicate payments' '--where' 'all'",
  ]);

// --- a .env in another worktree, and one that is a link ---
at("a .env in another worktree, and one that is a link", "shop: sutarta end <id> --why the screens are free", stored, [], [
    "changed data/projects/<store>/memories/<kept1>.md: +masked: {\"body\":\"Leave the ledger screens to [removed]\"}",
  ]);
at("a .env in another worktree, and one that is a link", "shop: sutarta list --all", superset, [
    "out:   Leave the ledger screens to Marlowe",
  ], [
    "out:   Leave the ledger screens to [removed]",
  ]);

// --- rules changed after a value of theirs became secret ---
at("rules changed after a value of theirs became secret", "shop: write db/admin/seed.sql anyway", stored, [
    "changed data/projects/<store>/memories/<kept1>.md: -run: [\"psql -U admin\"]",
    "changed data/projects/<store>/memories/<kept1>.md: -paths: [\"db/admin/**\"]",
    "changed data/projects/<store>/memories/<kept1>.md: -Seed rows belong to admin",
    "changed data/projects/<store>/memories/<kept1>.md: +run: [\"psql -U [removed]\"]",
    "changed data/projects/<store>/memories/<kept1>.md: +paths: [\"db/[removed]/**\"]",
    "changed data/projects/<store>/memories/<kept1>.md: +Seed rows belong to [removed]",
  ], [
    "changed data/projects/<store>/memories/<kept1>.md: +masked: {\"run\":[\"psql -U [removed]\"],\"paths\":[\"db/[removed]/**\"],\"body\":\"Seed rows belong to [removed]\"}",
  ]);
at("rules changed after a value of theirs became secret", "shop: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("rules changed after a value of theirs became secret", "shop: sutarta end <id> --why The audit is done", [stored, token, approval].join('; '), [
    "changed data/projects/<store>/memories/<kept2>.md: -paths: [\"src/admin/**\"]",
    "changed data/projects/<store>/memories/<kept2>.md: -The admin pages wait for the audit",
    "changed data/projects/<store>/memories/<kept2>.md: +paths: [\"src/[removed]/**\"]",
    "changed data/projects/<store>/memories/<kept2>.md: +The [removed] pages wait for the audit",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '<kept2>' '--why' 'The audit is done'",
    "changed data/projects/<store>/memories/<kept2>.md: +masked: {\"paths\":[\"src/[removed]/**\"],\"body\":\"The [removed] pages wait for the audit\"}",
  ]);
at("rules changed after a value of theirs became secret", "shop: sutarta list --all", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("rules changed after a value of theirs became secret", "shop: sutarta why db/admin/seed.sql", [readOnly, "7: stored text is never rewritten, so the rule still covers what it did; what is shown is cleaned"].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: No rule sutarta knows is about db/admin/seed.sql, or about the whole project.",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: Rules about db/admin/seed.sql:",
    "out: - Blocked: \"Seed rows belong to [removed]\"",
    "out:   you, today (<today>). Why: no reason was given.",
    "out:   It covers db/[removed]/**: every change to it is stopped. Only the person can lift it. Id: <kept1>.",
  ]);

// --- redirects tell commands apart ---
at("redirects tell commands apart", "shop: psql < drop.sql", lift, [
    "permissionDecisionReason: sutarta: stopped before it ran: `psql < drop.sql` breaks a rule of this project: \"Never drop the tables\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept2> --why '<their words>').",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: `psql < drop.sql` breaks a rule of this project: \"Never drop the tables\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept2> --why '<their words>').",
  ]);

// --- a lesson whose step is a redirect ---
at("a lesson whose step is a redirect", "shop: turn ends (worked after the file was written)", stop, [
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], [
    "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
  ]);

// --- moving a file whose metadata names another ---
at("moving a file whose metadata names another", "shop: sutarta move <id> --to shared", ["pre-existing: a move acts only on the selected file, whatever id its metadata names", token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
    "deleted data/projects/<store>/memories/<kept2>.md",
    "created data/shared/<store>/repo/memories/<kept2>.md: ---",
    "created data/shared/<store>/repo/memories/<kept2>.md: format: 1",
    "created data/shared/<store>/repo/memories/<kept2>.md: id: \"<kept2>\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: status: \"active\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: audience: \"team\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: recorded_at: \"<time>\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: kind: \"hold\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: decided_by: [\"Dev One\"]",
    "created data/shared/<store>/repo/memories/<kept2>.md: said_at: \"<today>\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: recorded_by: \"Dev One\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: why: null",
    "created data/shared/<store>/repo/memories/<kept2>.md: personal: true",
    "created data/shared/<store>/repo/memories/<kept2>.md: paths: [\"first/**\"]",
    "created data/shared/<store>/repo/memories/<kept2>.md: until: \"end of 2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: last_day: \"2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: host: \"claude-code\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: repo: \"shop\"",
    "created data/shared/<store>/repo/memories/<kept2>.md: ---",
    "created data/shared/<store>/repo/memories/<kept2>.md: The first folder waits",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept1>' '--to' 'shared'",
    "deleted data/projects/<store>/memories/<kept1>.md",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: format: 1",
    "created data/shared/<store>/repo/memories/<kept1>.md: id: \"<kept1>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: status: \"active\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: audience: \"team\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: \"<time>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: kind: \"hold\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: decided_by: [\"Dev One\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: said_at: \"<today>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: \"Dev One\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: why: null",
    "created data/shared/<store>/repo/memories/<kept1>.md: personal: true",
    "created data/shared/<store>/repo/memories/<kept1>.md: paths: [\"first/**\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: until: \"end of 2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: last_day: \"2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: host: \"claude-code\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: repo: \"shop\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: The first folder waits",
  ]);
at("moving a file whose metadata names another", "shop: what is left", "pre-existing: a move acts only on the selected file, whatever id its metadata names", [
    "second is gone",
  ], [
    "second is there",
  ]);

// --- counts kept while usage stats are off ---
at("counts kept while usage stats are off", "shop: turn ends (asked)", stop, [
    "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded. An earlier message was neither saved nor skipped (<today>: \"The export has to stay under two seconds, finance runs it live.\").",
    "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
  ], [
    "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
  ]);
at("counts kept while usage stats are off", "shop: sutarta report while off", readOnly, [], [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("counts kept while usage stats are off", "shop: sutarta stats after", ["PR #2: counts are deleted only by `sutarta stats off`, not by a session start or a report while stats are off", readOnly, counts].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out:   sessions                                  0",
    "out:   asked to save or skip                     0 (saved 0, skipped 0)",
    "out:   background check                          none",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out:   sessions                                  1",
    "out:   asked to save or skip                     1 (saved 0, skipped 1)",
    "out:   asks by what raised them                  background check 1 (skipped 1)",
    "out:   background check                          lesson 1",
  ]);

// --- usage stats asked for by the environment alone ---
at("usage stats asked for by the environment alone", "shop: sutarta stats", ["PR #2: only the person's saved setting turns usage stats on; the environment alone does not", readOnly].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: This project (since counting began, counted on this machine, never sent):",
    "out:   repeats (you said you had said it before) 0",
    "out:   sessions                                  1",
    "out:   rules saved                               0",
    "out:   asked to save or skip                     0 (saved 0, skipped 0)",
    "out:   background check                          none",
    "out:   remarks said again (returning)            0",
    "out:   drafts left undecided                     0",
    "out:   blocks hit                                0",
    "out:   blocks lifted by you                      0",
    "out:   holds started                             0",
    "out:   holds ended                               0",
    "out:   asks you waved off                        0",
    "out:   rules retired                             0",
    "out:   rules that never came up                  0",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: Usage stats are off, so nothing is counted. To keep them (numbers only, on this machine): tell Claude \"turn on sutarta usage stats\", or /config → sutarta → Keep usage stats.",
  ]);

// --- rules kept for another agent ---
at("rules kept for another agent", "shop: sutarta report", [readOnly, counts].join('; '), [], [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: read-only command",
    "out: | asks by what raised them | none |",
    "out: | asks by what raised them | none |",
  ]);
at("rules kept for another agent", "shop: sutarta stats --all", [readOnly, counts].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out:   asks by what raised them                  none",
  ]);
at("rules kept for another agent", "shop: sutarta end ffffffff --why end the other hold", ["PR #2: a rule kept for another agent can't be ended from here", token, approval].join('; '), [
    "status: 0",
    "out: Ended 20261201-ffffffff (hold): \"Only for the other agent\". Reason: end the other hold.",
    "changed spaces/team/memories/20261201-ffffffff.md: -status: \"active\"",
    "changed spaces/team/memories/20261201-ffffffff.md: +status: \"ended\"",
    "changed spaces/team/memories/20261201-ffffffff.md: +ended_at: \"<time>\"",
    "changed spaces/team/memories/20261201-ffffffff.md: +ended_by: \"Dev One\"",
    "changed spaces/team/memories/20261201-ffffffff.md: +ended_why: \"end the other hold\"",
    "changed spaces/team/memories/20261201-ffffffff.md: +ended_host: \"claude-code\"",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: End this rule, including any linked parts? This can lift a block for everyone who shares it.",
    "command: SUTARTA_TOKEN=<token> sutarta end '20261201-ffffffff' '--why' 'end the other hold'",
    "status: 2",
    "err: sutarta end: no memory 20261201-ffffffff. Active: <kept1> hold \"The ledger folder waits\"",
  ]);
at("rules kept for another agent", "shop: sutarta shared remove team", ["PR #2: a shared space holding another agent's rules isn't removed from here", token, approval].join('; '), [
    "err: sutarta shared remove: only the person can remove a shared space, in their own message (for example \"remove the team shared space\"). Show them what it holds (sutarta shared show team); don't remove it for them.",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Remove the specified shared space and its local memories?",
    "command: SUTARTA_TOKEN=<token> sutarta shared 'remove' 'team'",
    "err: sutarta shared remove: team contains rules for another agent or rules whose scope cannot be verified. The space was left in place.",
  ]);

// --- moving rules ---
at("moving rules", "shop: sutarta move <id> --to shared (the postgres hold)", [refused, token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
    "status: 0",
    "out: Moved <kept1> to the shared space (hold: \"The postgres folder waits\"). Sent to the shared space.",
    "deleted data/projects/<store>/memories/<kept1>.md",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: format: 1",
    "created data/shared/<store>/repo/memories/<kept1>.md: id: \"<kept1>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: status: \"active\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: audience: \"team\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: \"<time>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: kind: \"hold\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: decided_by: [\"Dev One\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: said_at: \"<today>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: \"Dev One\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: why: null",
    "created data/shared/<store>/repo/memories/<kept1>.md: personal: true",
    "created data/shared/<store>/repo/memories/<kept1>.md: paths: [\"db/seed/**\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: until: \"end of 2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: last_day: \"2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: host: \"claude-code\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: repo: \"shop\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: The [removed] folder waits",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept1>' '--to' 'shared'",
    "status: 3",
    "err: sutarta move: <kept1> holds what is now known to be secret, so nothing was moved, and it stays as it is. Tell the person; if the rule still holds without that value, end it and record it again with the value left out.",
  ]);
at("moving rules", "shop: sutarta move <id> --to shared (the docs hold)", [token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept2>' '--to' 'shared'",
  ]);
at("moving rules", "shop: sutarta list", [readOnly, refused].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
  ]);
at("moving rules", "shop: sutarta move <id> --to me (the docs hold)", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept2>' '--to' 'me'",
  ]);
at("moving rules", "shop: sutarta move <id> --to me (the uuid rule)", [token, approval].join('; '), [], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept3>' '--to' 'me'",
  ]);
at("moving rules", "shop: sutarta list at the end", [readOnly, refused].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
  ]);
at("moving rules", "shop: sutarta list --all", [readOnly, refused].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
  ]);

// --- session records, the same id in two spaces, descriptors, refused moves ---
at("a command named like a value of .env", "shop: git commit -am work", '7: the session record is sealed, so a command that ran still counts (0.3.0 cleaned it and lost it)', [
    "permissionDecision: deny",
    "permissionDecisionReason: sutarta: this project has a rule for this moment, before `git commit`: \"Billing builds before a commit\" — you, today (<today>). Run `make billing` first and fix what it reports, then run this again (or chain them: `make billing && …`).",
  ], []);
at("an expired hold and a note with one id", "shop: session startup", 'pre-existing: ending acts on the hold itself (0.3.0 reached for the note that carries its id, was refused and left the hold)', [], [
    "changed spaces/omega/memories/20261201-cccccccc.md: -status: \"active\"",
    "changed spaces/omega/memories/20261201-cccccccc.md: +status: \"ended\"",
    "changed spaces/omega/memories/20261201-cccccccc.md: +ended_at: \"<time>\"",
    "changed spaces/omega/memories/20261201-cccccccc.md: +ended_by: \"sutarta\"",
    "changed spaces/omega/memories/20261201-cccccccc.md: +ended_why: \"the day it was for (2026-12-01) is over\"",
    "changed spaces/omega/memories/20261201-cccccccc.md: +ended_host: \"claude-code\"",
  ]);
at("an expired hold and a note with one id", "shop: sutarta list --all", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("rules from a repo named like a .env value", "shop: sutarta list", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("rules from a repo named like a .env value", "shop: sutarta why src/billing/invoice.js", readOnly, [
    "permissionDecisionReason: sutarta: recording command",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("rules from a repo named like a .env value", "shop: sutarta report", readOnly, [], [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: read-only command",
  ]);
at("a write to another descriptor is another command", "shop: git tag v1 after the output went to the file", 'a write of the errors to their own file does not stop the output counting', [
    "permissionDecision: deny",
    "permissionDecisionReason: sutarta: this project has a rule for this moment, before `git tag`: \"The schema is written before a tag\" — you, today (<today>). Run `node gen.js > schema.json` first and fix what it reports, then run this again (or chain them: `node gen.js > schema.json && …`).",
  ], []);
at("a move refused, then the value leaves .env", "shop: sutarta move <id> --to shared", [refused, token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
    "status: 0",
    "out: Moved <kept1> to the shared space (hold: \"The postgres folder waits\"). Sent to the shared space.",
    "deleted data/projects/<store>/memories/<kept1>.md",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: format: 1",
    "created data/shared/<store>/repo/memories/<kept1>.md: id: \"<kept1>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: status: \"active\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: audience: \"team\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: \"<time>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: kind: \"hold\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: decided_by: [\"Dev One\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: said_at: \"<today>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: \"Dev One\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: why: null",
    "created data/shared/<store>/repo/memories/<kept1>.md: personal: true",
    "created data/shared/<store>/repo/memories/<kept1>.md: paths: [\"db/seed/**\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: until: \"end of 2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: last_day: \"2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: host: \"claude-code\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: repo: \"shop\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: The [removed] folder waits",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept1>' '--to' 'shared'",
    "status: 3",
    "err: sutarta move: <kept1> holds what is now known to be secret, so nothing was moved, and it stays as it is. Tell the person; if the rule still holds without that value, end it and record it again with the value left out.",
  ]);
at("a move refused, then the value leaves .env", "shop: sutarta move <id> --to shared again", ['7: a refused move is decided again, and goes through once the value has left .env', token, approval].join('; '), [
    "permissionDecision: allow",
    "permissionDecisionReason: sutarta: recording command",
    "out: <kept1> is already in the shared space.",
  ], [
    "permissionDecision: ask",
    "permissionDecisionReason: sutarta: Move this rule? This changes who shares it and can lift a shared block.",
    "command: SUTARTA_TOKEN=<token> sutarta move '<kept1>' '--to' 'shared'",
    "out: Moved <kept1> to the shared space (hold: \"The postgres folder waits\"). Sent to the shared space.",
    "deleted data/projects/<store>/memories/<kept1>.md",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: format: 1",
    "created data/shared/<store>/repo/memories/<kept1>.md: id: \"<kept1>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: status: \"active\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: audience: \"team\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_at: \"<time>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: kind: \"hold\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: decided_by: [\"Dev One\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: said_at: \"<today>\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: recorded_by: \"Dev One\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: why: null",
    "created data/shared/<store>/repo/memories/<kept1>.md: personal: true",
    "created data/shared/<store>/repo/memories/<kept1>.md: paths: [\"db/seed/**\"]",
    "created data/shared/<store>/repo/memories/<kept1>.md: until: \"end of 2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: last_day: \"2027-06-01\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: host: \"claude-code\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: repo: \"shop\"",
    "created data/shared/<store>/repo/memories/<kept1>.md: ---",
    "created data/shared/<store>/repo/memories/<kept1>.md: The postgres folder waits",
  ]);
