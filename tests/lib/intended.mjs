// What this checkout does differently from v0.3.2 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
export const INTENDED = [
  {
    scenario: "the end of a turn", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A skipped remark is decided: not asked about again, also when the judge says the new message repeats it.",
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (the same words a third time)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A skipped remark is decided: not asked about again, also when the judge says the new message repeats it.",
  },
  {
    scenario: "the end of a turn", step: "shop: sutarta report",
    gone: [
      "out: | asked to save or skip | 3 (saved 0, skipped 2) |",
      "out: | remarks said again (returning) | 2 |",
      "out: | asked to save or skip | 3 (saved 0, skipped 2) |",
      "out: | remarks said again (returning) | 2 |",
    ],
    new: [
      "out: | asked to save or skip | 1 (saved 0, skipped 1) |",
      "out: | remarks said again (returning) | 0 |",
      "out: | asked to save or skip | 1 (saved 0, skipped 1) |",
      "out: | remarks said again (returning) | 0 |",
    ],
    reason: "A skipped remark is decided: not asked about again, also when the judge says the new message repeats it.",
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (two spaces again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The last message reads like a rule meant to outlast this task, and nothing was recorded.",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A skipped remark is decided: not asked about again, also when the judge says the new message repeats it. (The same words again, with no background check.)",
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
    scenario: "a remark 0.3.2 saw skipped, said again after the update", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A skipped remark is decided: not asked about again, also when the judge says the new message repeats it. Also one 0.3.2 stored.",
  },
  {
    scenario: "a remark 0.3.2 saw skipped, said again after the update", step: "shop: turn ends (the first words)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A skipped remark is decided: not asked about again, also when the judge says the new message repeats it. Also one 0.3.2 stored.",
  },
  {
    scenario: "a timer note 0.3.2 kept as a draft", step: "shop: turn ends (the next turn)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. An earlier message was neither saved nor skipped (<today>: \"[Solo timer #12] [wait for any: max wait expired] builder idle: relay the numbers; never call anything fixed before reading the screenshots.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A message a tool typed is no remark by the person: no reminder, nothing sent to the judge or kept, never asked about. Also one 0.3.2 noted.",
  },
  {
    scenario: "a saved rule said again", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The last message reads like a rule meant to outlast this task, and nothing was recorded.",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "A recorded remark is decided: not asked about again, and no longer a draft.",
  },
  {
    scenario: "a saved rule said again", step: "shop: sutarta list --all",
    gone: [
      "out: Drafts: said, maybe a rule, not saved (sutarta:remember skill saves one; they go after 90 days):",
      "out:   8a06e5a9  <today>: \"From now on we squash merges.\"",
    ],
    new: [
      "out: No memories recorded for this project.",
    ],
    reason: "A recorded remark is decided: not asked about again, and no longer a draft.",
  },
  {
    scenario: "an answer that is no \"Not saved\"", step: "shop: sutarta list",
    gone: [
      "out: Drafts: said, maybe a rule, not saved (sutarta:remember skill saves one; they go after 90 days):",
      "out:   be726705  <today>: \"The export has to stay under two seconds, finance runs it live.\"",
    ],
    new: [
      "out: No memories recorded for this project.",
    ],
    reason: "An answer to the question that does not record decides too, whatever its words.",
  },
  {
    scenario: "an answer that is no \"Not saved\"", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\").",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
    reason: "An answer to the question that does not record decides too, whatever its words.",
  },
];
