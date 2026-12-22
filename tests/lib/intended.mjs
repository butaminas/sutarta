// What this checkout does differently from v0.3.3 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
export const INTENDED = [
  {
    scenario: "the end of a turn", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one.",
  },
  {
    scenario: "the end of a turn", step: "shop: turn ends (the same words a third time)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one.",
  },
  {
    scenario: "the end of a turn", step: "shop: sutarta report",
    gone: [
      "out: | background check | returning 2, lesson 1 |",
      "out: | remarks said again (returning) | 2 |",
      "out: | drafts left undecided | 0 |",
      "out: | background check | returning 2, lesson 1 |",
      "out: | remarks said again (returning) | 2 |",
      "out: | drafts left undecided | 0 |",
    ],
    new: [
      "out: | background check | lesson 3 |",
      "out: | remarks said again (returning) | 0 |",
      "out: | drafts left undecided | 1 |",
      "out: | background check | lesson 3 |",
      "out: | remarks said again (returning) | 0 |",
      "out: | drafts left undecided | 1 |",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one. So it is counted as a new one, not as said again, and stays a draft until it is skipped or saved.",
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
    scenario: "a remark 0.3.3 saw skipped, said again after the update", step: "shop: turn ends (said again)",
    gone: [
      "additionalContext: sutarta: before you finish, decide: save or skip. The person said this before and it wasn't saved (<today>: \"The export has to stay under two seconds, finance runs it live.\"; skipped then: \"only for now.\").",
    ],
    new: [
      "additionalContext: sutarta: before you finish, decide: save or skip. Part of the last message may hold beyond this task, and nothing was recorded.",
    ],
    reason: "A skipped remark is never quoted back: said again, it is asked about like a new one.",
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a variable for something else",
    reason: "What the shell works out here is not part of an end or a move.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: its exit code",
    reason: "What the shell works out here is not part of an end or a move.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: a search in a sutarta folder",
    reason: "What the shell works out here is not part of an end or a move.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: an end or move with $, a backtick or SUTARTA_SESSION in it could lift a block, and only the person can do that, in their own message. Write the id out (sutarta list shows them) and run it plainly.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then the tests",
    reason: "A plain read of the settings file next to a command that has nothing to do with it.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then a change",
    reason: "Wording: the refusal says to run the reading part on its own.",
    gone: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
    new: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then its folder",
    reason: "Wording: the refusal says to run the reading part on its own.",
    gone: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
    new: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "reading the settings file in a longer command", step: "shop: a read, then code",
    reason: "Wording: the refusal says to run the reading part on its own.",
    gone: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
    new: [
      "permissionDecisionReason: sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). In a longer command, run the part that reads it on its own. Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: write CLAUDE.md with a webhook link",
    reason: "A link that lets someone in is certain, not a guess: refused every time.",
    gone: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead. If it is not a secret (a hash, an id), make the same edit again and it will go through.",
    ],
    new: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a webhook link",
    reason: "Removed as before; the notice names the kind of match, a link that lets someone in.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 9): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 9): it was added during this turn. What matched: a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a signed file",
    reason: "Removed as before; the notice names the kind of match, a link that lets someone in.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. What matched: a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a page with more",
    reason: "Removed as before; the notice names the kind of match, a link that lets someone in.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. What matched: a value given as a password or key and a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. What matched: a value given as a password or key and a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, an unknown host",
    reason: "A string that only looks random stays in the person's file, and Claude is told once a turn to judge it.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 13): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- an unknown host: https://unknown.example.[removed]",
    ],
    new: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 13), and left there. Decide from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, ask the person in one plain sentence when you finish, naming the file and line, never the string; if you already know it is one, take it out. The same goes for any other such string you write in this turn.",
      "changed repos/shop/CLAUDE.md: +- an unknown host: https://unknown.example.com/x/3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with a random string",
    reason: "A string that only looks random stays in the person's file, and Claude is told once a turn to judge it. No refusal before it.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead. If it is not a secret (a hash, an id), make the same edit again and it will go through.",
    ],
    new: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 3), and left there. Decide from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, ask the person in one plain sentence when you finish, naming the file and line, never the string; if you already know it is one, take it out. The same goes for any other such string you write in this turn.",
      "changed repos/shop/CLAUDE.md: +- The board is aB3dE5fG7hJ9kL2mN4pQ6rS8",
      "changed repos/shop/CLAUDE.md: +",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with it again",
    reason: "A string that only looks random stays in the person's file, and Claude is told once a turn to judge it. Told already.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- The board is [removed]",
      "changed repos/shop/CLAUDE.md: +",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, two more",
    reason: "A string that only looks random stays in the person's file, and Claude is told once a turn to judge it. Told already in this turn.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 4): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- two more: [removed] and [removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- two more: 8c1f4e7a2b9d4063a5e8c7f19b2d6e40 and ab3de5fg7hj9kl2mn4pq6rs8",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, a guess beside a .env value",
    reason: "The .env value is still removed; the string beside it that only looks random stays.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. What matched: a value from .env and a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a guess beside a .env value: [removed] and [removed]",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. What matched: a value from .env. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a guess beside a .env value: 8c1f4e7a2b9d4063a5e8c7f19b2d6e408c1f4e7a and [removed]",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, one of them again",
    reason: "A string that only looks random stays in the person's file, and Claude is told once a turn to judge it. Told already.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 8): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- one of them again: [removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- one of them again: 8c1f4e7a2b9d4063a5e8c7f19b2d6e40",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: sutarta remember --kind hold --text Leave board aB3dE5fG7hJ9kL2mN4pQ6rS8 alone --who me --why none --until the launch --paths src/app.js",
    reason: "Refused as before; Claude is told it was only a guess, so it can ask or word the rule without it.",
    gone: [
      "err: sutarta remember: the text holds what looks like a secret (a password, key or token). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
    new: [
      "err: sutarta remember: the text holds only a random-looking string: a guess, it may not be a secret. Memories never hold one, because a shared rule reaches other people. Run this again with the string left out (name what it stands for instead, e.g. \"the staging board\"). If the rule needs it, ask the person what it is and where it should be kept. Say in one line what was saved and what wasn't.",
    ],
  },
  {
    scenario: "a string that only looks random, with nobody there", step: "shop: the sweep, a random string",
    reason: "A string that only looks random stays in the person's file, and Claude is told once a turn to judge it. With nobody there it names the file and line in its final message.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 2): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a random string: [removed]",
    ],
    new: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 2), and left there. Decide from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, name the file and line in your final message, never the string: nobody can be asked from here; if you already know it is one, take it out. The same goes for any other such string you write in this turn.",
      "changed repos/shop/CLAUDE.md: +- a random string: aB3dE5fG7hJ9kL2mN4pQ6rS8",
    ],
  },
];
