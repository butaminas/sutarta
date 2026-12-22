// What this checkout does differently from v0.3.3 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
export const INTENDED = [
  {
    scenario: "the end of a turn", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one.",
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (the same words a third time)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one.",
  },
  {
    scenario: "the end of a turn", step: "shop: sutarta report",
    gone: [
      "out: | background check | returning 2, lesson 1 |",
      "out: | remarks said again (returning) | 2 |",
      "out: | drafts left undecided | 0 |",
      "out: | background check | returning 2, lesson 1 |",
      "out: | remarks said again (returning) | 2 |",
      "out: | drafts left undecided | 0 |",
    ],
    new: [
      "out: | background check | lesson 3 |",
      "out: | remarks said again (returning) | 0 |",
      "out: | drafts left undecided | 1 |",
      "out: | background check | lesson 3 |",
      "out: | remarks said again (returning) | 0 |",
      "out: | drafts left undecided | 1 |",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one. So it is counted as a new one, not as said again, and stays a draft until it is skipped or saved.",
  },
  {
    scenario: "a message a tool typed", step: "shop: prompt \"[Solo timer #12] [wait for any: max wait expired] builder idle: relay the numbers; never call anything fixed before reading the screenshots.\"",
    gone: [
      "additionalContext: sutarta: part of this message may be meant to outlast the current task (a decision, convention, hold, deadline or correction). If so, record it once with the sutarta:remember skill, with who said it, the date and the reason. A remark that holds for a time (\"just for today\", \"until Friday\") outlasts the task: it is a hold. If it only concerns this task, record nothing.",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about.",
  },
  {
    scenario: "a message a tool typed", step: "shop: turn ends (a timer note)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The last message reads like a rule meant to outlast this task, and nothing was recorded.",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about.",
  },
  {
    scenario: "a message a tool typed", step: "shop: prompt \"[Solo timer #13] [wait for any: max wait expired] builder idle: relay the numbers; never call anything fixed before reading the screenshots.\"",
    gone: [
      "additionalContext: sutarta: part of this message may be meant to outlast the current task (a decision, convention, hold, deadline or correction). If so, record it once with the sutarta:remember skill, with who said it, the date and the reason. A remark that holds for a time (\"just for today\", \"until Friday\") outlasts the task: it is a hold. If it only concerns this task, record nothing.",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about.",
  },
  {
    scenario: "a message a tool typed", step: "shop: turn ends (the next timer note)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"[Solo timer #12] [wait for any: max wait expired] builder idle: relay the numbers; never call anything fixed before reading the screenshots.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about.",
  },
  {
    scenario: "a message a tool typed", step: "shop: sutarta list",
    gone: [
      "out: Drafts: said, maybe a rule, not saved (sutarta:remember skill saves one; they go after 90 days):",
      "out:   3447424b  <today>: \"[Solo timer #12] [wait for any: max wait expired] builder idle: relay the numbers; never call anything fixed before reading the screenshots.\"",
    ],
    new: [
      "out: No memories recorded for this project.",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about.",
  },
  {
    scenario: "a message a tool typed", step: "shop: sutarta report",
    gone: [
      "out: | asked to save or skip | 2 (saved 0, skipped 0) |",
      "out: | background check | lesson 1, returning 1 |",
      "out: | remarks said again (returning) | 1 |",
      "out: | drafts left undecided | 1 |",
      "out: | asked to save or skip | 2 (saved 0, skipped 0) |",
      "out: | background check | lesson 1, returning 1 |",
      "out: | remarks said again (returning) | 1 |",
      "out: | drafts left undecided | 1 |",
    ],
    new: [
      "out: | asked to save or skip | 0 (saved 0, skipped 0) |",
      "out: | background check | none |",
      "out: | remarks said again (returning) | 0 |",
      "out: | drafts left undecided | 0 |",
      "out: | asked to save or skip | 0 (saved 0, skipped 0) |",
      "out: | background check | none |",
      "out: | remarks said again (returning) | 0 |",
      "out: | drafts left undecided | 0 |",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about.",
  },
  {
    scenario: "a remark 0.3.3 saw skipped, said again after the update", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one.",
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a variable for something else",
    reason: "What the shell works out here is not part of an end or a move.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: its exit code",
    reason: "What the shell works out here is not part of an end or a move.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a search in a sutarta folder",
    reason: "What the shell works out here is not part of an end or a move.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then the tests",
    reason: "A plain read of the settings file next to a command that has nothing to do with it.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then a change",
    reason: "Wording: the refusal says to run the reading part on its own.",
    gone: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
    new: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then its folder",
    reason: "Wording: the refusal says to run the reading part on its own.",
    gone: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
    new: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then code",
    reason: "Wording: the refusal says to run the reading part on its own.",
    gone: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
    new: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
];
