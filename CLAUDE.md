# sutarta

## Releasing

- **Bump only when what users run changes:** `core/`, `adapters/` (hooks, the skill), `scripts/` (not `scripts/release*`), `.claude-plugin/plugin.json` or `marketplace.json`. Patch for fixes, minor for features. Docs, README, tests and CI: no bump. Never 1.0.0 unless Mindaugas says so (`--owner-approved`).
- **Add a line under `## [Unreleased]` in CHANGELOG.md with every user-facing change**, in the same commit: what changed for someone using the plugin, under `### Added`, `### Changed` or `### Fixed`. No internal noise. CI fails a runtime change without one.
- **Before a release:** README reviewed and updated for user-visible changes.
- 0.3.1 is UX-only fixes; the secret-superset and ID fixes ship in 0.3.2 (`release-0.3.1`, with `release-0.3.1-small` merged in). Delete `conditional-rules` after 0.3.2 is released — Mindaugas Kristutis, 2026-12-20: 0.3.1 is narrowed to UX-only fixes
- **Release only with `scripts/release patch|minor|major`** (try `--dry-run` first). It bumps the version in every file, moves Unreleased under the version, commits, tags `vX.Y.Z`, pushes and creates the GitHub Release. It refuses a dirty tree, an empty Unreleased, or CI that isn't green on HEAD. Never edit a version by hand.
- The version lives in `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json` and `package.json`; CI checks they match, and that a tag matches them.
- Main has a ruleset: PRs required, admins bypass. Mindaugas pushes directly; others send PRs.
- **Never uninstall to test an update:** uninstalling deletes the data folder (holds, blocks, notes). Update instead:
  ```
  claude plugin marketplace update sutarta
  claude plugin update sutarta@sutarta
  ```
  then restart Claude Code.
- Details: docs/releasing.md. Rules for options and stored data across releases: docs/reference.md, "Rules for future releases".
- A conditional rule (--files on a moment or task rule) is skipped only when sutarta is certain the condition is false; whenever it cannot be sure, the rule applies — Mindaugas Kristutis, 2026-12-19: stop chasing edge cases
- Main's behaviour is the default: new behaviour is opt-in or strictly additive, the secret set is a superset of main's, and stored text is never rewritten (refuse instead) — Mindaugas Kristutis, 2026-12-20: there are 8 new regressions
- Redaction applies to text that is shown or sent, never to the paths, patterns or conditions a rule is enforced by; a session record is cleaned on disk and keeps a keyed hash where a check has to match exactly — Mindaugas Kristutis, 2026-12-20: redaction must never change what a rule does
- Stay inside the repo and /tmp. Don't read Claude's own data folders — Mindaugas Kristutis, 2026-12-20

## Lessons

- A nudge to the agent never asks it to repeat its answer, only for one short line — learned when the headless save-or-skip question made a read-only turn print its whole answer twice, 2026-12-18: in `claude -p` only the last message is shown, so a repeat doubles the output (`decideLine`, `core/session.js`).
- Whether a turn changed files is read from the working tree (`treeKey`), not from `afterTool` — learned when a test never saw its Edit reach the hook, 2026-12-18: `adapters/claude-code/run.sh` skips Node for Edit, Write and read-only shell calls.
- A background judge can answer after Stop began, so a message must never be asked about as its own "earlier message" (`remarkId`) — learned when the same remark was asked twice in one nudge, 2026-12-18: the judge kept it as a draft while Stop was asking.
- A hold `--until` that says merge must name a branch git can check, so a test that records one creates the branch first — learned when four tests recorded "until the redesign branch is merged" on a repo with no such branch, 2026-12-18: such a hold is now refused.
- Write a script that mentions `sutarta end` to a file before running it — learned when a shell heredoc with that text and a backtick was refused by the plugin's own guard, 2026-12-18: the guard cannot tell a patch from a command that lifts a block.
- The repo is public, so branch names, PR titles and bodies, commit messages and docs never mention internal context (competitions, clients, people's workplaces) — Mindaugas Kristutis, 2026-12-20
