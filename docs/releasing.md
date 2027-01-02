# Releasing

**When to bump.** Only when what users run changes: `core/`, `adapters/` (hooks, the skill), `scripts/` (except the release tooling) or the plugin manifests. A fix is a patch (0.2.10 → 0.2.11), a feature a minor version (0.2.10 → 0.3.0). Docs, README, tests and CI changes ship without a bump. 1.0.0 is the owner's call.

**With every user-facing change**, add a line under `## [Unreleased]` in [CHANGELOG.md](../CHANGELOG.md), under `### Added`, `### Changed` or `### Fixed`: what changed for someone using the plugin, in plain words. CI prints a notice when runtime files change ("runtime changed: add an Unreleased entry; release when ready") and fails if Unreleased is empty.

**Before a release:** README reviewed and updated for user-visible changes, including screenshots that no longer match.

**The README is the front page.** It says what sutarta does, how to install it and what someone must know before using it, in short sentences and pictures. One section per agent; what is the same for all of them stands outside those sections. Limits a user would run into stay, in one sentence. Everything else goes elsewhere: details into the [reference](reference.md), what was tested and what is untried into [docs/design](design/) and [docs/proof](proof/). A new feature changes a line there before it adds one.

**To release**, from an up-to-date `main` whose CI is green:

```
scripts/release patch --dry-run   # shows the new version and the notes, changes nothing
scripts/release patch             # or minor
```

It writes the version into `.claude-plugin/plugin.json`, `.claude-plugin/marketplace.json`, `.codex-plugin/plugin.json` and `package.json`, moves Unreleased under the new version with today's date, commits "Release vX.Y.Z", tags `vX.Y.Z`, pushes both and creates the GitHub Release with that CHANGELOG section as its text and `pass-on-rules.zip` attached (the skill in `orchestrator/pass-on-rules/`). It refuses a dirty tree, an empty Unreleased, a `main` that differs from `origin/main`, and CI that isn't green on HEAD. A major version needs `--owner-approved`.

**CI guards** (`.github/workflows/release-checks.yml`, no model calls): the version is the same in every file; a runtime change has an Unreleased line (or is a new version with its CHANGELOG section); a pushed tag matches the manifests.

**After a release,** point `BASELINE` in `tests/lib/differential.mjs` at the new tag and empty the list in `tests/lib/intended.mjs`: those differences are released now. Add the tag to `SHARES` in `tests/contract/set-back.test.mjs`, which checks that an install still on that release shares its rules with a newer one.

**Contributions** come as pull requests (main requires them; admins bypass): [what one needs](../CONTRIBUTING.md#a-pull-request). The maintainer releases.

**Updating an install** (and testing an update): never uninstall, which deletes the data folder with the holds, blocks and notes. In a terminal:

```
claude plugin marketplace update sutarta
claude plugin update sutarta@sutarta
```

then restart Claude Code. In Codex:

```
codex plugin marketplace upgrade sutarta
```

then start `codex` and approve the hooks again: Codex asks after every change to a plugin, and until then refuses commands (going by its source; not yet tried).
