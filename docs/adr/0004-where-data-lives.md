# 4. Where the data lives

**Status:** accepted (0.2.x)

## Context
Some rules last as long as the project (conventions, decisions); some end (a hold until a branch merges,
a task rule); some must be enforced (blocks). People and teammates read instruction files; nobody wants
temporary rules left behind in them.

## Options
1. **Everything in CLAUDE.md.** Visible and shared through git, but temporary rules linger after they end,
   nothing is enforced, and each repo needs its own copy.
2. **Everything in the plugin's data folder.** Clean repos, but lasting rules become invisible to
   teammates without the plugin and to other tools.
3. **Split by lifetime** (chosen).

## Decision
Lasting rules go into the repo's own `CLAUDE.md` or `.claude/rules/`, as normal edits the person sees,
each line ending with who and when. Rules that end, blocks and notes are plain Markdown in the plugin's
data folder (`~/.claude/plugins/data/sutarta-sutarta/`), or in a shared space when one is set. Session
scratch (turn state, drafts, stats) stays in the data folder and is never shared. The rules index
(`INDEX.md`, one per project) is generated in the project's folder of the data folder.

Nothing the plugin writes on its own goes into the repo. A generated file there (an earlier 0.2.8 draft
kept the index in `.claude/sutarta/INDEX.md`) is a change in every checkout and churns with each
teammate's update. Only the person's own instruction files change, when a rule belongs there; the
optional commit check goes in git's own hooks folder, which is never committed, and calls the
installed plugin. A teammate gets the check by installing sutarta, and the rules of a shared space by
reading that space.

**Used with two agents**: the rules of a project that the same person works on with both are in one
place on the machine, outside either plugin's data folder. Installing sutarta in both is the yes to it. Why there,
and what was rejected: [one project, two tools](../design/one-project-two-tools.md).

## Consequences
- Uninstalling deletes the data folder; the lines in the repo are the person's and stay.
- A teammate without the plugin has the lasting rules (they are in `CLAUDE.md`), not the holds and
  blocks; nothing in the repo lists them. Tested: a whole session leaves `git status` showing only the
  person's edits and an intended `CLAUDE.md` change.
- A hold ends by itself (git shows the branch merged, the date passes) with nothing to clean up.
