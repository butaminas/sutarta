---
name: remember
description: Record what should outlast this task. Use when the person, in passing or directly, states a decision, convention, rule, hold, deadline or correction about the project ("we agreed…", "from now on…", "always…", "never…", "leave X alone until…", "you missed…"), reverses or repeats one, or when a command failed because of how the project really works. Also for rules meant for other repos, and when the person wants their repos to share rules (a shared space). Records it once, in the right place, with who said it, when and why, without asking first unless sutarta says to ask. Not for facts that only matter to the current task, and never for secrets.
---

# Record it once, in the right place

Record it now, in this turn, without asking first: the person sees it and can undo it. When sutarta's output says to ask the person, ask them and wait for their answer.

**How to run `sutarta` here:** as a shell call of its own, on one line, with single quotes around each value: no `cd`, pipe, `&&` or variable. sutarta's hook then runs it outside the sandbox, so never ask for more permissions for it. In a longer line it can read, but not save.

**What only the person can do:** ending a rule, choosing a shared space, usage stats, the commit check. sutarta refuses these here and prints the whole command. Tell the person what it does, give them the command as printed for their own terminal, and leave it at that. A "yes" in the chat doesn't replace it, and never look for another way.

Never record a secret (a key, token, password or `.env` value), even when the person says it. Tell them the value isn't kept; record the rest only if it still says something useful, naming the secret instead ("the staging DB password"). If sutarta says part of a text may be a secret, run the same command again when you know it is harmless (an id, a hash, a link); otherwise leave the value out. If it says so about a file, say nothing about a harmless value; take out a real one, or ask the person, naming the file and line, never the value.

If it only matters for the task at hand, or is recorded already, record nothing. What only holds while they are at it ("hang on with the README, I'm in it") you just heed. What holds for a time ("just for today", "until Friday") is recorded with that end.

`--why` is the reason the person gave, in their words; if they gave none, `--why none`. Never supply one yourself. A lesson is the exception: its reason is the cause the failure showed.

## 1. Pick the kind

| It is | Kind | Example |
|---|---|---|
| A choice the team made | `decision` | "we agreed to stop using library X" |
| How things are done here | `convention` | "tests sit next to the code" |
| How the project really works, learned from a failure | `lesson` | "build before running the tests" |
| Whole files nobody may touch until a condition is met | `hold` | "leave the header alone until the redesign is merged" |
| Only for one kind of task | `task` | "every hotfix also gets a changelog line" |
| Only at one moment | `moment` | "run the linter before any commit" |
| A command that must never run, or files that must never change; or a rule you broke and the person objects | `block` | "never run the reset script: it wipes the data" |
| A fact other repos must account for (with a shared space) | `note` | "sessions are short now; the UI should warn before logging out" |

## 2. Lasting kinds (decision, convention, lesson): ask where it goes, then make the edit

```
sutarta place --kind decision --text '<the rule, one sentence, their words>' --who '<names; me = the person you are talking to>' --why '<the reason they said, or none>' --where '<folder, or all>'
```

It prints the file, the exact line, and the line it replaces if there is one. Make that edit with `apply_patch`, exactly as printed. A rule for the whole project goes in the `AGENTS.md` at the root, a rule for one folder in that folder's `AGENTS.md`.

- sutarta dates it today, here and in `remember`. Add `--when '<yesterday | N days ago | YYYY-MM-DD>'` only when they say it was decided on an earlier day. Never write a date you weren't given.
- Line format: `- <rule> — <who>, <YYYY-MM-DD>: <why>`. A line without that ending was written by a person: never add one to it.
- A lesson takes `--failed '<the command that failed>'` instead of `--who`. It names the step and the command it comes before, with no condition the next session can't check: "Run `make deps` before `make test`".

## 3. Kinds with an end or a trigger (hold, task, moment): the plugin keeps them

```
sutarta remember --kind hold --text '…' --who '…' --why '…' --until '<what ends it, their words>' --ends '<YYYY-MM-DD | branch | tag <name> | none>' --paths '<folder>/**'
sutarta remember --kind task --text '…' --who '…' --why '…' --task '<the kind of task>' --trigger '<command that does it, e.g. git tag>' [--until '…' --ends '…']
sutarta remember --kind moment --text '…' --who '…' --why '…' --before '<command, e.g. git commit>' --run '<command that must run first>' [--until '…' --ends '…']
```

