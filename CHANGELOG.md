# Changelog

What changed for someone using the plugin. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/): a patch for fixes, a minor version for features.

## [Unreleased]

### Changed

- Claude Code asks you to approve the exact command before a rule is ended, moved or declined, before sharing or usage stats change, and before the commit hook is installed or removed. Each approval works once.
- Claude can change rules only in a turn you typed; without a session, changes need a terminal. Listing, reports and the pre-commit check still work in scripts, and a `!` command you type still counts as your instruction.
- The end-of-turn question asks for one short line, never for the answer again, and comes less often: not for a turn that changed nothing and only set terms for the task; once per message; a remark skipped twice, or skipped as already recorded, is left alone in the same words; after two skips with nothing saved, only a repeat or clear rule wording is asked. `sutarta stats` shows what raised each ask.
- Secrets are also read from `.env` files that are links and from the repo's other worktrees. What is already stored is never rewritten (what you are shown still has the value removed), and moving a rule is refused when that would rewrite it. A value in `.env` no longer changes what a rule stops.

### Fixed

- Quoting or escaping part of a command no longer gets past the settings guard, and mentioning sutarta commands in a commit message or a quoted argument no longer trips it.
- Rules kept for another agent stay private, also when looked up by id.
- Only your saved setting turns usage stats on, and starting a session or viewing a report no longer deletes counts (`sutarta stats off` does).
- A failed command is less often taken for a lesson: what worked next has to be for the same thing. Two subcommands of one tool (`docker compose build`, then `ps`) can still pass for it.
- A complaint about having to repeat a rule ("I've asked for this already") is no longer stored as its reason.
- "Saved" after the question counts only rules counted as saved; a note in Claude's own memory or an ended rule is shown as handled without a new rule.
- When the plugin's version has changed since the session started (an update or first install, then `/reload-plugins`), you are told to restart Claude Code. A reload of the same version says nothing.
- What a command reads and writes through `<` and `>` counts: `node < format.js` no longer passes for a required `node < lint.js`, and a step that only writes a file is part of a lesson again.
- A reason that gives a cause is kept even when it starts like a complaint ("repeated request IDs cause duplicate payments").
- Moving a rule of your own removes only that rule's file, whatever its metadata says.
- An expired hold in a shared space ends that hold, not another space's memory with the same id.
- A required command still counts as run when a word of it is also a value in `.env`.
- `node gen.js 2> schema.json` no longer passes for a required `node gen.js > schema.json`.

## [0.3.0] - 2026-12-16

### Added

- Say "cover all our repos in acme" and Claude adds `github.com/acme/*` to the shared space with `sutarta shared cover`, after saying back what that shares and with whom. It runs only for an owner you named yourself; a repo listed on its own keeps its entry.
- Each repo in a shared space gets a one-line description, written by Claude from its README or package description with `sutarta shared about` when the repo is connected or first seen through a pattern. At most 80 characters, checked for secrets, and never over a line someone already wrote.

### Fixed

- The `repos.json` example in the reference used `github.com/acme/*-api`, a pattern that never matched; it now shows a pattern for a whole owner.

## [0.2.11] - 2026-12-16

### Fixed

- The end-of-turn "save or skip" question no longer shows as "Stop hook reported a problem" with the whole instruction in it. It now shows as a short note from the hook (2–3 lines); the guidance on what to save moved into the remember skill.
- sutarta's own commands, and any turn that set up or connected a shared space, no longer trigger the "a command failed, then worked: a lesson?" question.

## [0.2.10] - 2026-12-16

### Changed

- The README is rewritten for a quick read; benchmark detail moved to `docs/proof`. No change to the plugin itself.

## [0.2.9] - 2026-12-15

### Added

- **Keep usage stats** option, off by default. With it on, `sutarta stats` (now with `--all` and `--since 7d`) and the new `sutarta report` show what sutarta did, counted on your machine only. Turning it off deletes what was kept.
- Repeats: a message saying you had said it before ("I told you", "as I said") is counted, first in the stats.

### Changed

