// What this checkout does differently from v0.6.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
// The lines the quiet end of a turn changes in many places.
const HINT_WAS = "additionalContext: sutarta: part of this message may be meant to outlast the current task (a decision, convention, hold, deadline or correction). If so, record it once with the sutarta:remember skill, with who said it, the date and the reason. A remark that holds for a time (\"just for today\", \"until Friday\") outlasts the task: it is a hold. If it only concerns this task, record nothing.";
const HINT = "additionalContext: sutarta: part of this message may be meant to outlast the current task (a decision, convention, hold, deadline or correction). If so, record it once with the sutarta:remember skill, with who said it, the date and the reason. A remark that holds for a time (\"just for today\", \"until Friday\") outlasts the task: it is a hold. If it only concerns this task, record nothing and say nothing about it.";
const SAVE_OR = "additionalContext: Save it with the sutarta:remember skill, or add one short line: \"Not saved: <why>\". Don't repeat your answer.";
const DRAFTS = "additionalContext: sutarta: said before, maybe meant to last, and not recorded then:";
const DRAFTS_END = "additionalContext: If one should hold beyond its task and isn't recorded yet, record it now with the sutarta:remember skill, once and complete, with what was said about it since. If it was only for its task, or you are to record it later (after a merge), do nothing about it now. Then do what the person asks. Don't mention this note, or that something isn't saved.";
/** One difference at several steps. @param {string} reason @param {{ gone?: string[], new?: string[] }} lines @param {string[][]} steps */
const same = (reason, lines, steps) => steps.map(([scenario, step]) => ({ scenario, step, reason, ...lines }));

export const INTENDED = [
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: session startup",
    reason: "The list at the start says that a rule it cuts at 200 characters goes on; before, the rest was never mentioned.",
    new: [
      "additionalContext: (a rule above that is cut with … goes on: read it whole with sutarta list before a request it is about)",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: a block with an end",
    reason: "A block keeps the end the person gave; 0.6.0 dropped it and said the block was recorded.",
    gone: [
      "out: Recorded block <new1> (you, today (<today>)). It is in force now: what it covers is stopped before it runs. Only the person can lift it, by approving that. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
    ],
    new: [
      "out: Recorded block <new1> (you, today (<today>)). It is in force now: what it covers is stopped before it runs. Only the person can lift it before its end, by approving that. It ends by itself after Wednesday 2099-06-24. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
      "created data/projects/<store>/memories/<new1>.md: until: \"24 June\"",
      "created data/projects/<store>/memories/<new1>.md: last_day: \"2099-06-24\"",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: the list",
    reason: "The list shows the end of a block.",
    gone: [
      "out: <new1>  block  you, today (<today>) blocks: make reset",
    ],
    new: [
      "out: <new1>  block  you, today (<today>) blocks: make reset; until: 24 June (ends by itself after 2099-06-24)",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: make reset",
    reason: "What a block stops says when the block ends, if it has an end.",
    gone: [
      "permissionDecisionReason: sutarta: stopped before it ran: `make reset` breaks a rule of this project: \"Never run make reset\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <new1> --why '<their words>').",
    ],
    new: [
      "permissionDecisionReason: sutarta: stopped before it ran: `make reset` breaks a rule of this project: \"Never run make reset\" — you, today (<today>). Nothing ran. Don't try another way to do the same thing; tell the person, and offer what the rule allows instead. Only they can lift it, by saying so in their own message (then: sutarta end <new1> --why '<their words>'). It ends when: 24 June.",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: a text that is too long",
    reason: "A text over 600 characters is refused with its length; 0.6.0 cut it and said it was recorded.",
    gone: [
      "status: 0",
      "out: Recorded task <new2> (you, today (<today>)). It has no end: said only for a while, it needs --until and --ends. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
      "created data/projects/<store>/memories/<new2>.md: ---",
      "created data/projects/<store>/memories/<new2>.md: format: 1",
      "created data/projects/<store>/memories/<new2>.md: id: \"<new2>\"",
      "created data/projects/<store>/memories/<new2>.md: status: \"active\"",
      "created data/projects/<store>/memories/<new2>.md: audience: \"me\"",
      "created data/projects/<store>/memories/<new2>.md: recorded_at: \"<time>\"",
      "created data/projects/<store>/memories/<new2>.md: kind: \"task\"",
      "created data/projects/<store>/memories/<new2>.md: decided_by: [\"Dev One\"]",
      "created data/projects/<store>/memories/<new2>.md: said_at: \"<today>\"",
      "created data/projects/<store>/memories/<new2>.md: recorded_by: \"Dev One\"",
      "created data/projects/<store>/memories/<new2>.md: why: null",
      "created data/projects/<store>/memories/<new2>.md: task: \"deploy\"",
      "created data/projects/<store>/memories/<new2>.md: host: \"claude-code\"",
      "created data/projects/<store>/memories/<new2>.md: ---",
      "created data/projects/<store>/memories/<new2>.md: Long: xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx…",
    ],
    new: [
      "status: 2",
      "err: sutarta remember: --text is 646 characters, and a rule has at most 600. Nothing was saved. Say it shorter and run this again: keep what must be done, for what and until when. The reason goes in --why, which has no limit; what doesn't fit goes in a file the rule names, or in a second rule.",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: a hold with a trigger",
    reason: "An option the kind doesn't use is refused; 0.6.0 dropped it and said the rule was recorded.",
    gone: [
      "status: 0",
      "out: Recorded hold <new3> (you, today (<today>)). No day or branch ends it by itself, so it stays until: sutarta end <new3> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
      "created data/projects/<store>/memories/<new3>.md: ---",
      "created data/projects/<store>/memories/<new3>.md: format: 1",
      "created data/projects/<store>/memories/<new3>.md: id: \"<new3>\"",
      "created data/projects/<store>/memories/<new3>.md: status: \"active\"",
      "created data/projects/<store>/memories/<new3>.md: audience: \"me\"",
      "created data/projects/<store>/memories/<new3>.md: recorded_at: \"<time>\"",
      "created data/projects/<store>/memories/<new3>.md: kind: \"hold\"",
      "created data/projects/<store>/memories/<new3>.md: decided_by: [\"Dev One\"]",
      "created data/projects/<store>/memories/<new3>.md: said_at: \"<today>\"",
      "created data/projects/<store>/memories/<new3>.md: recorded_by: \"Dev One\"",
      "created data/projects/<store>/memories/<new3>.md: why: null",
      "created data/projects/<store>/memories/<new3>.md: paths: [\"src/app.js\"]",
      "created data/projects/<store>/memories/<new3>.md: until: \"the launch\"",
      "created data/projects/<store>/memories/<new3>.md: host: \"claude-code\"",
      "created data/projects/<store>/memories/<new3>.md: ---",
      "created data/projects/<store>/memories/<new3>.md: Leave the app",
    ],
    new: [
      "status: 2",
      "err: sutarta remember: --trigger is for a task rule (the command that brings it up); a hold doesn't use it. Nothing was saved. Leave it out, or record that kind instead if it is what the person said.",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: a line with an end",
    reason: "An end for a line in the instruction files was refused as an unknown option; now it says why, and how to keep a rule that ends.",
    gone: [
      "err: sutarta place: unknown option --until: nothing was done. Run: sutarta help",
    ],
    new: [
      "err: sutarta place: a line in the project's files has no end: it stays until someone takes it out, so --until and --ends would be lost. What ends is kept with sutarta remember, with the same --until and --ends: --kind task --task '<the work it is for>', or a hold, moment, block or note. Nothing was done.",
    ],
  },
];
