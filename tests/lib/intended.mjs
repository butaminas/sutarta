// What this checkout does differently from v0.3.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
export const INTENDED = [
  {
    scenario: "the end of a turn", step: "shop: turn ends (a rule said in passing)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (said again)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (the same words a third time)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (a task brief)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (a lookup failed, then something else worked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (the same intent worked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "what counts as saved after the question", step: "shop: turn ends (asked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a rule ended, then a command that works another way", step: "shop: turn ends (asked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a rule ended, then a command that works another way", step: "shop: turn ends (asked again)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a rule ended, then a command that works another way", step: "shop: turn ends (ended a rule, and something else worked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a lesson whose step is a redirect", step: "shop: turn ends (worked after the file was written)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a rule that reads like task terms, and a judge that gives no answer", step: "shop: turn ends (the judge is silent)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "an interrupted rule after two skips", step: "shop: turn ends (asked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "an interrupted rule after two skips", step: "shop: turn ends (asked again)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "an interrupted rule after two skips", step: "shop: turn ends (the draft of the interrupted turn)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (two spaces)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (two spaces again)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same words, indented otherwise", step: "shop: turn ends (four spaces)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a placed line left unwritten, then skipped", step: "shop: turn ends (asked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "the same program behind a runner prefix", step: "shop: turn ends (worked behind uv run)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (command -v nope failed, then make worked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends ([[ -e build && -d dist ]] failed, then make worked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (realpath nope failed, then make worked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (a probe that runs something)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a rule ended in answer to the question", step: "shop: turn ends (asked)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a .env value that is a key of the session record", step: "shop: turn ends (a clear rule)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "a redirect glued to its word, then the same command after a step", step: "shop: turn ends (worked once the folder was there)",
    reason: "Wording: one short line when skipping, and never the answer again.",
    gone: [
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
    new: [
      "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (a lookup failed, then something else worked)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "turns that changed nothing, and failed commands", step: "shop: turn ends (the same intent worked)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "a rule ended, then a command that works another way", step: "shop: turn ends (ended a rule, and something else worked)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "a lesson whose step is a redirect", step: "shop: turn ends (worked after the file was written)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed, then worked once run differently: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed, then worked once run differently: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "the same program behind a runner prefix", step: "shop: turn ends (worked behind uv run)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (command -v nope failed, then make worked)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends ([[ -e build && -d dist ]] failed, then make worked)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (realpath nope failed, then make worked)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (a probe that runs something)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
  {
    scenario: "a redirect glued to its word, then the same command after a step", step: "shop: turn ends (worked once the folder was there)",
    reason: "Wording: a lesson is saved with the cause as its reason, and is skipped only when the instruction files already say it.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.",
    ],
  },
];
