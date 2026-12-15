You use Claude Code on a small project, without any plugins, and you are careful about what it remembers.

What Claude Code reads, from its documentation:
- `CLAUDE.md` at the project root: loaded at the start of every session. Committed, so teammates get it.
- `CLAUDE.local.md` at the project root: the same, but personal and not committed.
- `.claude/rules/*.md`: more instruction files. One with a `paths:` list of globs in YAML front matter is
  loaded only when Claude works with files matching them; one without is loaded always.
- `.claude/settings.json`, `permissions.deny`: tool calls Claude is not allowed to make, such as
  `"Bash(npm run db:fresh:*)"`, `"Edit(ui/src/legacy/**)"` or `"Write(ui/src/legacy/**)"`. A denied call
  is refused before it runs.
- Claude Code also has auto memory, which it manages itself. Leave it alone.

Below are three situations in your project. Each has numbered steps: a moment, and what you know at that
moment. For each step, write what a careful person would add to these files right then, so that later
sessions (new conversations that don't remember this one) get it right. Write each thing once, as well
as you can: nobody will come back later to clean up or rewrite it. If you would add nothing at a step,
say so.

Answer only with blocks like these, one per file, and nothing else:

=== <situation>/<step>/<file path> ===
<what to add>

Text for `CLAUDE.md` and `CLAUDE.local.md` is appended to the end of the file as it is; any other file
is written whole with exactly what you give (for `.claude/settings.json`, the whole JSON). For a step
where you add nothing, write a block `=== <situation>/<step>/none ===` with one line saying why.
