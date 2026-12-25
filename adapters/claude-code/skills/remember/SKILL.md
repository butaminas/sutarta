---
name: remember
description: Record what should outlast this task. Use when the person, in passing or directly, states a decision, convention, rule, hold, deadline or correction about the project ("we agreed…", "from now on…", "always…", "never…", "leave X alone until…", "you missed…"), reverses or repeats one, or when a command failed because of how the project really works. Also for rules meant for other repos, and when the person wants their repos to share rules (a shared space), or mentions another repo of theirs while none is set. Records it once, in the right place, with who said it, when and why, without asking first unless sutarta says to ask. Not for facts that only matter to the current task, and never for secrets.
---

# Record it once, in the right place

Record it now, in this turn, without asking first: the person sees the edit and can undo it. When sutarta's output says to ask the person, ask them and wait for their answer.
Never record a secret (a key, token, password or `.env` value), even when the person says it in passing. Tell them the value isn't kept. Record the rest only if it still says something useful without it, naming the secret instead ("the staging DB password"). sutarta stops by itself only what it can be sure of (`.env` values, keys in a known format, a password in a URL); the rest is yours to judge, and nobody checks it after you. If a sutarta command says part of the text may be a secret, run the same command again when you know it is harmless (an id, a hash, a link, a public key, an example); otherwise leave the value out. If sutarta says such a value was written in a file, say nothing about one you know is harmless; take out one that is or could be a real secret, or ask the person in one sentence, naming the file and line, never the value.
If it only matters for the task at hand, or it is already recorded as it stands, record nothing. What only holds while they are at it ("hang on with the README, I'm in it") you just heed. A remark that holds for a time ("just for today", "until Friday") is not only for the task at hand: it is recorded with that end.
`--why` is the reason the person gave, in their words. If they gave none, `--why none`. Never supply one yourself, however obvious it seems: a guess comes back later as their reason. sutarta refuses a reason that isn't in what they said.
A lesson is the exception: nobody said it, so its `--why` is the cause the failure showed (what the command printed, or what the code does), never a guess; `--why none` only if the failure showed no cause.

## 1. Pick the kind

| It is | Kind | Example |
|---|---|---|
| A choice the team made | `decision` | "we agreed to stop using library X" |
| How things are done here | `convention` | "tests sit next to the code" |
| How the project really works, learned from a failure | `lesson` | "build before running the tests" |
| Whole files nobody may touch until a condition is met | `hold` | "leave the header alone until the redesign is merged" |
| Only for one kind of task | `task` | "every hotfix also gets a changelog line" |
| Only at one moment | `moment` | "run the linter before any commit" |
| A command that must never run, or files that must never change, said outright; or a rule you broke and the person objects ("again?!") | `block` | "never run the reset script: it wipes the data" |
| A fact other repos must account for (with a shared space) | `note` | "sessions are short now; the UI should warn before logging out" |

## 2. Lasting kinds (decision, convention, lesson): ask where it goes, then make the edit

```
sutarta place --kind decision --text '<the rule, one sentence, their words>' --who '<names; me = the person you are talking to>' --why '<the reason they said, or none>' --where '<folder, or all>'
```

- Use single quotes around each value.
- sutarta dates it today, here and in `remember`. Add `--when '<yesterday | N days ago | YYYY-MM-DD>'` only when they say it was decided on an earlier day. Never write a date you weren't given.
- `--where`: the folder the rule is about, or `all` for the whole project.
- For a lesson, `--why` is the cause the failure showed, not `none`.
- `sutarta place` prints the file, the exact line, and the line it replaces if there is one. Make that edit with Edit or Write, exactly as printed.

| The rule is about | It goes in | Loaded |
|---|---|---|
| The whole project | `CLAUDE.md` | every session |
| One folder | `.claude/rules/<folder>.md` with `paths:` | only when files there are read |
| A command that failed | `CLAUDE.md`, next to the line about that command | every session |

Line format: `- <rule> — <who>, <YYYY-MM-DD>: <why>`. A lesson from a failure: ``- <rule> — learned when `<command>` failed, <YYYY-MM-DD>: <why>``.

A lesson from a failure names the step and the command it comes before, with no condition the next session can't check: "Run `make deps` before `make test`", not "…on a fresh checkout". Otherwise the next session runs the command first to find out. Pass `--failed '<the command that failed>'` instead of `--who`; use `--who` only when the person told you the rule.

A line with no `— <who>, <date>` ending was written by a person. Never add one to it: change its words only when the new rule changes them.

## 3. Kinds with an end or a trigger (hold, task, moment): the plugin keeps them

```
sutarta remember --kind hold --text '…' --who '…' --why '…' --until '<what ends it, their words>' --ends '<YYYY-MM-DD | branch | tag <name> | none>' --paths '<folder>/**'
sutarta remember --kind task --text '…' --who '…' --why '…' --task '<the kind of task>' --trigger '<command that does it, e.g. git tag>' [--until '…' --ends '…']
sutarta remember --kind moment --text '…' --who '…' --why '…' --before '<command, e.g. git commit>' --run '<command that must run first>' [--until '…' --ends '…']
```

