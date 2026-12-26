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
];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [];
