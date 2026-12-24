# One project, two tools

One person uses Claude Code and Codex in the same project, with sutarta in both. A rule said in one holds in the other: no yes, no command, nothing new to see in the home folder, and nothing leaves the machine.

## How it works

**A place chosen by code.** `~/Library/Application Support/sutarta` on macOS, `~/.local/share/sutarta` elsewhere. Home comes from the system's user record, not from `$HOME` or `$XDG_*`, so neither a repo nor an environment variable can move it. It must be the user's own real folder, closed to others (0700). No plugin's uninstall deletes it.

**Joining.** At session start each tool's own hook notes itself in the place, per project. When both tools have been seen in a project, that project is joined: holds, blocks, task and moment rules, notes and lessons live in the place, under one lock. Installing sutarta in both tools and using both here is the consent. With one tool the place holds only that note (project path, data folder), no rules, and nothing is said. State, session files and stats stay with each tool. Only a data folder the CLI itself gave counts, never one from `SUTARTA_DATA`.

**What stays apart.** A rule with `--for <host>` is neither shown to, enforced in nor ended from the other tool. Ending any other rule needs the same approval as before, from either tool. Projects never mix.

**Profiles.** One data folder per tool joins. If two Claude profiles were seen in a project (say work and personal), nothing joins by itself, and the person hears that once: which one Codex belongs to isn't something code can know. A second profile that comes later stays apart. A named shared space still works for both.

**Rules saved before.** At joining, both tools' files are copied to the place, then the record is written, and only then the originals are removed. A copy that fails stops the joining. Exact duplicates become one, the other is kept as ended. Each tool tells the person once, with the rules that came from the other tool.

**Shared spaces.** The joined project also carries the shared spaces the person saved in either tool, with the yes given there. One known only from the environment isn't carried. A folder inside the project that only the environment names is left out until the person names it: that closes the known leftover of a cloned repo bringing its own rules.

**Written rules.** If CLAUDE.md imports AGENTS.md, or is a link to it, or only AGENTS.md exists, Claude's new project rules go to AGENTS.md. Replacing works in the file the line stands in. Recorded lines the other tool doesn't load by itself (folder rules too) are handed to it at session start, so no file has to change. Claude also offers once, in words, to connect the two files; it never does it by itself. Personal files (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) stay with their tool.

## What could go wrong

| | |
|---|---|
| Both write at once | One lock for the place, files replaced whole, as today. |
| One tool is uninstalled | The rules stay in the place, and the other tool goes on. |
| One tool has an older version | It doesn't note itself, so nothing joins and nothing is taken from it. One set back to 0.5.0 after joining no longer sees the joined rules until it is updated again. |
| A newer version changed the format | The older one reads and doesn't write. |
| The place can't be used (rights, a link) | Each tool keeps its own rules, as in 0.5.0. `sutarta status` says why. |

## What gives way

- 0.5.0 kept each CLI's rules apart in one project. Now only `--for` does.
- Uninstalling the last tool leaves the joined rules on disk. The docs say where, and how to delete them.

With one yes instead: the same, but joining waits for an approval prompt in Claude Code. It protects someone who wants the tools apart by default, and leaves Codex without the rules until then.

## Rejected

- **The other tool's data folder, read directly:** misses profiles, breaks with older versions, goes with an uninstall.
- **A shared space made automatically:** brings team wording and yeses into one person's project.
- **The place for everyone:** one tool alone gains nothing, and uninstalling would stop deleting its data.
- **Joining the whole machine:** would mix work and personal profiles.
- **A path in a setting or variable:** something a repo could set.
- **Adding `@AGENTS.md` by itself:** a visible change in a file others share.
