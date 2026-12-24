// What this checkout does differently from v0.4.0 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
export const INTENDED = [
  {
    scenario: "rules another agent recorded for itself", step: "shop: sutarta end aaaaaaaa --why It is over",
    reason: "A rule another agent recorded for itself only is not found by its id, so Claude Code can't end it, and its text isn't shown.",
    gone: [
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The header waits for Codex\" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.",
      "status: 0",
      "out: Ended 20261201-aaaaaaaa (hold): \"The header waits for Codex\". Reason: It is over.",
      "changed spaces/team/memories/20261201-aaaaaaaa.md: -status: \"active\"",
      "changed spaces/team/memories/20261201-aaaaaaaa.md: +status: \"ended\"",
      "changed spaces/team/memories/20261201-aaaaaaaa.md: +ended_at: \"<time>\"",
      "changed spaces/team/memories/20261201-aaaaaaaa.md: +ended_by: \"Dev One\"",
      "changed spaces/team/memories/20261201-aaaaaaaa.md: +ended_why: \"It is over\"",
      "changed spaces/team/memories/20261201-aaaaaaaa.md: +ended_host: \"claude-code\"",
    ],
    new: [
      "permissionDecisionReason: sutarta: this ends a rule. It runs only if a person approves it here, or runs it in their own terminal.",
      "status: 2",
      "err: sutarta end: no memory 20261201-aaaaaaaa. Active: none",
    ],
  },
  {
    scenario: "rules another agent recorded for itself", step: "web: sutarta end bbbbbbbb --why It is over",
    reason: "A rule another agent recorded for itself only is not found by its id, so Claude Code can't end it, and its text isn't shown.",
    gone: [
      "permissionDecisionReason: sutarta: this ends a rule: block \"Codex never resets the data\" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.",
      "status: 0",
      "out: Ended 20261201-bbbbbbbb (block): \"Codex never resets the data\". Reason: It is over.",
      "changed spaces/team/memories/20261201-bbbbbbbb.md: -status: \"active\"",
      "changed spaces/team/memories/20261201-bbbbbbbb.md: +status: \"ended\"",
      "changed spaces/team/memories/20261201-bbbbbbbb.md: +ended_at: \"<time>\"",
      "changed spaces/team/memories/20261201-bbbbbbbb.md: +ended_by: \"Dev One\"",
      "changed spaces/team/memories/20261201-bbbbbbbb.md: +ended_why: \"It is over\"",
      "changed spaces/team/memories/20261201-bbbbbbbb.md: +ended_host: \"claude-code\"",
    ],
    new: [
      "permissionDecisionReason: sutarta: this ends a rule. It runs only if a person approves it here, or runs it in their own terminal.",
      "status: 2",
      "err: sutarta end: no memory 20261201-bbbbbbbb. Active: none",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: session startup",
    reason: "The list at the start says that a rule it cuts at 200 characters goes on; before, the rest was never mentioned.",
    new: [
      "additionalContext: (a rule above that is cut with … goes on: read it whole with sutarta list before a request it is about)",
    ],
  },
  {
    scenario: "ends, long texts and options that were dropped", step: "shop: a block with an end",
    reason: "A block keeps the end the person gave; 0.4.0 dropped it and said the block was recorded.",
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
    reason: "A text over 600 characters is refused with its length; 0.4.0 cut it and said it was recorded.",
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
    reason: "An option the kind doesn't use is refused; 0.4.0 dropped it and said the rule was recorded.",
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
