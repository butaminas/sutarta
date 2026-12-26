// What this checkout does differently from v0.16.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [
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
