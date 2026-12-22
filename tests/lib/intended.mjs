// What this checkout does differently from v0.3.5 in the differential test, line for line, and why.
// Each entry names one step of one case in tests/lib/corpus.mjs. A difference not listed here fails,
// and so does a listed one that no longer happens.
const ASKED = 'A command that takes a protection away (core/approval.js) waits for the person, and runs as before once they approve it.';
const AGAIN = 'A reminder that went along with the question is not counted as given, since the call may be declined: it can come up once more.';
const ALONE = 'A command that takes a protection away runs on its own, so that a yes approves it and nothing else in the line.';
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
      "permissionDecisionReason: sutarta: this installs a git hook that checks each commit, in <world>/repos/shop. It runs only if a person approves it here, or runs it in their own terminal.",
      "command: SUTARTA_TOKEN=<token> sutarta hook 'install'",
    ],
  },
  {
    scenario: "the commands that take a protection away", step: "shop: sutarta hook remove", reason: ASKED,
    new: [
      "permissionDecision: ask",
      "permissionDecisionReason: sutarta: this removes the git hook that checks each commit, in <world>/repos/shop. It runs only if a person approves it here, or runs it in their own terminal.",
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
      "permissionDecisionReason: sutarta: this removes a shared space: team. Its rules move out of the folder <world>/spaces/team, so everyone who uses that folder loses them. It runs only if a person approves it here, or runs it after ! in this session.",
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
      "permissionDecisionReason: sutarta: this installs a git hook that checks each commit, in <world>/repos/shop. It runs only if a person approves it here, or runs it in their own terminal.",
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
    scenario: "an end or a move in a longer command", step: "shop: a variable for something else", reason: ALONE,
    new: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: nothing in this call ran. A command in it ends a rule: that needs the person's approval, and runs on its own. Split the line, in its order:",
      "permissionDecisionReason: 1. What stands before it, if anything, in its own call.",
      "permissionDecisionReason: 2. Only if the line would then go on to it (after && that means it worked), and in the same folder: run only this, as a call of its own. The person then gets a prompt to approve it, so don't ask them first:",
      "permissionDecisionReason: sutarta end <kept2> --why 'not needed'",
      "permissionDecisionReason: 3. What comes after it, on the same terms.",
    ],
  },
  {
    scenario: "an end or a move in a longer command", step: "shop: its exit code", reason: ALONE,
    new: [
      "permissionDecision: deny",
      "permissionDecisionReason: sutarta: nothing in this call ran. A command in it ends a rule: that needs the person's approval, and runs on its own. Split the line, in its order:",
      "permissionDecisionReason: 1. What stands before it, if anything, in its own call.",
      "permissionDecisionReason: 2. Only if the line would then go on to it (after && that means it worked), and in the same folder: run only this, as a call of its own. The person then gets a prompt to approve it, so don't ask them first:",
      "permissionDecisionReason: sutarta end <kept2> --why done",
      "permissionDecisionReason: 3. What comes after it, on the same terms.",
    ],
  },
];