- The rules index moved out of the repo into the data folder: sutarta writes nothing into a repo but the rule lines in `CLAUDE.md` or `.claude/rules/`.
- Counters from 0.2.8 are deleted at the next session start unless usage stats are turned on.

### Fixed

- "Commit check" in plain words installs the git hook; a repo without a remote is named by its folder.
- The background check no longer walks the repo for `.env` files on each message.

## [0.2.8] - 2026-12-15

### Added

- Save or skip: a rule said in passing has to be saved or skipped, in one line, before the turn ends. A small background check (Claude Haiku) spots them; skipped and said again, it is asked again.
- `sutarta check` and a git pre-commit hook (installed only when you ask) that stop a commit breaking a hold or a block.
- `sutarta why <path>`: every rule about a file or folder, with who and why.
- `sutarta stats`: what sutarta did in a project.
- Strict blocks: a command said outright to be off limits is stopped from the first time.
- A rule that never comes up is mentioned once after 20 sessions (option); lines you took out are asked about once.

### Changed

- Only messages you type teach it: a background agent's report or another session's message doesn't.

## [0.2.7] - 2026-12-14

### Fixed

- Blocks also reach another package of the same repo.
- A `sutarta` command with quoted text no longer needs a permission prompt.

## [0.2.6] - 2026-12-14

### Fixed

- A moment rule kept in a shared space now comes up on every machine.
- A `--who` with no name, or an option given without a value, is refused instead of kept wrong.
- A convention placed on a bare date names who placed it and when.
- A decline gets back to the repo it was said in, and one malformed decline no longer hides the others.

## [0.2.5] - 2026-12-14

### Changed

- Only the `shared_space` option is read; the pre-release `shared_memory` name is gone.

## [0.2.4] - 2026-12-14

### Changed

- A shell command naming Claude Code's settings file may only read it.
- A refused command line says that its other parts didn't run either.
- A block holds inside subshells; conventions waiting for a repo are placed without asking.

## [0.2.3] - 2026-12-13

### Added

- `sutarta shared use <folder or URL>`: set a shared space by naming it to Claude. Only a place written in your own messages is accepted; a URL holding a password is refused.

### Changed

- No greeting in a session without a person at it.

## [0.2.2] - 2026-12-11

### Added

- Options **Share rules with your other repos?** and **Remind Claude to record rules at end of turn**, as rows in `/config`.
- One line from Claude in the first session after the install.
- A git shared space you saved in the options needs no other yes.

### Changed

- "Shared memory" is now called a shared space.

## [0.2.1] - 2026-12-11

### Fixed

- A session started in the home folder treats `~/.claude` as Claude Code's profile, not as the project's files.
- Lifting a block from a command line that could hide who asked waits for the person.

## [0.2.0] - 2026-12-11

### Added

- Holds that end by themselves, blocks on commands, decisions and conventions with who, when and why, rules for a task or a moment, and lessons from failures.
- Shared spaces: one set of rules across repos and teammates, in a folder or a git repo.
- Rules apply in the repo a file or command reaches, also from a parent repo or a submodule.
- Secrets are never stored, and one Claude writes into an instruction file is removed.

[Unreleased]: https://github.com/butaminas/sutarta/compare/v0.3.0...HEAD
[0.3.0]: https://github.com/butaminas/sutarta/compare/v0.2.11...v0.3.0
[0.2.11]: https://github.com/butaminas/sutarta/compare/v0.2.10...v0.2.11
[0.2.10]: https://github.com/butaminas/sutarta/compare/v0.2.9...v0.2.10
[0.2.9]: https://github.com/butaminas/sutarta/compare/v0.2.8...v0.2.9
[0.2.8]: https://github.com/butaminas/sutarta/compare/v0.2.7...v0.2.8
[0.2.7]: https://github.com/butaminas/sutarta/compare/v0.2.6...v0.2.7
[0.2.6]: https://github.com/butaminas/sutarta/compare/v0.2.5...v0.2.6
[0.2.5]: https://github.com/butaminas/sutarta/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/butaminas/sutarta/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/butaminas/sutarta/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/butaminas/sutarta/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/butaminas/sutarta/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/butaminas/sutarta/releases/tag/v0.2.0
