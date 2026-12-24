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
];