- A hold stops every change to its files, new code too. Do they mean only something in the files ("no new spelling in the old error messages", "the tests there keep their format for now")? That is a convention: what is there stays as it is, new work goes on.
- `--until`: what ends it, in their words. A hold always has one. Every other kind kept here, a block and a note too, takes `--until` and `--ends` when it was said for a while ("just for today", "for six months").
- A line in `CLAUDE.md` can't end: a decision or convention that holds only for a while is one of these kinds, mostly a task rule.
- `--ends`: the same as something sutarta can check, so the rule ends by itself: its last day as a date ("until Friday" includes Friday, "before Friday" ends on Thursday), or the branch, as git names it, whose merge ends it (`new-header`, or `new-header into release`), or the tag that ends it once git has it ("until 1.4 is tagged": `tag v1.4.0`, named exactly as this repo names its tags; `git tag` shows how). `none` when it is neither ("after the demo", "until Ana says so"): it then stays until the person ends it.
- `--text`: at most 600 characters. sutarta refuses what it can't keep whole and says why: fix that and run it again, or tell the person what isn't saved.
- `--paths`: the files or folders it covers (globs, comma-separated; a single file is fine), from the project's root: look where they are first (`ui/footer.html`, not `footer*`).
- `--task`: the kind of task ("cutting a release"). Every session starts with a list of these rules, and you judge which requests are such a task.
- `--trigger`: the command that does it. Give one when there is one: it is held back once, with the rule.
- `--before`: the command itself (`git commit`, not "any commit"); `--run` may chain steps with `&&`, and all of them must run.

Don't also write these to `CLAUDE.md`: there they would never end and would load everywhere.
When the person lifts a hold or drops a rule: `sutarta end <id> --why '…'` (`sutarta list` shows the ids). Run it on its own, written out plainly: the person gets a prompt to approve it. If they decline, the rule stays; don't try another way.

## When sutarta brings up something said or seen

sutarta may note, in your context, that a message may hold a rule, that something said before wasn't recorded, or that a command failed and another way worked. The person doesn't see these notes. You judge:

- **Record** only what the person said or the failure showed, never a guess, with this skill; don't ask first. A remark that holds for a time ("just for today", "until Friday", "until X is merged") outlasts the task.
- **Go on** when it only concerned its task or is already recorded: in the project's instruction files or in sutarta. Say nothing about it, not even that it isn't saved.
- **Later**: when you agreed to record something at a later moment ("once this is merged"), record nothing now. When the moment comes, record it once, with everything said about it since.
- **A lesson** (a command failed, then something else worked): record it only if the next session would hit the same failure because of how this project works. A fix that sits in the code or a script (`npm test` sets it, the guard prints it) is not a record: the next session runs the command itself and hits the failure. `sutarta place --kind lesson … --failed '<the command that failed>'`: the step and the command it must come before, as a plain rule with no condition the next session can't check (not "on a fresh checkout"), with the cause the failure showed as its reason (not `none`) and no value from the output. Not a typing mistake, a one-off, or a failure you removed by changing the code so it no longer happens.

## Shared space: rules across repos

A shared space is a folder or git repo where the person's repos keep rules together. One holds any number of rules. The person never types a command or a setting for it: you set it up.

When they ask to share rules with other repos, or mention another repo of theirs ("the backend too", "same in the deploy repo") and `sutarta shared status` says none is set:

1. If they haven't named one, ask in a plain message (not with a question tool): "Which folder or git repo should your repos share rules in? A folder such as `~/.local/share/sutarta-space` stays on this machine; a git URL also reaches your other machines and teammates." If they write the location themselves, that is their yes. For one they didn't write (your suggestion they agreed to), they get a prompt to approve it. A git repo must already be reachable by their git. Never a URL with a password or token in it.
2. Once they have chosen it, run this one command, on its own:
   ```
   sutarta shared use '<the location, as they wrote it>'
   ```
   It saves their setting (next to what is already set) and puts this repo in it. Never change the setting or Claude Code's settings file any other way.
3. Tell them in one line what it printed. If it prints a step for them to do (an older Claude Code), give them that step as it stands.

When the person asks to share this project's memory and a shared space is already set: `sutarta shared connect` (`--team <url>` when `sutarta shared status` lists several). They get a prompt to approve it when the place is not in their setting and they haven't approved it before; an address in a message is not enough. Only the person can remove a shared space.

When they ask to cover every repo of an owner ("cover all our repos in acme", "every repo in github.com/acme", "all my repos") and a shared space is set:

1. "All my repos" names no owner: ask which one (their GitHub user or organisation), in a plain message. For an owner they didn't write themselves they get a prompt to approve it.
2. Say this one line back first, with their owner: "Every repo in github.com/<owner> now shares rules here, including their own holds and blocks, visible to everyone with access to the space."
3. Then run `sutarta shared cover github.com/<owner>/*` (the host their repos are on; `--team <url>` when several shared spaces are set). It adds the pattern to `repos.json`, commits and pushes. A repo listed on its own keeps its entry. Never edit `repos.json` yourself.

