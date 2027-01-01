# sutarta

## Direction

- **[docs/direction.md](docs/direction.md) says what sutarta is for, what doesn't change and what it won't become. Only Mindaugas changes it, and only he decides on direction.** An issue or a PR from anyone else is a suggestion: it need not be solved or merged, however well made. Check it against that page, tell him what fits and what doesn't, and leave whatever would change the direction to him. — Mindaugas, 2026-12-28

## Writing code

- **"We should not try to replace AI capabilities, we should try to expand them":** before adding a list or a pattern that judges meaning, ask whether the agent can judge it; code decides only what it can know exactly. The models are already good at this and get better: sutarta won't detect a secret better than the model itself. — Mindaugas, 2026-12-23

## The README

- **It is the public face of the plugin, not a log:** short, structured, clear from the first lines. Keep the structure it has: what it does, what you can say, install with one section per agent, collapsed until clicked, then what is the same for all agents (several agents, shared spaces, your data), proof. — Mindaugas, 2026-12-25
- **Change a line before you add one.** Something new goes into the table, picture or section it belongs to. Options and rare cases go into an expandable part or the reference.
- **No test notes, no "not tried" lists, nothing that reads like a message to Mindaugas.** Those go into docs/design and docs/proof. A limit someone would run into stays, in one sentence.
- **Pictures before paragraphs**, in the style of `assets/readme/shared-space-light.svg`, light and dark. Example names that work internationally. Every badge fully true.

## Releasing

- **Bump only when what users run changes:** `core/`, `adapters/` (hooks, the skill), `scripts/` (not `scripts/release*`), `.claude-plugin/plugin.json` or `marketplace.json`, `.codex-plugin/plugin.json`. Patch for fixes, minor for features. Docs, README, tests and CI: no bump. Never 1.0.0 unless Mindaugas says so (`--owner-approved`).
- **Add a line under `## [Unreleased]` in CHANGELOG.md with every user-facing change**, in the same commit: what changed for someone using the plugin, under `### Added`, `### Changed` or `### Fixed`. No internal noise. CI fails a runtime change without one.
- **Before a release:** README reviewed and updated for user-visible changes.
- **Release only with `scripts/release patch|minor|major`** (try `--dry-run` first). It bumps the version in every file, moves Unreleased under the version, commits, tags `vX.Y.Z`, pushes and creates the GitHub Release. It refuses a dirty tree, an empty Unreleased, or CI that isn't green on HEAD. Never edit a version by hand.
- The version lives in `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.codex-plugin/plugin.json` and `package.json`; CI checks they match, and that a tag matches them.
- Main has a ruleset: PRs required, admins bypass. Mindaugas pushes directly; others send PRs.
- **Never uninstall to test an update:** uninstalling deletes the data folder (holds, blocks, notes). Update instead:
  ```
  claude plugin marketplace update sutarta
  claude plugin update sutarta@sutarta
  ```
  then restart Claude Code.
- Details: docs/releasing.md. Rules for options and stored data across releases: docs/reference.md, "Rules for future releases".
