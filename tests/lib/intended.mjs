// What this checkout does differently from v0.15.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [
  { scenario: 'conventions 0.3.0 left pending', step: 'api: sutarta list', reason: 'the list gives the reason too, for a question why a rule holds',
    gone: [], new: ['out:   Why: floats drift, as I already said'] },
];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [
  { reason: 'judged before the skill is loaded, which costs',
    was: 'If so, record it once with the sutarta:remember skill, with who said it and the reason. A remark that holds for a time ("just for today", "until Friday") outlasts the task: record it with that end. If it only concerns this task, record nothing and say nothing about it.',
    now: 'Judge that first. If it only concerns this task or this moment ("I\'m in that file right now", "just this once"), or repeats a recorded rule you didn\'t break, record nothing, don\'t open the skill, and say nothing about it. Otherwise record it once with the sutarta:remember skill, with who said it and the reason. A remark that holds for a time ("just for today", "until Friday") outlasts the task: record it with that end.' },
];
