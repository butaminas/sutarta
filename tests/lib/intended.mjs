// What this checkout does differently from v0.14.1 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [
  { scenario: 'conventions 0.3.0 left pending', step: 'api: sutarta list', reason: 'the list gives the reason too, for a question why a rule holds',
    gone: [], new: ['out:   Why: floats drift, as I already said'] },
  { scenario: 'updating in the middle of a session', step: 'shop: session startup', reason: 'both start on the release here, before the update: REWORDED does not apply',
    gone: ['additionalContext: sutarta: rules in force now. Check each request, however worded, for these tasks and holds; if a hold stops part of it, ask if the hold is over:'],
    new: ['additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:'] },
];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [
  { reason: 'when a hold stops what is asked, the agent asks whether it is over instead of leaving the work out',
    was: "tell the person why. If they lift the hold, run: ",
    now: "tell the person why. If their message asks for this very change, don't just leave it out: ask whether the hold is over. Once they say so, run: " },
  { reason: 'the same at a session start, for an agent that never tries the edit',
    was: 'rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:',
    now: 'rules in force now. Check each request, however worded, for these tasks and holds; if a hold stops part of it, ask if the hold is over:' },
  { reason: 'judged before the skill is loaded, which costs; and not everything that holds for a time is a hold',
    was: 'If so, record it once with the sutarta:remember skill, with who said it and the reason. A remark that holds for a time ("just for today", "until Friday") outlasts the task: it is a hold. If it only concerns this task, record nothing and say nothing about it.',
    now: 'Judge that first. If it only concerns this task or this moment ("I\'m in that file right now", "just this once"), or is recorded already, record nothing, don\'t open the skill, and say nothing about it. Otherwise record it once with the sutarta:remember skill, with who said it and the reason. A remark that holds for a time ("just for today", "until Friday") outlasts the task: record it with that end.' },
];
