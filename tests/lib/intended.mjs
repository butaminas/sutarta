// What this checkout does differently from v0.8.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.

export const INTENDED = [
  ...['a read, then a change', 'a read, then its folder', 'a read, then code'].map((step) => ({
    scenario: 'reading the settings file in a longer command', step: `shop: ${step}`,
    reason: 'Still refused; the refusal now says that a copy somewhere else is fine too.',
    gone: ["permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>."],
    new: ["permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, or copy it somewhere else, and plainly so. In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>."],
  })),
];
