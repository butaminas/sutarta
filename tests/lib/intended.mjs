// What this checkout does differently from v0.14.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = ['shop: session startup', 'shop (teammate): session startup'].map((step) => ({
  scenario: 'common .env values in another repo', step, reason: 'a block on files is listed at a session start, as a hold is',
  new: ['additionalContext: - blocked, fixtures/postgres/**: My own rule: the postgres/ fixtures are the root of the tests (set by the person)'],
}));

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [];
