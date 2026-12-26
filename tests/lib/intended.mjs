// What this checkout does differently from v0.14.1 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [
  { reason: 'not everything that holds for a time is a hold',
    was: 'outlasts the task: it is a hold.',
    now: 'outlasts the task: record it with that end.' },
];
