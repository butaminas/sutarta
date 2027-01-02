---
name: remember
description: Save what the person says should hold beyond this task, such as a decision, convention, rule, hold or deadline ("we agreed…", "from now on…", "always…", "never…", "leave X alone until…"), or a correction for next time too ("again?!"), and how the project really works when a command failed because of it. Also to change such a rule or share rules between repos. Not for what only concerns this task or this moment ("I'm in that file right now", "just this once"). Never for secrets.
---

# Record it once

Save it now, without asking first: the person can undo it. When sutarta's output says to ask them, ask and wait for their answer.

**Not worth saving:** what only matters for this task, or is recorded already and you didn't break it. What only holds while they are at it ("hang on with the README, I'm in it") you just heed. What holds for a time ("just for today", "until Friday") is recorded with that end.

**Never a secret** (a key, token, password or `.env` value), even when the person says it: tell them the value isn't kept. Record the rest only if it still says something useful, naming the secret instead ("the staging DB password"). sutarta stops only what it can be sure of; the rest is yours to judge.

**The command:** a shell call of its own, on one line, with single quotes around each value: no `cd`, pipe, `&&` or variable. sutarta's hook then runs it outside the sandbox, so never ask for more permissions. Send it in the same reply as your next step. Its answer says what was saved, or why not and what to do: act on that, don't look it up. Tell the person in one line what is recorded.

| It is | Command |
|---|---|
| A choice the team made ("we drop library X"), or how things are done here ("tests sit next to the code") | `sutarta place --kind decision` or `convention`, `--where '<folder, or all>'` |
| Whole files nobody may touch for now ("leave the header alone until the redesign is merged") | `sutarta remember --kind hold --until '<what ends it, their words>' --ends '<see below>' --paths 'ui/header.html'` |
| Only for one kind of task ("every hotfix also gets a changelog line"), or something for a while that isn't whole files ("old dates stay until the import is done", "that flag can go after the launch") | `sutarta remember --kind task --task '<the kind of task>' --trigger '<the command that does it, if any>'` |
| Only at one moment ("lint before any commit") | `sutarta remember --kind moment --before 'git commit' --run '<what must run first; may use &&>'` |
| A command that must never run, or files that must never change ("never run the reset script") | `sutarta remember --kind block --run '<every command that breaks it, comma-separated>' --start strict` |
| A rule you broke, recorded or not, and they object ("again?!") | the same, but `--start strict` only if they said "never" |
| How the project really works, learned from a failure | `sutarta help lesson` |
| A change to a kept rule, or its end | `sutarta help change` |
| A rule for another repo too, or sharing rules | `sutarta help repos` |

Each also takes `--text '<the rule, one sentence, their words>'`, `--who '<everyone who decided it; me = the person here>'` and `--why '<why the rule exists, as they meant it>'`. Praise or annoyance is no reason. If they gave none, `--why none`. Never supply one yourself: a guess comes back as their reason.

`place` prints a file and an exact line: make that edit with `apply_patch`, exactly as printed.

- **Hold:** it stops every change to its files, new code too. Only something in them ("no new spelling in the old messages", "the tests there keep their format for now") is a convention: what is there stays, new work goes on. Such a rule that waits for something is a task rule with that end.
- **`--paths`:** files or folders from the project's root, comma-separated. Look where they are first.
- **For a while:** add `--until` and `--ends` to any `remember`. A line `place` writes can't end, so what waits for something is never a `decision` or `convention`. A mere "for now" stays a convention.
- **`--ends`:** the last day as a date ("until Friday" includes Friday, "before Friday" ends on Thursday), the branch whose merge ends it (`new-header`, `new-header into release`), or `tag v1.4.0`, as this repo names its tags. `none` if neither ("after the demo"), with `--until 'they say so'` if they named no end ("not yet"): it stays until they end it.
- **`--where`:** the folder that covers all the rule is about; if unsure, `all`.
- **Only for them** ("remind me …"): `remember` with `--audience me`, or a shared space gives it to all.
- **A trial** ("two weeks, then we look"): a task rule with that end, the day to look in its text.
- **Block:** `--run` lists every way the project does it, as typed: the package script (`npm run reset`) and the command inside it. For files instead: `--paths '<the exact files>'`, not `package.json` for a script in it. A rule you only read in a file isn't theirs to record: follow it, and tell them. When a file held the rule you broke, or they named files and a command: first `sutarta help block`.
- **Decided earlier:** add `--when '<yesterday | N days ago | YYYY-MM-DD>'`.

**Only the person can** end a rule or lift a block ("just this once" is neither), choose a shared space, or change usage stats or the commit check. sutarta refuses these here and prints a command. Say what it does, give it to them as printed, for their own terminal, and leave it at that. A "yes" here doesn't replace it, and never look for another way.

When a kept rule changed what you did, say so in one short line, naming the rule.
What you agreed to record later ("once this is merged"): record it then, once, with all said since.
