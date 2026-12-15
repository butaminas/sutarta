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
scratch (turn state, drafts, stats) stays in the data folder and is never shared. An optional rules
index (`.claude/rules/INDEX.md`) lists what the plugin enforces, for people without it.

## Consequences
- Uninstalling deletes the data folder; the lines in the repo are the person's and stay.
- A hold ends by itself (git shows the branch merged, the date passes) with nothing to clean up.