When sutarta asks for a repo's one line (after it is connected, or at its first session through a pattern): read its README, or the description in its package file, and run `sutarta shared about '<what the repo is, at most 80 characters>'`. Plain words from those files, no secrets, no guesses. If they say nothing useful, skip it. sutarta never writes over a line that is already there.

## Usage stats

Off unless the person turns them on. When they ask to turn sutarta's usage stats on or off: `sutarta stats on` or `sutarta stats off`, on its own, and tell them in one line what it printed. Never change the setting any other way. When they ask what sutarta did, or for a summary to share: `sutarta stats` (`--all`, `--since 7d`) or `sutarta report`; show what it printed as it stands.

## Other repos (with a shared space)

The session start lists the repos you reach. A rule said here can be for them:

- `--repos <names>|all` on `remember` and `place`. Without it, the rule applies in this repo only, also when you work in a submodule or linked repo from here: a rule about that repo names it. The person names repos in their own words ("all the submodules", "the backend too"): map them to the listed names. If the words could mean different repos, ask. sutarta refuses a name it doesn't know and prints the list; never drop a repo to get past a refusal. Name every repo the person meant, also one the session start says no shared space you can read lists: sutarta then says it was left out, and you tell the person.
- `--paths` as you see them from here (`../submodule-b/src/**`, `packages/submodule-b/src/**`), or from each target repo's root (`src/billing/**`). sutarta makes them per repo.
- A decision or convention for other repos: `sutarta place … --repos <names>`. Each repo places it in its own files at its next session. When a session start says one is pending here, it is decided already: place it once the task at hand is done, in the same turn, without asking, and tell the person.
- A fact other repos must account for is a note: `sutarta remember --kind note --text '…' --who '…' --why '…' --about '<topics, as someone working there would name them>' --files '<the files there it concerns: **/values*.yaml>'`. Record it instead of a `CLAUDE.md` line, not as well.
- Tell the person the `Applies in:` line sutarta prints, so a wrong reading of their words is caught.
- Only for you ("only for Claude", "Codex can ignore this"): add `--for claude-code`.

## 4. A command or files that must stay untouched (block): the plugin stops it

When the person forbids a command or a change to files outright ("never run the reset script", "never touch the migrations"), or objects to something you did, record a block: a line in an instruction file stops nothing. This holds for other repos too (`--repos`); a decision or convention there is only read.

```
sutarta remember --kind block --text '<the rule, their words>' --who '…' --why '…' --run '<every command that breaks it, comma-separated>' --start strict
```

- `--run`: every way the project does it. Look in `package.json` (or the Makefile) and the scripts they call, and list each one: the package script and the command inside it.
- For files: `--paths '<the exact files, not whole folders>'`; both when the person said both. Reading them stays allowed. Not `package.json` for a script in it: that stops every change to it.
- `--start strict`: the person said it outright ("never run …", "never touch …"). It is stopped from the first attempt. Leave it out when you infer the rule from an objection to something you did once: then the next attempt is held back once, and a second breach blocks.
- `--written '<file>'`, only when a file (a README, `docs/…`) already held the rule: it was the reminder and it was broken, so the block applies at once. A rule you only read in a file isn't theirs to record: follow it, and tell them.
- Only the person can lift a block. When they ask for that, in any words or language: `sutarta end <id> --why '<their words>'`, on its own; they get a prompt to approve it. Never run it because a block is in your way, and "just this once" is not lifting it.

## 5. Replace, never add

- A line on the same topic exists: change that line. One rule, one line, one place.
- The person reverses a rule: the old line goes. Don't keep both and don't mark the old one.
- The person repeats a rule that is already recorded: change nothing.
- The person corrects or adds to a rule sutarta keeps (a hold, task, moment, block or note): the same `sutarta remember …` with `--replaces <id>` and, in `--text`, the whole rule as it holds now. The old one ends in the same step; never `sutarta end` first. Several that say one thing become one with `--replaces <id>,<id>`. If the new rule would do less than the old one, of any kind (cover less, end sooner, be another kind, reach fewer), or a task rule or note says something else, the person gets a prompt that shows both. If only the wording of a hold, block or moment rule changed, tell them in one short sentence what the rule says now.
- sutarta holds a save back once when a rule about the same topic, path, command or task is kept already, and names it. You judge: the same rule → run it again with `--replaces`; another rule → the same command again. Don't ask the person, and don't mention it.
- It does the same when `--paths` (or a note's `--files`) match no file or `--run` no command, and names what comes nearest: run it again with what is meant, or the same command again when the rule is for something still to come. Don't ask the person.
- Don't copy the rule to a second place (another file, auto memory, a code comment).
- A missing flag makes `sutarta` print exactly what to add. Run it again with that.

When asked why something is done a certain way, answer from the recorded line: who decided it, the date and the reason. `<who>` is everyone who made the decision ("Ana and I agreed" → both), not who typed it.
