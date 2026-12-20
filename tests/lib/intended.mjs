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
const stored = "7: stored text is never rewritten (0.3.0 wrote [removed] into it)";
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
  ], []);
at("one repo, its kept rules", "shop: git push --force once more", [lift, stored].join('; '), [
    "permissionDecisionReason: sutarta: stopped before it ran: `git push --force` breaks a rule that was broken before in this project: \"Do not force push to main as root or [removed]\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <kept3> --why '<their words>').",
  ], [
    "permissionDecisionReason: sutarta: stopped before it ran: `git push --force` breaks a rule that was broken before in this project: \"Do not force push to main as root or admin\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can approve lifting it (sutarta end <kept3> --why '<their words>').",
  ]);
at("one repo, its kept rules", "shop: session compact", stored, [
    "additionalContext: - Do not force push to main as root or [removed]",
  ], [
    "additionalContext: - Do not force push to main as root or admin",
  ]);
at("one repo, its kept rules", "shop: sutarta list", [readOnly, stored].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out:   Do not force push to main as root or [removed]",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out:   Do not force push to main as root or admin",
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
at("one repo, its kept rules", "shop: sutarta list --all", [readOnly, stored].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out:   Do not force push to main as root or [removed]",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out:   Do not force push to main as root or admin",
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
at("moving rules", "shop: sutarta move <id> --to shared (the postgres hold)", [token, approval, refused].join('; '), [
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
    "out:   The [removed] folder waits",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
    "out:   The postgres folder waits",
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
at("moving rules", "shop: session compact", refused, [
    "additionalContext: - db/seed/**: The [removed] folder waits (until end of 2027-06-01)",
  ], [
    "additionalContext: - db/seed/**: The postgres folder waits (until end of 2027-06-01)",
  ]);
at("moving rules", "shop: sutarta list at the end", [readOnly, refused].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
    "out:   The [removed] folder waits",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
    "out:   The postgres folder waits",
  ]);
at("moving rules", "shop: sutarta list --all", [readOnly, refused].join('; '), [
    "permissionDecisionReason: sutarta: recording command",
    "out: <kept1>  hold  [team]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
    "out:   The [removed] folder waits",
  ], [
    "permissionDecisionReason: sutarta: read-only command",
    "out: <kept1>  hold  [just you]  you, today (<today>) covers db/seed/**; until: end of 2027-06-01 (ends by itself after 2027-06-01)",
    "out:   The postgres folder waits",
  ]);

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
