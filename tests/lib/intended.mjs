// What this checkout does differently from v0.3.6 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
export const INTENDED = [
  {
    scenario: "an end or a move in a longer command", step: "shop: a file whose text names it",
    reason: "Text that is only written to a file is not a command: it is no longer refused.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: two files whose text names it",
    reason: "Text that is only written to a file is not a command: it is no longer refused.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a file written, then run by Python",
    reason: "Refused as before; Claude is told how to write a file whose text names such a command.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly. If this is only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a file written, then run by a shell",
    reason: "Refused as before; Claude is told how to write a file whose text names such a command.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly. If this is only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own.",
    ],
  },
];
