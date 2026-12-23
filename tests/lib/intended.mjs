// What this checkout does differently from v0.3.8 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
export const INTENDED = [
  {
    scenario: "a rule corrected in place, and a near-copy of one", step: "shop: write CLAUDE.md, the scope line replaced",
    reason: "The line that is replaced is no second version of the rule: the correction goes through at the first try.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: nothing was written to CLAUDE.md yet. It would leave two versions of one rule: CLAUDE.md, line 5, and the new line. Replace that line instead (one Edit whose old_string is the old line), or delete it in the same turn.",
      "permissionDecisionReason: If it is right as it is, make the same edit again and it will go through.",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: -- Commit messages are Conventional Commits without a scope — Ana, 2026-12-05",
      "changed repos/shop/CLAUDE.md: +- Commit messages are Conventional Commits with a scope — Ana, 2026-12-05",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: the block ended in another form, message 1",
    reason: "A message that seems to ask for a block to be lifted only opens the way to the approval prompt.",
    new: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Run the sutarta command as a call of its own, on one line, with the id and each text written out in single quotes: the person then gets a prompt to approve lifting it.",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: the block ended in another form, message 2",
    reason: "A message that seems to ask for a block to be lifted only opens the way to the approval prompt.",
    new: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Run the sutarta command as a call of its own, on one line, with the id and each text written out in single quotes: the person then gets a prompt to approve lifting it.",
    ],
  },
];
