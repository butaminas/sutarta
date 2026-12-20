// What this checkout does differently from v0.3.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
export const INTENDED = [
  {
    scenario: "updating in the middle of a session", step: "shop: prompt \"and the logout page\"",
    reason: "The session has no record of this version (0.3.0 kept none): the restart notice.",
    new: [
      "systemMessage: sutarta: loaded or updated during this session. Restart Claude Code before recording a rule.",
      "additionalContext: sutarta was loaded or updated after this session started, so the sutarta command may be missing or out of date here. If something is to be recorded and the command is not found, ask the person to restart Claude Code and say that nothing was saved: do not write it elsewhere instead, or hand it to another agent.",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (a rule said in passing)",
    reason: "One short line when skipping, and never the answer again. The message being asked about is no longer also reported as an earlier one nobody decided on.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded. An earlier message was neither saved nor skipped (<today>: \"The export has to stay under two seconds, finance runs it live.\").",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (said again)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (the same words a third time)",
    reason: "Said a third time in the same words after two skips: asked once again, then left alone.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: sutarta report",
    reason: "One ask fewer, and what raised each ask is counted.",
    gone: [
      "out: | asked to save or skip | 3 (saved 0, skipped 2) |",
      "out: | remarks said again (returning) | 2 |",
      "out: | asked to save or skip | 3 (saved 0, skipped 2) |",
      "out: | remarks said again (returning) | 2 |",
    ],
    new: [
      "out: | asked to save or skip | 2 (saved 0, skipped 2) |",
      "out: | asks by what raised them | background check 1 (skipped 1), repeat 1 (skipped 1) |",
      "out: | remarks said again (returning) | 1 |",
      "out: | asked to save or skip | 2 (saved 0, skipped 2) |",
      "out: | asks by what raised them | background check 1 (skipped 1), repeat 1 (skipped 1) |",
      "out: | remarks said again (returning) | 1 |",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (a task brief)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (a lookup failed, then something else worked)",
    reason: "A lookup followed by something unrelated is no lesson.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (the same intent worked)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a reason that is a complaint", step: "shop: sutarta place --kind convention --text Use squash merges --who me --why I've asked for this already --where all",
    reason: "Having said it before is not a reason, so it is not stored as one.",
    gone: [
      "out: - Use squash merges — Dev One, <today>: I've asked for this already",
    ],
    new: [
      "out: The reason was left out: having said it before isn't why the rule holds.",
      "out: - Use squash merges — Dev One, <today>",
    ],
  },
  {
    scenario: "a reason that is a complaint", step: "shop: sutarta place --kind convention --text Rebase first --who me --why I’ve asked for this already --where all",
    reason: "Having said it before is not a reason, so it is not stored as one. With a curly apostrophe too.",
    gone: [
      "out: - Rebase first — Dev One, <today>: I’ve asked for this already",
    ],
    new: [
      "out: The reason was left out: having said it before isn't why the rule holds.",
      "out: - Rebase first — Dev One, <today>",
    ],
  },
  {
    scenario: "what counts as saved after the question", step: "shop: turn ends (asked)",
    reason: "One short line when skipping, and never the answer again. The message being asked about is no longer also reported as an earlier one nobody decided on.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded. An earlier message was neither saved nor skipped (<today>: \"The export has to stay under two seconds, finance runs it live.\").",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "what counts as saved after the question", step: "shop: sutarta stats",
    reason: "A note in the agent's own memory is not a saved rule, and no longer counted as one.",
    gone: [
      "out:   asked to save or skip                     1 (saved 1, skipped 0)",
    ],
    new: [
      "out:   asked to save or skip                     1 (saved 0, handled without a new rule 1, skipped 0)",
      "out:   asks by what raised them                  background check 1",
    ],
  },
  {
    scenario: "ending a rule after two skips", step: "shop: turn ends (asked)",
    reason: "One short line when skipping, and never the answer again. The message being asked about is no longer also reported as an earlier one nobody decided on.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "ending a rule after two skips", step: "shop: turn ends (asked again)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "ending a rule after two skips", step: "shop: turn ends (ended a rule, and something else worked)",
    reason: "Skipped twice with nothing kept: ending a rule keeps nothing, so no lesson is asked.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
  },
  {
    scenario: "a lesson whose step is a redirect", step: "shop: turn ends (worked after the file was written)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a rule that reads like task terms, and a judge that gives no answer", step: "shop: turn ends (the judge is silent)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "an interrupted rule after two skips", step: "shop: turn ends (asked)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "an interrupted rule after two skips", step: "shop: turn ends (asked again)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "an interrupted rule after two skips", step: "shop: turn ends (the draft of the interrupted turn)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (two spaces)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (two spaces again)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (four spaces)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a placed line left unwritten, then skipped", step: "shop: turn ends (asked)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a placed line left unwritten, then skipped", step: "shop: sutarta report",
    reason: "What raised each ask is counted.",
    new: [
      "out: | asks by what raised them | wording 1 (skipped 1) |",
      "out: | asks by what raised them | wording 1 (skipped 1) |",
    ],
  },
  {
    scenario: "the same program behind a runner prefix", step: "shop: turn ends (worked behind uv run)",
    reason: "One short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
];
