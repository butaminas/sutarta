// What this checkout does differently from v0.11.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [];

// Words of a line that comes up in many steps, changed everywhere: { reason, was, now }.
export const REWORDED = [
  {
    reason: 'A small model looked for the command with `which`, found none and told the person it could not record.',
    was: 'keeps nothing, and the next session won\'t know it. Record it', now: 'keeps nothing. Record it',
  },
  {
    reason: 'The same.',
    was: 'sutarta is a command for your shell.', now: 'sutarta is a command for your shell, even if `which` finds none.',
  },
  {
    reason: 'A lesson was saved in the name of the person, who had not said it, or not at all: the command to run is there now.',
    was: ", with the sutarta:remember skill and the cause you saw as its reason; the fix sitting", now: ": sutarta place --kind lesson --failed '<that command>' --text '<the rule>' --why '<the cause you saw>'. The fix sitting",
  },
];
