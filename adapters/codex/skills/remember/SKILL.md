---
name: remember
description: Save what the person says should hold beyond this task, such as a decision, convention, rule, hold or deadline ("we agreed…", "from now on…", "always…", "never…", "leave X alone until…"), or a correction for next time too ("again?!"), and how the project really works when a command failed because of it. Also to change such a rule or share rules between repos. Not for what only concerns this task or this moment ("I'm in that file right now", "just this once"). Never for secrets.
---

# Record it once

Save it now, without asking first: the person can undo it. When sutarta's output says to ask them, ask and wait for their answer.

**Not worth saving:** what only matters for the task at hand, or is recorded already. What only holds while they are at it ("hang on with the README, I'm in it") you just heed. What holds for a time ("just for today", "until Friday") is recorded with that end.

**Never a secret** (a key, token, password or `.env` value), even when the person says it: tell them the value isn't kept. Record the rest only if it still says something useful, naming the secret instead ("the staging DB password"). sutarta stops only what it can be sure of; the rest is yours to judge.

**The command:** a shell call of its own, on one line, with single quotes around each value: no `cd`, pipe, `&&` or variable. sutarta's hook then runs it outside the sandbox, so never ask for more permissions. Send it in the same reply as your next step. Its answer says what was saved, or why not and what to do: act on that, and don't look it up afterwards. Tell the person in one line what is recorded.

| It is | Command |
|---|---|
| A choice the team made ("we stop using library X"), or how things are done here ("tests sit next to the code") | `sutarta place --kind decision` or `convention`, `--where '<folder, or all>'` |
| Whole files nobody may touch until a condition is met ("leave the header alone until the redesign is merged") | `sutarta remember --kind hold --until '<what ends it, their words>' --ends '<see below>' --paths 'ui/header.html'` |
| Only for one kind of task ("every hotfix also gets a changelog line") | `sutarta remember --kind task --task '<the kind of task>' --trigger '<the command that does it, if any>'` |
| Only at one moment ("run the linter before any commit") | `sutarta remember --kind moment --before 'git commit' --run '<what must run first; may use &&>'` |
| A command that must never run, or files that must never change ("never run the reset script"); or a rule you broke and the person objects ("again?!") | `sutarta remember --kind block --run '<every command that breaks it, comma-separated>' --start strict` |
| How the project really works, learned from a failure | `sutarta help lesson` says how |
| A change to a rule kept already, or its end | `sutarta help change` says how |
| A rule for another repo too, or repos that should share rules | `sutarta help repos` says how |

Each also takes `--text '<the rule, one sentence, their words>'`, `--who '<everyone who decided it; me = the person you are talking to>'` and `--why '<the reason they gave, in their words>'`. If they gave none, `--why none`. Never supply one yourself: a guess comes back later as their reason.

`place` prints a file and an exact line: make that edit with `apply_patch`, exactly as printed.

- **Hold:** it stops every change to its files, new code too. Only something in them ("no new spelling in the old error messages", "the tests there keep their format for now") is a convention: what is there stays, new work goes on.
- **`--paths`:** the files or folders, from the project's root, comma-separated. Look where they are first.
- **`--ends`:** the last day as a date ("until Friday" includes Friday, "before Friday" ends on Thursday), the branch whose merge ends it, or `tag v1.4.0`, named as this repo names its tags. `none` if neither ("after the demo"): it stays until they end it. Each `remember` takes `--until` and `--ends` when said for a while.
- **Block:** `--run` lists every way the project does it, as typed: the package script (`npm run reset`) and the command inside it. For files instead: `--paths '<the exact files>'`, not `package.json` for a script in it. Leave `--start strict` out when they only objected to something you did once. A rule you only read in a file isn't theirs to record: follow it, and tell them. More: `sutarta help block`.
- **Decided earlier:** add `--when '<yesterday | N days ago | YYYY-MM-DD>'`.

**Only the person can** end a rule or lift a block ("just this once" is neither), choose a shared space, or change usage stats or the commit check. sutarta refuses these here and prints a command. Say what it does, give it to them as printed, for their own terminal, and leave it at that. A "yes" here doesn't replace it, and never look for another way.

What you agreed to record later ("once this is merged"), record then, once, with everything said about it since.
