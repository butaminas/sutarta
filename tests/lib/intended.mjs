// What this checkout does differently from v0.4.0 in the differential test, line for line, and why.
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
  ...same("The hint with a message asks for silence when nothing is to be recorded.", {
    gone: [HINT_WAS],
    new: [HINT],
  }, [
    ["conventions 0.3.0 left pending", "shop: prompt \"go ahead and put the cents rule in\""],
    ["conventions 0.3.0 left pending", "web: prompt \"not the owner rule here, this repo keeps admin\""],
    ["moving rules", "shop: prompt \"keep the docs hold just for me, and the uuid rule too\""],
    ["the end of a turn", "shop: prompt \"The export has to stay under two seconds, finance runs it live.\""],
    ["turns that changed nothing, and failed commands", "shop: prompt \"Read-only task: do not edit anything. Never write a real name anywhere. Explain the layout.\""],
    ["a reason that is a complaint", "shop: prompt \"I've asked for this already: always use squash merges.\""],
    ["a reason that is a complaint", "shop: prompt \"I’ve asked for this already: always rebase first.\""],
    ["what counts as saved after the question", "shop: prompt \"The export has to stay under two seconds, finance runs it live.\""],
    ["a rule ended, then a command that works another way", "shop: prompt \"Remember that the export stays under two seconds.\""],
    ["a rule that reads like task terms, and a judge that gives no answer", "shop: prompt \"Always use read-only mode for production queries.\""],
    ["an interrupted rule after two skips", "shop: prompt \"Remember that the export stays under two seconds.\""],
    ["the same words, indented otherwise", "shop: prompt \"Always indent the config like this:\nserver:\n  port: 80\""],
    ["a placed line left unwritten, then skipped", "shop: prompt \"Remember that the export stays under two seconds.\""],
    ["a rule ended in answer to the question", "shop: prompt \"From now on the header is free to change.\""],
    ["a .env value that is a key of the session record", "shop: prompt \"Always sign release tags.\""],
    ["a remark skipped before the update, said again after it", "shop: prompt \"As I said, the export has to stay under two seconds.\""],
    ["an end or a move in a longer command", "shop: prompt \"Tidy up the old rules.\""],
  ]),
  ...same("The agent isn't sent back at the end of a turn, so the person sees nothing of it.", {
    gone: ["additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.", SAVE_OR],
  }, [
    ["the end of a turn", "shop: turn ends (a rule said in passing)"],
    ["the end of a turn", "shop: turn ends (said again)"],
    ["the end of a turn", "shop: turn ends (the same words a third time)"],
    ["what counts as saved after the question", "shop: turn ends (asked)"],
    ["a remark skipped before the update, said again after it", "shop: turn ends (said again)"],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    gone: [HINT_WAS],
    new: [DRAFTS, "additionalContext: - <today>: \"The export has to stay under two seconds, finance runs it live.\"", DRAFTS_END, HINT],
  }, [
    ["the end of a turn", "shop: prompt \"As I said, the export has to stay under two seconds.\""],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    gone: [HINT_WAS],
    new: [DRAFTS, "additionalContext: - <today>: \"As I said, the export has to stay under two seconds.\"", DRAFTS_END, HINT],
  }, [
    ["the end of a turn", "shop: the first words again"],
  ]),
  ...same("The counts of the question that is gone are gone with it; how often a draft was brought up again is counted instead.", {
    gone: ["out: | asked to save or skip | 3 (saved 0, skipped 2) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 1 |", "out: | asks you waved off | 0 |", "out: | asked to save or skip | 3 (saved 0, skipped 2) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 1 |", "out: | asks you waved off | 0 |"],
    new: ["out: | drafts brought up again | 2 |", "out: | drafts not saved | 2 |", "out: | drafts brought up again | 2 |", "out: | drafts not saved | 2 |"],
  }, [
    ["the end of a turn", "shop: sutarta report"],
  ]),
  ...same("The agent isn't sent back at the end of a turn, so the person sees nothing of it.", {
    gone: ["additionalContext: sutarta: before you finish, decide: save or skip. The last message reads like a rule meant to outlast this task, and nothing was recorded.", SAVE_OR],
  }, [
    ["turns that changed nothing, and failed commands", "shop: turn ends (a task brief)"],
    ["a rule ended, then a command that works another way", "shop: turn ends (asked)"],
    ["a rule ended, then a command that works another way", "shop: turn ends (asked again)"],
    ["a rule that reads like task terms, and a judge that gives no answer", "shop: turn ends (the judge is silent)"],
    ["an interrupted rule after two skips", "shop: turn ends (asked)"],
    ["an interrupted rule after two skips", "shop: turn ends (asked again)"],
    ["the same words, indented otherwise", "shop: turn ends (two spaces)"],
    ["the same words, indented otherwise", "shop: turn ends (two spaces again)"],
    ["the same words, indented otherwise", "shop: turn ends (four spaces)"],
    ["a placed line left unwritten, then skipped", "shop: turn ends (asked)"],
    ["a rule ended in answer to the question", "shop: turn ends (asked)"],
    ["a .env value that is a key of the session record", "shop: turn ends (a clear rule)"],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    new: [DRAFTS, "additionalContext: - <today>: \"Read-only task: do not edit anything. Never write a real name anywhere. Explain the layout.\"", DRAFTS_END],
  }, [
    ["turns that changed nothing, and failed commands", "shop: prompt \"why does the build fail?\""],
  ]),
  ...same("A lesson is brought up right after the command that worked, not at the end of the turn.", {
    new: ["additionalContext: sutarta: A command failed and a different one worked: a lesson for the next session? If so, record it before you finish, with the sutarta:remember skill and the cause you saw as its reason; the fix sitting in the code or a script is no record. If not, or the project's instruction files or sutarta say it already, go on and say nothing about it."],
  }, [
    ["turns that changed nothing, and failed commands", "shop: git add -A"],
    ["turns that changed nothing, and failed commands", "shop: make test"],
    ["a rule ended, then a command that works another way", "shop: make test"],
    ["a lesson whose step is a redirect", "shop: echo '{}' > build/manifest.json"],
    ["redirects and substitutions in commands", "shop: make \"$(cat new-target)\""],
    ["the same program behind a runner prefix", "shop: uv run pytest"],
    ["failed probes of other kinds", "shop: make build after command -v nope"],
    ["failed probes of other kinds", "shop: make build after [[ -e build && -d dist ]]"],
    ["failed probes of other kinds", "shop: make build after realpath nope"],
    ["failed probes of other kinds", "shop: npm run other"],
    ["a redirect glued to its word, then the same command after a step", "shop: mkdir -p build && realpath src>build/path.txt"],
  ]),
  ...same("The agent isn't sent back at the end of a turn, so the person sees nothing of it.", {
    gone: ["additionalContext: sutarta: before you finish, decide: save or skip. A command failed and a different one worked: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.", SAVE_OR],
  }, [
    ["turns that changed nothing, and failed commands", "shop: turn ends (a lookup failed, then something else worked)"],
    ["turns that changed nothing, and failed commands", "shop: turn ends (the same intent worked)"],
    ["a rule ended, then a command that works another way", "shop: turn ends (ended a rule, and something else worked)"],
    ["redirects and substitutions in commands", "shop: turn ends (worked with another target)"],
    ["the same program behind a runner prefix", "shop: turn ends (worked behind uv run)"],
    ["failed probes of other kinds", "shop: turn ends (command -v nope failed, then make worked)"],
    ["failed probes of other kinds", "shop: turn ends ([[ -e build && -d dist ]] failed, then make worked)"],
    ["failed probes of other kinds", "shop: turn ends (realpath nope failed, then make worked)"],
    ["failed probes of other kinds", "shop: turn ends (a probe that runs something)"],
    ["a redirect glued to its word, then the same command after a step", "shop: turn ends (worked once the folder was there)"],
  ]),
  ...same("The counts of the question that is gone are gone with it; how often a draft was brought up again is counted instead.", {
    gone: ["out:   asked to save or skip                     1 (saved 1, skipped 0)", "out:   remarks said again (returning)            0", "out:   drafts left undecided                     0", "out:   asks you waved off                        0"],
    new: ["out:   drafts brought up again                   0", "out:   drafts not saved                          0"],
  }, [
    ["what counts as saved after the question", "shop: sutarta stats"],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    gone: [HINT_WAS],
    new: [DRAFTS, "additionalContext: - <today>: \"Remember that the export stays under two seconds.\"", DRAFTS_END, HINT],
  }, [
    ["a rule ended, then a command that works another way", "shop: prompt \"Remember that the report is sent on Fridays.\""],
    ["an interrupted rule after two skips", "shop: prompt \"Remember that the report is sent on Fridays.\""],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    new: [DRAFTS, "additionalContext: - <today>: \"Remember that the report is sent on Fridays.\"", DRAFTS_END],
  }, [
    ["a rule ended, then a command that works another way", "shop: prompt \"The header hold is done, lift it.\""],
  ]),
  ...same("A lesson is brought up right after the command that worked, not at the end of the turn.", {
    new: ["additionalContext: sutarta: A command failed, then worked once run differently: a lesson for the next session? If so, record it before you finish, with the sutarta:remember skill and the cause you saw as its reason; the fix sitting in the code or a script is no record. If not, or the project's instruction files or sutarta say it already, go on and say nothing about it."],
  }, [
    ["a lesson whose step is a redirect", "shop: make build"],
  ]),
  ...same("The agent isn't sent back at the end of a turn, so the person sees nothing of it.", {
    gone: ["additionalContext: sutarta: before you finish, decide: save or skip. A command failed, then worked once run differently: a lesson for the next session? If so, give the cause you saw as its reason. Skip only if the project's instruction files or sutarta already say it; the fix sitting in the code or a script doesn't count.", SAVE_OR],
  }, [
    ["a lesson whose step is a redirect", "shop: turn ends (worked after the file was written)"],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    gone: [HINT_WAS],
    new: [DRAFTS, "additionalContext: - <today>: \"Remember that the report is sent on Fridays.\"", DRAFTS_END, HINT],
  }, [
    ["an interrupted rule after two skips", "shop: prompt \"Always sign release tags.\""],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    new: [DRAFTS, "additionalContext: - <today>: \"Always sign release tags.\"", DRAFTS_END],
  }, [
    ["an interrupted rule after two skips", "shop: prompt \"Run the tests.\""],
  ]),
  ...same("The agent isn't sent back at the end of a turn, so the person sees nothing of it.", {
    gone: ["additionalContext: sutarta: before you finish, decide: save or skip. An earlier message was neither saved nor skipped (<today>: \"Always sign release tags.\").", SAVE_OR],
  }, [
    ["an interrupted rule after two skips", "shop: turn ends (the draft of the interrupted turn)"],
  ]),
  ...same("What wasn't recorded comes up once more, with the next message, for the agent alone.", {
    gone: [HINT_WAS],
    new: [DRAFTS, "additionalContext: - <today>: \"Always indent the config like this: server: port: 80\"", DRAFTS_END, HINT],
  }, [
    ["the same words, indented otherwise", "shop: two spaces again"],
    ["the same words, indented otherwise", "shop: prompt \"Always indent the config like this:\nserver:\n    port: 80\""],
  ]),
  ...same("The counts of the question that is gone are gone with it; how often a draft was brought up again is counted instead.", {
    gone: ["out: | asked to save or skip | 1 (saved 0, skipped 1) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 0 |", "out: | asks you waved off | 0 |", "out: | asked to save or skip | 1 (saved 0, skipped 1) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 0 |", "out: | asks you waved off | 0 |"],
    new: ["out: | drafts brought up again | 0 |", "out: | drafts not saved | 1 |", "out: | drafts brought up again | 0 |", "out: | drafts not saved | 1 |"],
  }, [
    ["a placed line left unwritten, then skipped", "shop: sutarta report"],
  ]),
  ...same("The counts of the question that is gone are gone with it; how often a draft was brought up again is counted instead.", {
    gone: ["out: | asked to save or skip | 1 (saved 1, skipped 0) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 0 |", "out: | asks you waved off | 0 |", "out: | asked to save or skip | 1 (saved 1, skipped 0) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 0 |", "out: | asks you waved off | 0 |"],
    new: ["out: | drafts brought up again | 0 |", "out: | drafts not saved | 0 |", "out: | drafts brought up again | 0 |", "out: | drafts not saved | 0 |"],
  }, [
    ["a rule ended in answer to the question", "shop: sutarta report"],
  ]),
  ...same("The counts of the question that is gone are gone with it; how often a draft was brought up again is counted instead.", {
    gone: ["out: | asked to save or skip | 0 (saved 0, skipped 0) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 0 |", "out: | asks you waved off | 0 |", "out: | asked to save or skip | 0 (saved 0, skipped 0) |", "out: | remarks said again (returning) | 0 |", "out: | drafts left undecided | 0 |", "out: | asks you waved off | 0 |"],
    new: ["out: | drafts brought up again | 0 |", "out: | drafts not saved | 0 |", "out: | drafts brought up again | 0 |", "out: | drafts not saved | 0 |"],
  }, [
    ["a message a tool typed", "shop: sutarta report"],
  ]),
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
