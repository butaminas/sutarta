# Changelog

What changed for someone using the plugin. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/): a patch for fixes, a minor version for features.

## [Unreleased]

### Added

- A hold can end with a git tag: "don't touch the footer until we tag v2.0.0" ends by itself once `v2.0.0` exists. `--until` reads as a tag only when the whole of it is "until/after <tag> is tagged/released/exists" or "when <tag> is tagged"; anything else ("QA approves the v2.0.0 release") is ended by you. `sutarta list` says so. When no repo the rule applies in could see the tag or branch, sutarta says the rule stays until you end it.
- A new setting, `shared_delivery`, off by default (`/plugin` → sutarta → Configure options, or `SUTARTA_SHARED_DELIVERY=on`). On: a decision or convention for several repos ("save this in the shared space", "for all repos") is one rule in the shared space, given to Claude in every repo it covers: at session start, after a compaction, in helper agents and at the first call into that repo. Nothing is written into any repo's `CLAUDE.md`. Teammates need this version and the setting to get rules recorded this way. Off: each repo places it in its own instruction files, as in 0.3.0.
- A moment or task rule can apply only to changes that touch certain files (`--files`): "before a commit that touches `db/migrations/`, run the linter" no longer stops a commit that takes none of them, whatever else is changed. At a push, the files that count are those in the commits it sends to the branch it names, not uncommitted ones. A task rule looks at the whole change: the branch's commits and what is not committed yet, or on the default branch everything since the last tag. `sutarta list` shows the files. When sutarta can't be sure (`git add -f`, a new branch on the remote, a command it can't read), the rule applies.

### Changed

- `sutarta move` and `sutarta place --from` refuse a rule that holds a value now known to be secret, and leave it as it is. Before, the value was cut out of the copy and the original was ended.
- When an id names two rules (your own and a shared one, or one in each of two shared spaces), `sutarta end`, `move` and `place --from` (declining too) change neither and list both; `--in me` or `--in <space>` says which. Before, one was taken without saying, and the other could be ended or deleted with it.
- With `shared_delivery` on, the parts of a rule that 0.3.0 split over two shared spaces are no longer tied together: end each on its own. An end travels between parts only for rules recorded from this version on, so that a part moved to yourself on 0.3.0 can't end the shared one.
- With `shared_delivery` on, a rule from a shared space shows where it applies and, separately, where it was said (`sutarta list`, `sutarta why`, the rules index, and after saving).
- The end-of-turn question is asked less: a remark skipped twice, or skipped as already recorded, is left alone when said again in the same words (anything added or changed makes it a new remark); after two skips in a session with nothing recorded, only a repeat or clear rule wording is asked; the background check is told that instructions about work at hand are not rules. `sutarta stats` says what raised each ask and how many were skipped.
- A hold whose end says merge but names no branch git can check ("until the merge") is refused with how to fix it, instead of being kept with an end nobody could ever see.

### Fixed

- A step that ran before a commit still counts when a word of its command is a value in some repo's `.env`.
- A listing (`git tag`, `git tag --sort=…`, `git branch -a`) no longer uses up a task rule's reminder: the command that does the task still gets it.
- A hold or block keeps covering its paths when a word in them is a value in some repo's `.env`. Before, the word was cut out of a shared rule's path (`src/[removed]/**`) and nothing was stopped there. It is still left out of what is shown.

- Updating a rule (a second breach, a decline, an end) no longer writes `[removed]` over its stored words or paths because a word in them is a value in some `.env`. Such a rule keeps applying, and can be ended or declined.
- With `shared_delivery` on, a rule scoped to folders of other repos only (`--where api:src` with `--repos api,web`) is not given in a repo it names nothing in, and a line in a single folder's instruction file no longer stands for a rule about the whole project.
- With `shared_delivery` on, a convention whose text differs only in upper and lower case from a line you already have (`-P` and `-p`) is given, not taken as already there.
- `sutarta place --from` keeps the rule's saved reason word for word.
- A `--files` rule is no longer promised to end on a branch of a repo it doesn't apply in.
- Updating sutarta during a session no longer forgets which preconditions ran, which blocks already held a command back and which notes were told.
- A shared space named `me` is told apart from your own rules; `--in me` always means your own.
- Secrets are checked against the `.env` values of every repo and worktree sutarta knows on this machine (linked checkouts and `.env` links included), on everything it writes and before a message goes to the background check. Before, only the current folder's own plain files were checked, so a value from another repo or worktree could be kept or sent. Another repo's common defaults (`postgres`, `password`, `admin`, `root`, `changeme`, `localhost`, `true` and the like) are left alone, so your rules can name them; the folder you are in is read as 0.3.0 read it.
- Every `.env` file of a known repo is read, at any depth and in dot folders, with no limit on how many files or linked checkouts. If one can't be read, nothing new is saved until it can, the session says once which one, and rules already kept still apply.
- A secret already in a file or a commit no longer travels on: what sutarta prints, hands Claude or sends to the background check has it removed (a teammate's decline included), and a git shared space isn't pushed while any commit not sent yet holds one, hand-made commits included.
- Two rules whose files carry the same id are no longer taken for one: ending, expiring or declining one leaves the other in force, and a shared space you haven't accepted can't end your own rules.
- In a git shared space, sutarta commits only its own files; other changes you had staged in that clone are no longer committed and pushed with them.
- With `shared_delivery` on, a rule split over two shared spaces and ended where only one is read ends in the other too, at the next session start of a machine that reads both. A part whose text or folders are no longer the same stays in force and you are told, so an edited or copied file can't end another rule. Moving one part to yourself leaves the others in force.
- The `SUTARTA_TRACE` measuring log no longer records known `.env` values, including for the calls answered without Node.
- A hold whose own condition isn't met is no longer ended because a copy of its file says it is done.
- A `--files` rule also applies when the same command line first changes the index, HEAD, a branch or a file's mode, changes a tag, and at a push of work already tagged. A task rule's trigger command as written (`git push -v`, a bare `git tag`) is no longer taken for read-only.
- After `/reload-plugins` (the plugin loaded or updated during a session), you and Claude are told to restart Claude Code, instead of the `sutarta` command failing without a word.
- `sutarta stats` no longer counts a note in Claude's own memory, or an ended rule, as "saved" after an ask; those are shown as handled without a new rule.
- A complaint about having to repeat a rule ("I've asked for this already") is no longer stored as the rule's reason.
- A failed command is no longer taken for a lesson when what worked next had nothing to do with it (a file lookup or loop that failed, then `git add`).
- A task rule's command is held back once also when it takes no arguments (`gh pr ready`, `npm publish`), and when the rule was only mentioned at an earlier prompt. It is a reminder: it can't check that review comments were handled.
- A rule written only to Claude's own memory no longer counts as recorded: the save-or-skip question still asks for it.
- The session start says when more repos are linked than it lists (12).
- Turning usage stats off while the background judge is still answering no longer lets its last count bring the stats file back.
- The end-of-turn "save or skip" question asks for one short line and never to repeat the answer (in a headless run it asked for the whole answer again, doubling the output). It is no longer asked of a turn that changed nothing when the message only set terms for that task ("read-only, do not edit", a bare "never write X"), and one message is no longer asked about twice, the second time as "an earlier message".
- Quoting or escaping part of a command no longer bypasses the plugin settings guard. Claude Code asks before running an unclear settings command.
- You can mention sutarta commands in commit messages, here-documents and quoted arguments. Commands run by a nested shell still need to pass the guard.
- Claude must run sutarta plainly. Each change needs approval for that exact call, which expires after one use or when the turn ends. Reviewing a commit or editing documentation cannot authorize hook installation or deletion of usage stats.
- Rules kept for another agent stay private even when looked up by ID or when linked rules end. They also prevent removal of their shared space.
- Claude needs a verified current human turn to make changes. Without a session, changes require a terminal on both input and output. Read-only commands and the pre-commit check still work in scripts.
- A plain `! sutarta …` command you enter in Claude Code counts as your instruction even before it appears in the transcript. Claude cannot reuse that permission.
- Claude’s Bash calls cannot change sutarta’s session variables or run sutarta through a pretend terminal. Cancelling a tool call ends that turn’s permission to change rules.
- Claude Code asks you to approve the exact command before ending, moving or declining a rule, changing sharing, changing usage stats or installing or removing the commit hook.
- Only your saved preference enables usage stats. Starting a session or viewing a report preserves existing counts. Run `sutarta stats off` to delete counts and timings.
- A value from a `.env` file is refused in names and addresses too, not only in text: a shared space address or folder that holds one is not kept or used, from the first session on, and a git shared space is not committed or pushed while a file name, a branch name or its remote address holds one.
- After an update, the list of where your `.env` files are is made again, so a file an older version left out is read.
- What sutarta remembers about a rule (placed here, already mentioned, the branch check, never came up) is kept per shared space and file, so two rules with the same id no longer share it: placing one no longer marks the other as placed, and one branch's merge no longer ends the other's hold. What 0.3.0 noted by id alone (a hold ended or a convention declined on this machine) still counts.
- A convention or decision you moved from a shared space to yourself is still given to Claude at session start until you write it into a file.
- Node's compile cache is no longer used, so nothing is written to disk on sutarta's behalf outside its own checked writes (a few milliseconds more per hook).
- What a command reads and writes through `<` and `>` counts, with the file descriptor: `node < format.js` no longer passes for a required `node < lint.js`, nor `node gen.js 2> schema.json` for `> schema.json`, a block is matched the same way, and a step that only writes a file is part of a lesson again.
- A reason that gives a cause is kept even when it starts like a complaint ("repeated request IDs cause duplicate payments"); a clause is left out only when a complaint is all of it.
- Session records keep no `.env` value: a command or path holding one is stored cleaned beside a keyed hash, so it is still recognised.
- A rule you changed or ended, or whose move was refused, is printed with a `.env` value removed from all of it (paths, commands and dates too, as 0.3.0 showed it). Nothing cleaned is saved, and what the rule stops is unchanged.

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
