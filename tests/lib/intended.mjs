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
    reason: "A failed read-only probe is no failed command.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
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
    scenario: "what counts as saved after the question", step: "shop: sutarta stats",
    reason: "A note in the agent's own memory, or an ended rule, is not a saved rule.",
    gone: [
      "out:   asked to save or skip                     1 (saved 1, skipped 0)",
    ],
    new: [
      "out:   asked to save or skip                     1 (saved 0, handled without a new rule 1, skipped 0)",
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
    reason: "A failed read-only probe is no failed command.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends ([[ -e build && -d dist ]] failed, then make worked)",
    reason: "A failed read-only probe is no failed command.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
    ],
  },
  {
    scenario: "failed probes of other kinds", step: "shop: turn ends (realpath nope failed, then make worked)",
    reason: "A failed read-only probe is no failed command.",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session?",
      "additionalContext: Save it with the sutarta:remember skill, or say in one line \"Not saved: <why>\".",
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
    scenario: "a rule ended in answer to the question", step: "shop: sutarta report",
    reason: "A note in the agent's own memory, or an ended rule, is not a saved rule.",
    gone: [
      "out: | asked to save or skip | 1 (saved 1, skipped 0) |",
      "out: | asked to save or skip | 1 (saved 1, skipped 0) |",
    ],
    new: [
      "out: | asked to save or skip | 1 (saved 0, handled without a new rule 1, skipped 0) |",
      "out: | asked to save or skip | 1 (saved 0, handled without a new rule 1, skipped 0) |",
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
];
