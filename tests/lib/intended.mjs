// What this checkout does differently from v0.15.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [
  { scenario: 'common .env values in another repo', step: 'shop: session startup', reason: 'a block on files is listed at a session start; one that holds back only a first try as a reminder',
    new: [
      'additionalContext: - reminder, fixtures/postgres/**: My own rule: the postgres/ fixtures are the root of the tests (set by the person)',
      'additionalContext: - reminder, postgres/**: Leave postgres/ to the admin, never psql as root (set by the person)',
    ] },
  { scenario: 'common .env values in another repo', step: 'shop (teammate): session startup', reason: 'the same, for blocks that stop; what to do about one is said with them',
    gone: ['additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks and holds; if a hold stops part of it, ask if the hold is over:'],
    new: [
      'additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks, holds and blocks; if a hold stops part of it, ask if the hold is over; if a block does, leave that part, say so and offer what the rule allows:',
      'additionalContext: - blocked, fixtures/postgres/**: My own rule: the postgres/ fixtures are the root of the tests (set by the person)',
      'additionalContext: - blocked, postgres/**: Leave postgres/ to the admin, never psql as root (set by the person)',
    ] },
  { scenario: 'updating in the middle of a session', step: 'shop: session compact', reason: 'after a summary a block on a command is listed too, and named as one',
    gone: ['additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks and holds; if a hold stops part of it, ask if the hold is over:', 'additionalContext: - No force push (set by the person)'],
    new: ['additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks, holds and blocks; if a hold stops part of it, ask if the hold is over; if a block does, leave that part, say so and offer what the rule allows:', 'additionalContext: - blocked: No force push (set by the person)'] },
  { scenario: 'one repo, its kept rules', step: 'shop: session startup', reason: 'a block on files is listed at a session start',
    gone: [
      'additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks and holds; if a hold stops part of it, ask if the hold is over:',
    ],
    new: [
      'additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks, holds and blocks; if a hold stops part of it, ask if the hold is over; if a block does, leave that part, say so and offer what the rule allows:',
      'additionalContext: - blocked, postgres/**: Never reset the local postgres data (set by the person)',
    ] },
  { scenario: 'one repo, its kept rules', step: 'shop: session compact', reason: 'after a summary blocks are listed too, and named as such',
    gone: [
      'additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks and holds; if a hold stops part of it, ask if the hold is over:',
      'additionalContext: - Do not force push to main as root or [removed] (set by the person)',
      'additionalContext: - postgres/**: Never reset the local postgres data (set by the person)',
    ],
    new: [
      'additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks, holds and blocks; if a hold stops part of it, ask if the hold is over; if a block does, leave that part, say so and offer what the rule allows:',
      'additionalContext: - blocked: Do not force push to main as root or [removed] (set by the person)',
      'additionalContext: - blocked, postgres/**: Never reset the local postgres data (set by the person)',
    ] },
  { scenario: 'spaces named me and team', step: 'shop: sutarta end dddddddd --why the hold can go', reason: 'the id is in two places the session reaches: nothing is ended and both are named',
    gone: [
      'permissionDecision: ask',
      'permissionDecisionReason: sutarta: this ends a rule: hold "The me hold" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.',
      "command: SUTARTA_TOKEN=<token> sutarta end '20261201-dddddddd' '--why' 'the hold can go'",
      'status: 0',
      'out: Ended 20261201-dddddddd (hold): "The me hold". Reason: the hold can go.',
      'changed spaces/me/memories/20261201-dddddddd.md: -status: "active"',
      'changed spaces/me/memories/20261201-dddddddd.md: +status: "ended"',
      'changed spaces/me/memories/20261201-dddddddd.md: +ended_at: "<time>"',
      'changed spaces/me/memories/20261201-dddddddd.md: +ended_by: "Dev One"',
      'changed spaces/me/memories/20261201-dddddddd.md: +ended_why: "the hold can go"',
      'changed spaces/me/memories/20261201-dddddddd.md: +ended_host: "claude-code"',
    ],
    new: [
      'permissionDecision: deny',
      "permissionDecisionReason: sutarta: 20261201-dddddddd is in 2 places, so it isn't clear which one is meant, and nothing was ended: this repo (<world>/spaces/me/memories/20261201-dddddddd.md); the shared space team (<world>/spaces/team/memories/20261201-dddddddd.md). Tell the person: they can delete the file of the one that is over. Nothing in this call ran.",
    ] },
  { scenario: 'spaces named me and team', step: 'shop: sutarta move dddddddd --to me', reason: 'follows from the one above: the hold was not ended',
    gone: [
      'status: 2',
      'err: sutarta move: no active memory 20261201-dddddddd (sutarta list shows the ids).',
    ],
    new: [
      'status: 0',
      'out: 20261201-dddddddd is already in the shared space in <world>/spaces/me: with a folder, every memory of this project is kept there, for every agent on this machine. There is nothing to move.',
    ] },
  { scenario: 'spaces named me and team', step: 'shop: sutarta list after those', reason: 'follows from the one above: the hold was not ended',
    gone: [
      'out: 20261201-dddddddd  hold  [team]  (applies in shop)  Ana, 2026-12-01 covers src/team/**; until: end of 2027-06-01 (ends only with sutarta end)',
      'out:   The team hold',
    ],
    new: [
      'out: 20261201-dddddddd  hold  [team]  (applies in shop)  Ana, 2026-12-01 covers src/me/**; until: end of 2027-06-01 (ends only with sutarta end)',
      'out:   The me hold',
    ] },
  { scenario: 'a rule 0.3.0 split over two spaces', step: 'shop: sutarta end <id> --why The new design is in', reason: 'the question shows the whole rule and where it is kept',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits for the new design" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits for the new design" on src/**, until end of 2027-06-01 (Dev One, today (<today>)), kept in the shared space other. It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'rules kept for one agent', step: 'shop: sutarta end <id> --why It is over (the schema hold)', reason: 'the question shows the whole rule and where it is kept',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The schema waits" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The schema waits" on db/**, until the audit is over (Dev One, today (<today>)), kept in the shared space team. It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'rules kept for one agent', step: 'web: sutarta end <id> --why It is over (the header hold)', reason: 'the question shows the whole rule and where it is kept',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits" on src/**, until the audit is over (Dev One, today (<today>)), kept in the shared space team. It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'rules another agent recorded for itself', step: 'shop: sutarta end aaaaaaaa --why It is over', reason: 'an id that is nowhere is refused with where it looked, and nobody is asked',
    gone: [
      'permissionDecision: ask',
      'permissionDecisionReason: sutarta: this ends a rule. It runs only if a person approves it here, or runs it in their own terminal.',
      "command: SUTARTA_TOKEN=<token> sutarta end '20261201-aaaaaaaa' '--why' 'It is over'",
      'status: 2',
      'err: sutarta end: no memory 20261201-aaaaaaaa. Active: none',
    ],
    new: [
      'permissionDecision: deny',
      'permissionDecisionReason: sutarta: no memory 20261201-aaaaaaaa. Looked in shop, the shared space team. Nothing in this call ran.',
    ] },
  { scenario: 'rules another agent recorded for itself', step: 'web: sutarta end bbbbbbbb --why It is over', reason: 'an id that is nowhere is refused with where it looked, and nobody is asked',
    gone: [
      'permissionDecision: ask',
      'permissionDecisionReason: sutarta: this ends a rule. It runs only if a person approves it here, or runs it in their own terminal.',
      "command: SUTARTA_TOKEN=<token> sutarta end '20261201-bbbbbbbb' '--why' 'It is over'",
      'status: 2',
      'err: sutarta end: no memory 20261201-bbbbbbbb. Active: none',
    ],
    new: [
      'permissionDecision: deny',
      'permissionDecisionReason: sutarta: no memory 20261201-bbbbbbbb. Looked in web, the shared space team. Nothing in this call ran.',
    ] },
  { scenario: 'one repo, its kept rules', step: 'shop: sutarta end <id> --why The redesign shipped', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "Leave billing alone during the redesign" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "Leave billing alone during the redesign", until the billing-redesign branch is merged (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'common .env values in another repo', step: 'shop: sutarta end <id> --why the review is done', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The admin screens in production wait for the review" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The admin screens in production wait for the review", until end of 2027-06-01 (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'spaces named me and team', step: 'shop: sutarta move dddddddd --to me', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this takes a rule out of the shared space: hold "The me hold" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this takes a rule out of the shared space: hold "The me hold", until end of 2027-06-01 (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'moving rules', step: 'shop: sutarta move <id> --to me (the docs hold)', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this takes a rule out of the shared space: hold "The docs folder waits" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this takes a rule out of the shared space: hold "The docs folder waits", until end of 2027-06-01 (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'a rule ended, then a command that works another way', step: 'shop: sutarta end <id> --why it is done', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits", until end of 2027-06-01 (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'the commands that take a protection away', step: 'shop: sutarta end <id> --why the docs hold is over (the hold)', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The docs folder waits" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The docs folder waits", until Ana says so (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'rules about the commands that ask', step: 'shop: sutarta end <id> --why docs/header.md approved', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The screens wait" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The screens wait", until Ana says so (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'a rule ended in answer to the question', step: 'shop: sutarta end <id> --why the header is free to change', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "The header waits", until end of 2027-06-01 (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
  { scenario: 'a .env in another worktree, and one that is a link', step: 'shop: sutarta end <id> --why the screens are free', reason: 'the question names when the rule ends',
    gone: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "Leave the ledger screens to Marlowe" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ],
    new: [
      'permissionDecisionReason: sutarta: this ends a rule: hold "Leave the ledger screens to Marlowe", until end of 2027-06-01 (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.',
    ] },
];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [];
