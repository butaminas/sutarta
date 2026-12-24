// What this checkout does differently from v0.3.9 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
// An entry: { scenario, step, reason, gone: [lines only the release has], new: [lines only this has] }.
export const INTENDED = [
  {
    scenario: "one repo, its kept rules", step: "shop: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - for cut a release: A release gets a changelog line for production (set by the person)",
      "additionalContext: - on hold, src/billing/**: Leave billing alone during the redesign (until the billing-redesign branch is merged; set by the person)",
    ],
  },
  {
    scenario: "one repo, its kept rules", step: "shop: prompt \"now cut a release\"",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: this project has a rule for cut a release: \"A release gets a changelog line for production\" — you, today (<today>). Follow it in this task.",
    ],
  },
  {
    scenario: "one repo, its kept rules", step: "shop: git tag v1.0.0",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: this project has a rule for cut a release: \"A release gets a changelog line for production\" — you, today (<today>). If this command follows it, run it again; otherwise change it first.",
    ],
  },
  {
    scenario: "one repo, its kept rules", step: "shop: session compact",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: - for cut a release: A release gets a changelog line for production",
      "additionalContext: - Do not force push to main as root or [removed]",
      "additionalContext: - postgres/**: Never reset the local postgres data",
      "additionalContext: - before `git commit`: Tests pass before a commit",
      "additionalContext: sutarta: rules the person set for this project, in force now:",
      "additionalContext: - src/billing/**: Leave billing alone during the redesign (until the billing-redesign branch is merged)",
    ],
    new: [
      "additionalContext: - for cut a release: A release gets a changelog line for production (set by the person)",
      "additionalContext: - Do not force push to main as root or [removed] (set by the person)",
      "additionalContext: - postgres/**: Never reset the local postgres data (set by the person)",
      "additionalContext: - before `git commit`: Tests pass before a commit (set by the person)",
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, src/billing/**: Leave billing alone during the redesign (until the billing-redesign branch is merged; set by the person)",
    ],
  },
  {
    scenario: "one repo, its kept rules", step: "shop: prompt \"The redesign shipped, lift the billing hold.\"",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: src/billing/** is on hold: \"Leave billing alone during the redesign\" — you, today (<today>). It ends when: the billing-redesign branch is merged. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept1> --why '<what they said>'.",
    ],
  },
  {
    scenario: "common .env values in another repo", step: "shop: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, src/admin/**: The admin screens in production wait for the review (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "common .env values in another repo", step: "shop (teammate): session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, src/admin/**: The admin screens in production wait for the review (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "common .env values in another repo", step: "shop: prompt \"Drop the admin screens hold, the review is done.\"",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: src/admin/** is on hold: shared rule \"The admin screens in production wait for the review\" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept3> --why '<what they said>'.",
    ],
  },
  {
    scenario: "one id in two spaces", step: "web: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, db/**: The schema is frozen (until end of 2027-06-01; set by Ana)",
    ],
  },
  {
    scenario: "spaces named me and team", step: "shop: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, src/me/**: The me hold (until end of 2027-06-01; set by Ana)",
    ],
  },
  {
    scenario: "updating in the middle of a session", step: "shop: git tag v1.0.0",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: this project has a rule for cut a release: shared rule \"A release gets a changelog line\" — you, today (<today>). If this command follows it, run it again; otherwise change it first.",
    ],
  },
  {
    scenario: "updating in the middle of a session", step: "shop: session compact",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: - for cut a release: A release gets a changelog line",
      "additionalContext: - No force push",
      "additionalContext: - before `git commit`: Tests pass before a commit",
      "additionalContext: sutarta: rules the person set for this project, in force now:",
      "additionalContext: - src/[removed]/**: The [removed] folder waits (until end of 2027-06-01)",
    ],
    new: [
      "additionalContext: - for cut a release: A release gets a changelog line (set by the person)",
      "additionalContext: - No force push (set by the person)",
      "additionalContext: - before `git commit`: Tests pass before a commit (set by the person)",
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, src/[removed]/**: The [removed] folder waits (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "a rule 0.3.0 split over two spaces", step: "shop: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, src/**: The header waits for the new design (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "moving rules", step: "shop: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, docs/**: The docs folder waits (until end of 2027-06-01; set by the person)",
      "additionalContext: - on hold, db/seed/**: The postgres folder waits (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "moving rules", step: "shop: session compact",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: rules the person set for this project, in force now:",
      "additionalContext: - db/seed/**: The [removed] folder waits (until end of 2027-06-01)",
      "additionalContext: - docs/**: The docs folder waits (until end of 2027-06-01)",
    ],
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, db/seed/**: The [removed] folder waits (until end of 2027-06-01; set by the person)",
      "additionalContext: - on hold, docs/**: The docs folder waits (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "moving rules", step: "shop (teammate): session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, db/seed/**: The [removed] folder waits (until end of 2027-06-01; set by the person)",
    ],
  },
  {
    scenario: "the end of a turn", step: "shop: sutarta report",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "out: | repeats (you said you had said it before) | 1 |",
      "out: | repeats (you said you had said it before) | 1 |",
    ],
  },
  {
    scenario: "what counts as saved after the question", step: "shop: sutarta stats",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "out:   repeats (you said you had said it before) 0",
    ],
  },
  {
    scenario: "a rule ended, then a command that works another way", step: "shop: prompt \"The header hold is done, lift it.\"",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: src/header.js is on hold: \"The header waits\" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept1> --why '<what they said>'.",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: session startup",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    new: [
      "additionalContext: sutarta: rules in force now, with who set each. Before each request, however worded, check whether it is one of these tasks or touches a hold:",
      "additionalContext: - on hold, docs/**: The docs folder waits (until Ana says so; set by the person)",
    ],
  },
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
    scenario: "a rule corrected in place, and a near-copy of one", step: "shop: prompt \"Dates are in UTC, also in the exports.\"",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "additionalContext: sutarta: part of this message is on the same topic as a line recorded earlier (CLAUDE.md, line 6). If it changes that line, replace the line in place with the sutarta:remember skill; don't add a second one. If it says the same, change nothing.",
    ],
  },
  {
    scenario: "a rule corrected in place, and a near-copy of one", step: "shop: prompt \"Commit messages get a scope now.\"",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "additionalContext: sutarta: part of this message is on the same topic as a line recorded earlier (CLAUDE.md, line 5). If it changes that line, replace the line in place with the sutarta:remember skill; don't add a second one. If it says the same, change nothing.",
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
    scenario: "a placed line left unwritten, then skipped", step: "shop: sutarta report",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "out: | repeats (you said you had said it before) | 0 |",
      "out: | repeats (you said you had said it before) | 0 |",
    ],
  },
  {
    scenario: "a rule ended in answer to the question", step: "shop: prompt \"From now on the header is free to change.\"",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: src/header.js is on hold: \"The header waits\" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept1> --why '<what they said>'.",
    ],
  },
  {
    scenario: "a rule ended in answer to the question", step: "shop: sutarta report",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "out: | repeats (you said you had said it before) | 0 |",
      "out: | repeats (you said you had said it before) | 0 |",
    ],
  },
  {
    scenario: "a .env in another worktree, and one that is a link", step: "shop: prompt \"The ledger screens are free, end that hold.\"",
    reason: "Claude judges which rule a message is about: task rules and holds are listed when a session starts, and no message is matched by its words.",
    gone: [
      "additionalContext: sutarta: src/ledger/** is on hold: \"Leave the ledger screens to Marlowe\" — you, today (<today>). It ends when: end of 2027-06-01. Leave it unchanged and tell the person why. If they lift the hold, run: sutarta end <kept1> --why '<what they said>'.",
    ],
  },
  {
    scenario: "a message a tool typed", step: "shop: sutarta report",
    reason: "A line, a message or a note is not judged by its words any more, and the count of \"I told you\" messages is gone from the stats.",
    gone: [
      "out: | repeats (you said you had said it before) | 0 |",
      "out: | repeats (you said you had said it before) | 0 |",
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
