// What this checkout does differently from v0.3.2 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
const ASKED = 'A command that takes a protection away (core/approval.js) waits for the person, and runs as before once they approve it.';
const AGAIN = 'A reminder that went along with the question is not counted as given, since the call may be declined: it can come up once more.';
export const INTENDED = [
  {
    scenario: "one repo, its kept rules", step: "shop: sutarta end <id> --why The redesign shipped", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"Leave billing alone during the redesign\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'The redesign shipped'",
    ],
  },
  {
    scenario: "common .env values in another repo", step: "shop: sutarta end <id> --why the review is done", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The admin screens in production wait for the review\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept3>' '--why' 'the review is done'",
    ],
  },
  {
    scenario: "spaces named me and team", step: "shop: sutarta place --from cccccccc --decline Not that wording here", reason: ASKED,
    gone: [
      "permissionDecision: allow",
      "permissionDecisionReason: sutarta: recording command",
    ],
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this drops a rule agreed for this repo: convention \"The me wording for errors\" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta place '--from' '20261201-cccccccc' '--decline' 'Not that wording here'",
    ],
  },
  {
    scenario: "spaces named me and team", step: "shop: sutarta end dddddddd --why the hold can go", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The me hold\" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '20261201-dddddddd' '--why' 'the hold can go'",
    ],
  },
  {
    scenario: "spaces named me and team", step: "shop: sutarta move dddddddd --to me", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this takes a rule out of the shared space: hold \"The me hold\" (Ana, 2026-12-01). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta move '20261201-dddddddd' '--to' 'me'",
    ],
  },
  {
    scenario: "conventions 0.3.0 left pending", step: "web: sutarta place --from <id> --decline this repo keeps admin", reason: ASKED,
    gone: [
      "permissionDecision: allow",
      "permissionDecisionReason: sutarta: recording command",
    ],
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this drops a rule agreed for this repo: decision \"The admin role is called owner\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta place '--from' '<kept2>' '--decline' 'this repo keeps admin'",
    ],
  },
  {
    scenario: "a rule 0.3.0 split over two spaces", step: "shop: sutarta end <id> --why The new design is in", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The header waits for the new design\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept2>' '--why' 'The new design is in'",
    ],
  },
  {
    scenario: "moving rules", step: "shop: sutarta move <id> --to me (the docs hold)", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this takes a rule out of the shared space: hold \"The docs folder waits\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta move '<kept2>' '--to' 'me'",
    ],
  },
  {
    scenario: "moving rules", step: "shop: sutarta move <id> --to me (the uuid rule)", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this takes a rule out of the shared space. It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta move '<kept3>' '--to' 'me'",
    ],
  },
  {
    scenario: "a rule ended, then a command that works another way", step: "shop: sutarta end <id> --why it is done", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The header waits\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'it is done'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta stats off", reason: ASKED,
    gone: [
      "permissionDecision: allow",
      "permissionDecisionReason: sutarta: recording command",
    ],
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this turns usage stats off and deletes the counts kept so far. It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta stats 'off'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta hook install", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this installs a git hook that checks each commit. It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta hook 'install'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta hook remove", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this removes the git hook that checks each commit. It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta hook 'remove'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta end <id> --why the docs hold is over (the hold)", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The docs folder waits\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'the docs hold is over'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta end <id> --why they asked (the block)", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: block \"No force push\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept2>' '--why' 'they asked'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta place --from <id> --decline no JSON errors here", reason: ASKED,
    gone: [
      "permissionDecision: allow",
      "permissionDecisionReason: sutarta: recording command",
    ],
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this drops a rule agreed for this repo: convention \"Errors are JSON\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta place '--from' '<kept3>' '--decline' 'no JSON errors here'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta shared remove team", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this removes a shared space from this machine. It runs only if a person approves it here, or runs it after ! in this session.",
      "command: SUTARTA_TOKEN=<token> sutarta shared 'remove' 'team'",
    ],
  },
  {
    scenario: "a rule ended in answer to the question", step: "shop: sutarta end <id> --why the header is free to change", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The header waits\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'the header is free to change'",
    ],
  },
  {
    scenario: "a .env in another worktree, and one that is a link", step: "shop: sutarta end <id> --why the screens are free", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"Leave the ledger screens to Marlowe\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept1>' '--why' 'the screens are free'",
    ],
  },
  {
    scenario: "rules about the commands that ask", step: "shop: sutarta hook install", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this installs a git hook that checks each commit. It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta hook 'install'",
    ],
  },
  {
    scenario: "rules about the commands that ask", step: "shop: sutarta end <id> --why docs/header.md approved", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this ends a rule: hold \"The screens wait\" (Dev One, today (<today>)). It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta end '<kept2>' '--why' 'docs/header.md approved'",
    ],
  },
  {
    scenario: "rules about the commands that ask", step: "shop: wc -l docs/header.md", reason: AGAIN,
    new: [
      "additionalContext: sutarta: this command works where the project has folder rules. Claude Code loads them only when a file there is opened with Read, so here they are. Follow them for this work:",
      "additionalContext: From .claude/rules/docs.md (for docs/**):",
      "additionalContext: - Docs are in plain English.",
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
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a webhook link",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 7): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 9): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, a signed file",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 8): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 10): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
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
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 12): it was added during this turn. What matched: a value given as a password or key and a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
  },
  {
    scenario: "links to pages, and links that let someone in", step: "shop: the sweep, an unknown host",
    reason: "The notice says what kind of match was removed, never the value.",
    gone: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 11): it was added during this turn. If that line was yours, put the value back in the file (or in .env) yourself.",
    ],
    new: [
      "systemMessage: sutarta: replaced a secret with [removed] in CLAUDE.md (line 13): it was added during this turn. What matched: only a random-looking string (a guess: it may not be a secret). If that line was yours, put the value back in the file (or in .env) yourself.",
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
];
