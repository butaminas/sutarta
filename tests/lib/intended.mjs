// What this checkout does differently from v0.10.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [
  {
    reason: 'Asked for the date, a model that is not told today made one up. Left out, sutarta dates the rule today.',
    was: 'with who said it, the date and the reason', now: 'with who said it and the reason',
  },
];
