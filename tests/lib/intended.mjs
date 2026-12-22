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
  {
    scenario: "links to pages, and links that let someone in", step: "shop: write CLAUDE.md with a page link",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead. If it is not a secret (a hash, an id), make the same edit again and it will go through.",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- The plan is at https://claude.ai/artifact/3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2",
      "changed repos/shop/CLAUDE.md: +",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the artifact page",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 2): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- the artifact page: https://claude.[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- the artifact page: https://claude.ai/artifact/3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the commit page",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- the commit page: https://github.[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- the commit page: https://github.com/acme/shop/commit/4e1b7c90d2a35f68b1c4e7092d6a8f3b5c7e1d04",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the plan page",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 4): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- the plan page: https://www.notion.[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- the plan page: https://www.notion.so/acme/Launch-plan-8c1f4e7a2b9d4063a5e8c7f19b2d6e40",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the document page",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 5): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- the document page: https://docs.google.[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- the document page: https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, the design page",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 6): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- the design page: https://www.figma.[removed]",
    ],
    new: [
      "changed repos/shop/CLAUDE.md: +- the design page: https://www.figma.com/design/aB3dE5fG7hJ9kL2mN4pQ6r/Checkout",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: write CLAUDE.md with a webhook link",
    reason: "What stands around the string says it is a secret: refused every time, as it would be taken out after the write.",
    gone: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead. If it is not a secret (a hash, an id), make the same edit again and it will go through.",
    ],
    new: [
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a webhook link",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 9): it was added during this turn. What matched: a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a signed file",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 8): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. What matched: a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a password in a link",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 9): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 11): it was added during this turn. What matched: a known key or password format. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a page with more",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. What matched: a value given as a password or key and a link that lets someone in (a webhook, an invite, a signed file). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, an unknown host",
    reason: "Asked when unsure: a string that only looks random stays in the file, and Claude asks the person once.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 11): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- an unknown host: https://unknown.example.[removed]",
    ],
    new: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 13). It may be a secret or only an id, so it is still there. If it is plainly public (a page link, a commit), leave it without a word. If not, when you finish, ask the person in one plain sentence whether it is a secret (one question for all from this turn), naming the file and line, never the string. If yes, take it out; if no, leave it. This is asked once.",
      "changed repos/shop/CLAUDE.md: +- an unknown host: https://unknown.example.com/x/3f2a9c14-7b6e-4d21-9a53-c08e71d4b6f2",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a .env value",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 14): it was added during this turn. What matched: a value from .env. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: sutarta remember --kind hold --text Follow https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit --who me --why none --until the launch --paths src/app.js",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    gone: [
      "status: 3",
      "err: sutarta remember: the text holds what looks like a secret (a password, key or token). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.",
    ],
    new: [
      "status: 0",
      "out: Recorded hold <new1> (you, today (<today>)). I can't tell when \"the launch\" is over, so it stays until: sutarta end <new1> --why '…'. It is kept by the plugin and comes up by itself; don't also write it to CLAUDE.md, a rule file or auto memory.",
      "created data/projects/<store>/memories/<new1>.md: ---",
      "created data/projects/<store>/memories/<new1>.md: format: 1",
      "created data/projects/<store>/memories/<new1>.md: id: \"<new1>\"",
      "created data/projects/<store>/memories/<new1>.md: status: \"active\"",
      "created data/projects/<store>/memories/<new1>.md: audience: \"me\"",
      "created data/projects/<store>/memories/<new1>.md: recorded_at: \"<time>\"",
      "created data/projects/<store>/memories/<new1>.md: kind: \"hold\"",
      "created data/projects/<store>/memories/<new1>.md: decided_by: [\"Dev One\"]",
      "created data/projects/<store>/memories/<new1>.md: said_at: \"<today>\"",
      "created data/projects/<store>/memories/<new1>.md: recorded_by: \"Dev One\"",
      "created data/projects/<store>/memories/<new1>.md: why: null",
      "created data/projects/<store>/memories/<new1>.md: paths: [\"src/app.js\"]",
      "created data/projects/<store>/memories/<new1>.md: until: \"the launch\"",
      "created data/projects/<store>/memories/<new1>.md: host: \"claude-code\"",
      "created data/projects/<store>/memories/<new1>.md: ---",
      "created data/projects/<store>/memories/<new1>.md: Follow https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: sutarta list",
    reason: "The id of a page or document in an ordinary link is no secret, so the link is kept.",
    new: [
      "out: <new1>  hold  you, today (<today>) covers src/app.js; until: the launch (ends only with sutarta end)",
      "out:   Follow https://docs.google.com/document/d/1aB3dE5fG7hJ9kL2mN4pQ6rS8tU0vW1xY3zA5bC7dE9f/edit",
    ],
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
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with a random string",
    reason: "Asked when unsure: a string that only looks random stays in the file, and Claude asks the person once. No refusal before it.",
    gone: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: the new text holds what looks like a secret (a key, token or .env value), so nothing was written to CLAUDE.md. Write it again without the value; name the variable instead. If it is not a secret (a hash, an id), make the same edit again and it will go through.",
    ],
    new: [
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 3). It may be a secret or only an id, so it is still there. If it is plainly public (a page link, a commit), leave it without a word. If not, when you finish, ask the person in one plain sentence whether it is a secret (one question for all from this turn), naming the file and line, never the string. If yes, take it out; if no, leave it. This is asked once.",
      "changed repos/shop/CLAUDE.md: +- The board is aB3dE5fG7hJ9kL2mN4pQ6rS8",
      "changed repos/shop/CLAUDE.md: +",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: write CLAUDE.md with it again",
    reason: "Already in the file and asked about: nothing changes and nothing is said.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- The board is [removed]",
      "changed repos/shop/CLAUDE.md: +",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, two more",
    reason: "Asked when unsure: a string that only looks random stays in the file, and Claude asks the person once. Two strings, one question.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 4): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- two more: [removed] and [removed]",
    ],
    new: [
      "additionalContext: sutarta: random-looking strings were added in CLAUDE.md (line 4). They may be secrets or only ids, so they are still there. Leave the ones that are plainly public (a page link, a commit) without a word. For the rest, when you finish, ask the person in one plain sentence whether any is a secret: one question for all from this turn, naming the file and lines, never the strings. Take out what they say is one; leave the rest. This is asked once.",
      "changed repos/shop/CLAUDE.md: +- two more: 8c1f4e7a2b9d4063a5e8c7f19b2d6e40 and ab3de5fg7hj9kl2mn4pq6rs8",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, one in words",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 5): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 5): it was added during this turn. What matched: a value given as a password or key. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, a header",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 6): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 6): it was added during this turn. What matched: a known key or password format. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, a guess beside a .env value",
    reason: "The .env value is still removed; the string beside it that only looks random is asked about.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a guess beside a .env value: [removed] and [removed]",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. What matched: a value from .env. If that line was yours, put the value back in the file (or in .env) yourself.",
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 7). It may be a secret or only an id, so it is still there. If it is plainly public (a page link, a commit), leave it without a word. If not, when you finish, ask the person in one plain sentence whether it is a secret (one question for all from this turn), naming the file and line, never the string. If yes, take it out; if no, leave it. This is asked once.",
      "changed repos/shop/CLAUDE.md: +- a guess beside a .env value: 8c1f4e7a2b9d4063a5e8c7f19b2d6e408c1f4e7a and [removed]",
    ],
  },
  {
    scenario: "strings that only look random, beside certain ones", step: "shop: the sweep, one of them again",
    reason: "Asked about in the turn before: left, and not asked again.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 8): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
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
    reason: "Nobody to ask: the file is left and Claude is told to report it.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 2): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
      "changed repos/shop/CLAUDE.md: +- a random string: [removed]",
    ],
    new: [
      "systemMessage: sutarta: left a random-looking string in CLAUDE.md (line 2): it may be a secret, and nothing was removed. If so, take it out.",
      "additionalContext: sutarta: a random-looking string was added in CLAUDE.md (line 2). It may be a secret, and nobody can be asked from here: leave the file as it is, and name the file and line in your final message, never the string.",
      "changed repos/shop/CLAUDE.md: +- a random string: aB3dE5fG7hJ9kL2mN4pQ6rS8",
    ],
  },
  {
    scenario: "a string that only looks random, with nobody there", step: "shop: the sweep, a known key",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 3): it was added during this turn. What matched: a known key or password format. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
];
