# 8. The guard on sutarta's own files reads plain commands

**Status:** accepted (after 0.8.0)

## Context
Some files hold what the person said yes to: sutarta's data folder in each tool, the folder the tools share, and
what Claude Code's `settings.json` says about sutarta. A tool that hasn't run yet would take a yes planted there for
the person's. So the agent may not write them, in its own tool or another one. An edit shows its file and text; a
shell command has to be read.

## Options
1. **Refuse every command that names such a path.** Short, but it stops reading, backups and notes that mention it.
2. **Follow what a command really does:** variables, scripts, every program. That is a shell interpreter, and never done.
3. **Read plain commands** (chosen).

## Decision
Option 3, in `writesInto` (core/guards.js) and `shellChanges` (adapters/claude-code/setting.js). It is there to stop an
agent that takes a short way on its own, not one that wants to get around it. It is no sandbox.

- **Refused:** a write, copy, move, link, unpack or download that lands on such a path, and a whole folder or an
  archive put over a folder above one. For `settings.json` also a line that names it where what it does can't be told.
- **Passes:** reading, copying elsewhere, a mention in a text.
- **Not seen:** what a script, a variable or a program it doesn't know as one that writes does with a path it doesn't show; and, on a
  `settings.json` that isn't the session's own, a script written and run in one line, the other outputs of `curl`, `wget`
  and `rsync` (headers, a log), and `tar` extracting onto the file by its name.

The same reading tells when an agent is about to switch sutarta off (adapters/claude-code/off.js, adapters/codex/off.js,
adapters/pi/setting.js; `undoes` in core/guards.js). In Claude Code the person is then asked. Codex and pi can't ask, so
there the call is refused.

Where a program puts what it writes is read in one place, `writtenBy` (core/writes.js), for this guard and for holds
and blocks on files (`bashWrites`, core/rules.js). It answers each in its own way: the guard counts a doubt as a write, a
hold counts only what the line and the disk show, since it stands in the way of ordinary work.

## Consequences
- **It isn't extended case by case.** Another way around it is expected, and no reason for another rule. A false alarm
  in ordinary work is a bug: fix it by refusing less, with the command in the table in
  tests/adapters/claude-code/onboarding.test.mjs.
- **Reading a script written and run in the same command was tried for holds and blocks, and taken out again:** it stopped harmless work
  (a test written and run in one go), and a dozen other forms still got past it. An agent that is told of the rule at the start avoids it.
- If a yes ever has to be safe from an agent that means to plant one, keep it where the agent can't write. Don't make this
  reading longer.
- Claude Code's check on its own session's `settings.json` is the same reading with one thing more: next to a line that
  names the file, the other commands must also plainly have nothing to do with it.
- **No exception for commands that only read:** one that names `sutarta` and sets a variable of its own (`SUTARTA_SHARED=`) in its text is
  refused also when it seems only to search or print, since both tries at telling those apart let through some that run a program
  (`git grep -O`, `grep --filter` where grep is ugrep), and only someone searching sutarta's own code gains from it.
