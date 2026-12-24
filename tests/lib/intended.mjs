// What this checkout does differently from v0.8.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

/** @type {{ scenario: string, step: string, reason: string, gone?: string[], new?: string[] }[]} */
export const INTENDED = [];
