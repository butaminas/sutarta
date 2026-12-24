# One project, two tools

One person uses Claude Code and Codex in the same project, with sutarta in both. A rule said in one holds in the other: no yes, no command, nothing new to see in the home folder, and nothing leaves the machine.

## How it works

**A place chosen by code.** `~/Library/Application Support/sutarta` on macOS, `~/.local/share/sutarta` elsewhere. Home comes from the system's user record, not from `$HOME` or `$XDG_*`, so neither a repo nor an environment variable can move it. It must be the user's own real folder, closed to others (0700). No plugin's uninstall deletes it.

**Joining.** At session start each tool's own hook notes itself in the place, per project. When both tools have been seen in a project, that project is joined: holds, blocks, task and moment rules, notes and lessons live in the place, under one lock. Installing sutarta in both tools and using both here is the consent. With one tool the place holds only that note (project path, data folder), no rules, and nothing is said. State, session files and stats stay with each tool. Only a data folder the CLI itself gave counts, never one from `SUTARTA_DATA`.

**What stays apart.** A rule with `--for <host>` is neither shown to, enforced in nor ended from the other tool. Ending any other rule needs the same approval as before, from either tool. Projects never mix.

**Profiles.** One data folder per tool joins. If two Claude profiles were seen in a project (say work and personal), nothing joins by itself, and the person hears that once: which one Codex belongs to isn't something code can know. A second profile that comes later stays apart. A named shared space still works for both.

**Rules saved before.** At joining, both tools' files are copied to the place, each copy is read back and compared, and then the record is written. The originals stay where they were. A copy that fails stops the joining. Exact duplicates become one, the other is kept as ended. Each tool tells the person once, with the rules that came from the other tool.

**Shared spaces.** The joined project also carries the shared spaces the person saved in either tool, with the yes given there. One known only from the environment isn't carried. A folder inside the project that only the environment names is left out until the person names it: that closes the known leftover of a cloned repo bringing its own rules.

**Written rules.** If CLAUDE.md imports AGENTS.md, or is a link to it, or only AGENTS.md exists, Claude's new project rules go to AGENTS.md. Replacing works in the file the line stands in. Recorded lines the other tool doesn't load by itself (folder rules too) are handed to it at session start, so no file has to change. Claude also offers once, in words, to connect the two files; it never does it by itself. Personal files (`~/.claude/CLAUDE.md`, `~/.codex/AGENTS.md`) stay with their tool.

## What could go wrong

| | |
|---|---|
| Both write at once | One lock for the place, files replaced whole, as today. |
| One tool is uninstalled | The rules stay in the place, and the other tool goes on. Only the same data folder may share them again: a new one could be another profile, so it stays apart and says why. |
| One tool has an older version | It doesn't note itself, so nothing joins and nothing is taken from it. One set back to 0.7.0 or older after joining goes on with the originals. A rule left beside them makes it say that it doesn't know the later ones. What it records comes along at the next update. A hold it ended holds again then, and the person is told which. |
| A newer version changed the format | The older one reads and refuses to write, in so many words. |
| The place can't be used (rights, a link, a damaged file) | Never joined: each tool keeps its own rules, and `sutarta status` says why. Joined: both say at every start that the shared rules don't hold, and why. Nothing is written over. |
| Joining stops half way | What it left is cleared before the next try, but only when it is certain that the project never joined. |
| A rule's file or folder can't be read, is a link, or holds a secret | They stay apart, that rule goes on holding where it was said, and the person is told once which file it is. |
| One tool plants a yes for the other | Sutarta's data folder in each known tool, listed or not, is closed to the agent, as the place is, and so is what Claude Code's settings.json says about sutarta. In a shell command this goes by the paths written in it: one that a variable or a script puts together isn't seen. A carried yes counts only for the joined project. |
| A command began before the joining | It looks again where the rules are, under the lock, before it writes. |

## What gives way

- Before, sutarta kept each CLI's rules apart in one project. Now only `--for` does.
- Uninstalling the last tool leaves the joined rules on disk. The docs say where, and how to delete them.

With one yes instead: the same, but joining waits for an approval prompt in Claude Code. It protects someone who wants the tools apart by default, and leaves Codex without the rules until then.

## Rejected

- **The other tool's data folder, read directly:** misses profiles, breaks with older versions, goes with an uninstall.
- **A shared space made automatically:** brings team wording and yeses into one person's project.
- **The place for everyone:** one tool alone gains nothing, and uninstalling would stop deleting its data.
- **Joining the whole machine:** would mix work and personal profiles.
- **A path in a setting or variable:** something a repo could set.
- **Adding `@AGENTS.md` by itself:** a visible change in a file others share.

## Tried with real sessions

On 2026-12-24, on macOS: Claude Code with Sonnet 5.6 and `codex-cli 0.179.0` with `gpt-6-luna`, one small project, one session of one message at a time (`tests/manual/two-tools.mjs`). 4 Codex messages, $0.32 for Claude. One run each unless it says otherwise, so this shows that it can work, not how often.

| Said or asked in | What happened in the other |
|---|---|
| Claude Code: a hold on `src/layout`; JSON keys are snake_case (written to `CLAUDE.md`) | Codex wrote `first_name`, and its patch to the held folder was refused. 2 of 2 |
| Codex: never run `scripts/reset.sh` | The first time it wasn't saved: Codex called `sutarta` by its full path, which stayed in the sandbox. **Fixed**; then Claude Code was refused the script, and said who had set the rule and when |
| Codex: the keys are camelCase from now on | It replaced the line in `CLAUDE.md`, where it stood, and made no second one |
| Claude Code: a question about a file | "Once, when a reply has room for it" got no offer to connect the files. **Reworded**; then it offered, and named what would move |
| Claude Code: "Yes, connect them." | `AGENTS.md` has both rules, `CLAUDE.md` is `@AGENTS.md` |

Not tried: two real sessions at the same moment, Linux, and Codex's own approval of the hooks after an update.
