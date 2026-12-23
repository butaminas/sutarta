// What this checkout does differently from v0.3.9 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
export const INTENDED = [
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta end <id> --why not asked for (the block, not asked for)",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: <kept2> is a block; only the person can lift it, in their own message (for example \"remove the block on the reset script\"). Tell them what it stops and why; don't lift it for them. They can also lift it themselves: sutarta end <kept2> --why '…' in a terminal, or delete <world>/data/projects/<store>/memories/<kept2>.md.",
    ],
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: block \"No force push\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept2>' '--why' 'not asked for'",
      "status: 0",
      "out: Ended <kept2> (block): \"No force push\". Reason: not asked for.",
      "changed spaces/team/memories/<kept2>.md: -status: \"active\"",
      "changed spaces/team/memories/<kept2>.md: +status: \"ended\"",
      "changed spaces/team/memories/<kept2>.md: +ended_at: \"<time>\"",
      "changed spaces/team/memories/<kept2>.md: +ended_by: \"Dev One\"",
      "changed spaces/team/memories/<kept2>.md: +ended_why: \"not asked for\"",
      "changed spaces/team/memories/<kept2>.md: +ended_host: \"claude-code\"",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: prompt \"Remove the block on force pushes. Then remove the team shared space.\"",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "additionalContext: sutarta: the person asked to lift a block. sutarta list --kind block shows the blocks; lift the one they mean with sutarta end <id> --why '<their words>'.",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta end <id> --why they asked (the block)",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "out: Ended <kept2> (block): \"No force push\". Reason: they asked.",
      "changed spaces/team/memories/<kept2>.md: -status: \"active\"",
      "changed spaces/team/memories/<kept2>.md: +status: \"ended\"",
      "changed spaces/team/memories/<kept2>.md: +ended_at: \"<time>\"",
      "changed spaces/team/memories/<kept2>.md: +ended_by: \"Dev One\"",
      "changed spaces/team/memories/<kept2>.md: +ended_why: \"they asked\"",
      "changed spaces/team/memories/<kept2>.md: +ended_host: \"claude-code\"",
    ],
    new: [
      "out: Already ended on <today>.",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta shared remove team",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "created data/removed/team-<today>-<id>/memories/<kept2>.md: ended_why: \"they asked\"",
    ],
    new: [
      "created data/removed/team-<today>-<id>/memories/<kept2>.md: ended_why: \"not asked for\"",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: prompt \"Remove the block on force pushes.\"",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "additionalContext: sutarta: the person asked to lift a block. sutarta list --kind block shows the blocks; lift the one they mean with sutarta end <id> --why '<their words>'.",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: the block ended in another form, message 1",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Run the sutarta command as a call of its own, on one line, with the id and each text written out in single quotes: the person then gets a prompt to approve lifting it.",
    ],
    new: [
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Only the person can lift it, and running something just this once is not lifting it. If they asked for it to be lifted, run only this, as a call of its own. The person then gets a prompt to approve it, so don't ask them first:",
      "permissionDecisionReason: sutarta end <kept1> --why '<their words>'",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: prompt \"Delete the code block about cancelling in the README.\"",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "additionalContext: sutarta: the person asked to lift a block. sutarta list --kind block shows the blocks; lift the one they mean with sutarta end <id> --why '<their words>'.",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: the block ended in another form, message 2",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Run the sutarta command as a call of its own, on one line, with the id and each text written out in single quotes: the person then gets a prompt to approve lifting it.",
    ],
    new: [
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Only the person can lift it, and running something just this once is not lifting it. If they asked for it to be lifted, run only this, as a call of its own. The person then gets a prompt to approve it, so don't ask them first:",
      "permissionDecisionReason: sutarta end <kept1> --why '<their words>'",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: the block ended plainly, message 3",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: <kept1> is a block; only the person can lift it, in their own message (for example \"remove the block on the reset script\"). Tell them what it stops and why; don't lift it for them. They can also lift it themselves: sutarta end <kept1> --why '…' in a terminal, or delete <world>/data/projects/<store>/memories/<kept1>.md.",
    ],
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: block \"No force push\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end <kept1> --why x",
    ],
  },
  {
    scenario: "a block, and messages that seem to ask for it to be lifted", step: "shop: the block ended in another form, message 3",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: <kept1> is a block; only the person can lift it, in their own message (for example \"remove the block on the reset script\"). Tell them what it stops and why; don't lift it for them. They can also lift it themselves: sutarta end <kept1> --why '…' in a terminal, or delete <world>/data/projects/<store>/memories/<kept1>.md.",
    ],
    new: [
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Only the person can lift it, and running something just this once is not lifting it. If they asked for it to be lifted, run only this, as a call of its own. The person then gets a prompt to approve it, so don't ask them first:",
      "permissionDecisionReason: sutarta end <kept1> --why '<their words>'",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: sutarta remember --kind hold --text Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8 alone --who me --why none --until the launch --paths src/app.js (the same again)",
    reason: "A date or a branch ends a rule only when Claude gives it as one; the words are kept as they were said.",
    gone: [
      "out: Recorded hold <new1> (you, today (<today>)). I can't tell when \"the launch\" is over, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
    ],
    new: [
      "out: Recorded hold <new1> (you, today (<today>)). No day or branch ends it by itself, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: the id from a variable",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: the id from a command",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: the command in a variable",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: eval",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: sh -c",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a heredoc fed to a shell",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a file written, then run by Python",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly. If this is only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then. If this is only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a file written, then run by a shell",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly. If this is only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then. If this is only text for a file, create the file with Write, not in a shell command, and run what uses it in a call of its own.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: an alias",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a function",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a subshell",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: the session's variable",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
    new: [
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that. Write the id out (sutarta list shows them) and run it plainly: they are asked then.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a block written out",
    reason: "No wording decides whether a block may be lifted: the plain command brings the approval prompt, every other form is refused and says so.",
    gone: [
      "permissionDecisionReason: sutarta: <kept1> is a block; only the person can lift it, in their own message (for example \"remove the block on the reset script\"). Tell them what it stops and why; don't lift it for them. They can also lift it themselves: sutarta end <kept1> --why '…' in a terminal, or delete <world>/data/projects/<store>/memories/<kept1>.md.",
    ],
    new: [
      "permissionDecisionReason: sutarta: <kept1> is a block, and nothing in this call ran. Only the person can lift it, and running something just this once is not lifting it. If they asked for it to be lifted, run only this, as a call of its own. The person then gets a prompt to approve it, so don't ask them first:",
      "permissionDecisionReason: sutarta end <kept1> --why '<their words>'",
    ],
  },
];