- `--ends`: its last day ("until Friday" includes Friday, "before Friday" ends on Thursday), the branch whose merge ends it, as git names it, or the tag that ends it once git has it ("until 1.4 is tagged": `tag v1.4.0`, named exactly as this repo names its tags; `git tag` shows how). `none` when it is neither ("after the demo"): it stays until the person ends it. Every kind kept here, a block and a note too, takes `--until` and `--ends` when it was said for a while ("for six months"); a line in `AGENTS.md` can't end, so a convention for a while is mostly a task rule.
- `--text`: at most 600 characters. sutarta refuses what it can't keep whole and says why: fix that and run it again, or tell the person what isn't saved.
- A hold stops every change to its files, new code too. Do they mean only something in the files ("no new spelling in the old error messages", "the tests there keep their format for now")? That is a convention: what is there stays as it is, new work goes on.
- `--paths`: the files or folders it covers (globs, comma-separated), from the project's root: look where they are first (`ui/footer.html`, not `footer*`).
- `--trigger`, `--before`: the command itself, not a description. `--run` may chain steps with `&&`; all of them must run.

Don't also write these to `AGENTS.md`: there they would never end. To drop one: `sutarta end <id> --why '…'` (`sutarta list` shows the ids), which the person runs.

## 4. A command or files that must stay untouched (block): the plugin stops it

```
sutarta remember --kind block --text '<the rule, their words>' --who '…' --why '…' --run '<every command that breaks it, comma-separated>' --start strict
```

- `--run`: every way the project does it, as typed: look up the package script (`npm run reset`) and the command inside it, not "the reset script".
- For files: `--paths '<the exact files, not whole folders>'`; both when the person said both. Reading them stays allowed. Not `package.json` for a script in it: that stops every change to it.
- `--start strict`: the person said it outright (add `--written '<file>'` if a file says so too). A rule you only read in a file isn't theirs to record: follow it, and tell them. Inferred from an objection, leave `--start` out: the next attempt is held back once, a second one blocks.
- Never ask for a block to be lifted because it is in your way; "just this once" is not lifting it.

## 5. Replace, never add

A line on the same topic exists: change that line. A rule is reversed: the old line goes. A rule is repeated: change nothing.

A correction to a rule sutarta keeps (a hold, task, moment, block or note): the same `sutarta remember …` with `--replaces <id>` and, in `--text`, the whole rule as it holds now. The old one ends in the same step; `--replaces <id>,<id>` makes one of several. If the new rule would do less than the old one, of any kind (cover less, end sooner, be another kind, reach fewer), or a task rule or note says something else, sutarta refuses and prints the command for the person. If only the wording of a hold, block or moment rule changed, tell them in one short sentence what the rule says now.

sutarta holds a save back once when a rule about the same topic, path, command or task is kept already, and names it. You judge: the same rule → run it again with `--replaces`; another rule → the same command again. Don't ask the person, and don't mention it. It does the same when `--paths` (or a note's `--files`) match no file or `--run` no command, and names what comes nearest: run it again with what is meant, or the same command again when the rule is for something still to come.

Don't copy a rule to a second place. When asked why something is done a certain way, answer from the recorded line: who decided it, when and why.

## When sutarta brings up something said or seen

A note in your context may say that something the person said wasn't recorded, or that a command failed and another way worked. The person doesn't see it. Record only what they said or the failure showed. Not what only concerned its task, what is recorded already, a typing mistake, or a failure that no longer happens because you changed the code: go on and say nothing about it. What you agreed to record later ("once this is merged"), record then, once, with everything said about it since.

## Shared space: rules across repos

A folder or git repo where the person's repos keep rules together, also those they work on with Claude Code. When they ask for one, ask which folder or git repo if they haven't said, and run `sutarta shared use '<it>'`: it is refused, with the command for them to run. After that, `sutarta shared status` shows it.

- `--repos <names>|all` on `remember` and `place`: the rule is for those repos. Without it, for this repo only. Tell the person the `Applies in:` line sutarta prints.
- `--audience me`: only for the person. `--for codex`: only for Codex.
- A fact other repos must account for: `sutarta remember --kind note --text '…' --who '…' --why '…' --about '<topics>' --files '<the files there it concerns>'`.
- When a session start says a rule is pending here, place it once the task at hand is done, without asking, and tell the person.
