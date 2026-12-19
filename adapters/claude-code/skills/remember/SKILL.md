---
name: remember
description: Record what should outlast this task. Use when the person, in passing or directly, states a decision, convention, rule, hold, deadline or correction about the project ("we agreed…", "from now on…", "always…", "never…", "leave X alone until…", "you missed…"), reverses or repeats one, or when a command failed because of how the project really works. Also for rules meant for other repos, and when the person wants their repos to share rules (a shared space), or mentions another repo of theirs while none is set. Records it once, in the right place, with who said it, when and why, without asking first unless sutarta says to ask. Not for facts that only matter to the current task, and never for secrets.
---

# Record it once, in the right place

Record it now, in this turn, without asking first: the person sees the edit and can undo it. When sutarta's output says to ask the person, ask them and wait for their answer.
Never record a secret (a key, token, password or `.env` value), even when the person says it in passing. Tell them the value isn't kept. Record the rest only if it still says something useful without it, naming the secret instead ("the staging DB password").
If it only matters for the task at hand, or it is already recorded as it stands, record nothing and say so in one line. A remark that holds for a time ("just for today", "until Friday") is not only for the task at hand: it is a hold, ending then (a task or moment rule said for a while gets the same `--until`).
`--why` is the reason the person gave, in their words. If they gave none, `--why none`. Never supply one yourself, however obvious it seems: a guess comes back later as their reason. Having said it before, or being annoyed about that ("I've asked for this already"), is not a reason: `--why none` unless they also said why. sutarta refuses a reason that isn't in what they said.

If `sutarta` is not found, the plugin was loaded or updated during this session: ask the person to restart Claude Code and say nothing was saved. Don't record it anywhere else.

Run each `sutarta` command plainly on its own. Use literal arguments and quote patterns such as `'src/**'`. Leave out variables, wrappers, pipelines and redirects. Verify the target before asking to change it. Claude Code prompts for approval for changes beyond adding a rule or preparing its placement. If declined, stop. Never copy or reuse a token.

## 1. Pick the kind

| It is | Kind | Example |
|---|---|---|
| A choice the team made | `decision` | "we agreed to stop using library X" |
| How things are done here | `convention` | "tests sit next to the code" |
| How the project really works, learned from a failure | `lesson` | "build before running the tests" |
| Hands off something until a condition is met | `hold` | "leave the header alone until the redesign is merged" |
| Only for one kind of task | `task` | "every hotfix also gets a changelog line" |
| Only at one moment | `moment` | "run the linter before any commit" |
| A command that must never run, or files that must never change, said outright; or a rule you broke and the person objects ("again?!") | `block` | "never run the reset script: it wipes the data" |
| A fact other repos must account for (with a shared space) | `note` | "sessions are short now; the UI should warn before logging out" |

## 2. Lasting kinds (decision, convention, lesson): ask where it goes, then make the edit

A decision or convention the person wants in **the shared space, for the team, or for all their repos** is one shared rule, not lines in files:

```
sutarta place --kind convention --text '…' --who '…' --why '…' --repos all
```

(or `--repos <names>` for some of them). It writes nothing into any repo: sutarta gives the rule to Claude in every repo it covers. Make no edit, and propose no `CLAUDE.md` line and no pull request for it, in this repo or another. A flow that must happen before an action ("only mark the PR ready after…") is a task rule with `--trigger` and `--repos all` (section 3).

Otherwise the rule is for this repo, in its files:

```
sutarta place --kind decision --text '<the rule, one sentence, their words>' --who '<names; me = the person you are talking to>' --when '<today | yesterday | YYYY-MM-DD>' --why '<the reason they said, or none>' --where '<folder, or all>'
```

- Use single quotes around each value.
- `--where`: the folder the rule is about, or `all` for the whole project.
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
sutarta remember --kind hold --text '…' --who '…' --when '…' --why '…' --until '<what ends it>' --paths '<folder>/**'
sutarta remember --kind task --text '…' --who '…' --why '…' --task '<the kind of task, in the words people use>' --also '<other ways people ask for it, comma-separated>' --trigger '<command that does it, e.g. git tag>' [--until '<when it ends>']
sutarta remember --kind moment --text '…' --who '…' --why '…' --before '<command, e.g. git commit>' --run '<command that must run first>' [--until '<when it ends>']
```

- `--until`: what ends it (a hold always has one; a task or moment rule only when it was said for a while: "just for today" → `--until 'end of today'`), in plain words, with the branch name as git knows it ("the new-header branch is merged"), the tag it will get ("v2.0.0 is tagged"; a name that isn't a plain version goes in quotes), or the day ("end of today", "until friday"). A merge or a tag with no branch or tag named is refused: name it, or leave it out and lift the rule later with `sutarta end`.
- A flow that must happen before an action ("wait for the review comments before marking the PR ready") is a task rule with `--trigger` (here `gh pr ready`), not a moment rule: a moment rule needs a command to run first.
- `--paths`: the files or folders it covers (globs, comma-separated; a single file is fine).
- `--task`, `--also`: a request gets the rule when it has every word of `--task` or of one `--also` wording ("cut a release" / "ship, publish a version, tag a version").
- `--before`: the command itself (`git commit`, not "any commit"); `--run` may chain steps with `&&`, and all of them must run.
- `--files '<globs>'` (moment or task): when the rule applies only to a change that touches some files ("before a commit that touches the migrations" → `--files 'db/migrations/**'`). A change that touches none of them is not stopped: a moment rule at a commit is judged by the files it takes, at a push by the commits it sends; a task rule by the whole change (the branch's commits and what is not committed yet; on the default branch, everything since the last tag); when sutarta can't tell, it applies. Leave it out when the rule is for every change.

Don't also write these to `CLAUDE.md`: there they would never end and would load everywhere.
When the person lifts a hold or drops a rule: `sutarta end <id> --why '…'` (`sutarta list` shows the ids). If it says the id names two rules, ask the person which one and add `--in` as it lists them.

## When sutarta asks you to save or skip

At the end of a turn sutarta may say "decide: save or skip" with what it noticed. Decide, then answer in one line: what you saved, or "Not saved: <why>".

- **Save** only what the person said or the failure showed, never a guess, and record it now with this skill; don't ask first. A remark that holds for a time ("just for today", "until Friday", "until X is merged") outlasts the task: it is a hold with that end.
- **Skip** when it only concerned this task, or it is already recorded as it stands.
- **A lesson** (a command failed, then something else worked): save it only if the next session would hit the same failure because of how this project works. `sutarta remember --kind lesson … --failed '<the command that failed>'`, or a `place` line: the step and the command it must come before, as a plain rule with no condition the next session can't check (not "on a fresh checkout"), with the reason and no value from the output. A typing mistake, a one-off, or a fix that is now part of the code: skip.
- **"The person said this before"**: said again after a skip, it is most likely a rule. Skipped a second time, or skipped as already recorded, it is not asked about again.

## Shared space: rules across repos

A shared space is a folder or git repo where the person's repos keep rules together. One holds any number of rules. The person never types a command or a setting for it: you set it up.

When they ask to share rules with other repos, or mention another repo of theirs ("the backend too", "same in the deploy repo") and `sutarta shared status` says none is set:

1. If they haven't named one, ask in a plain message (not with a question tool): "Which folder or git repo should your repos share rules in? A folder such as `~/sutarta-space` stays on this machine; a git URL also reaches your other machines and teammates." They have to write the location themselves: a "yes" to your suggestion isn't enough, and sutarta refuses a place they didn't name. A git repo must already be reachable by their git. Never a URL with a password or token in it.
2. Once they have named it, run this one command, on its own:
   ```
   sutarta shared use '<the location, as they wrote it>'
   ```
   It saves their setting (next to what is already set) and puts this repo in it. Naming it is their yes: they aren't asked again, also for git. Never change the setting or Claude Code's settings file any other way.
3. Tell them in one line what it printed. If it prints a step for them to do (an older Claude Code), give them that step as it stands.

When the person asks to share this project's memory and a shared space is already set: `sutarta shared connect` (`--team <url>` when `sutarta shared status` lists several). Only the person can remove a shared space.

When they ask to cover every repo of an owner ("cover all our repos in acme", "every repo in github.com/acme", "all my repos") and a shared space is set:

1. The owner must be in their own words. "All my repos" names none: ask which owner (their GitHub user or organisation), in a plain message.
2. Say this one line back first, with their owner: "Every repo in github.com/<owner> now shares rules here, including their own holds and blocks, visible to everyone with access to the space."
3. Then run `sutarta shared cover 'github.com/<owner>/*'` (the host their repos are on; `--team <url>` when several shared spaces are set). It adds the pattern to `repos.json`, commits and pushes. A repo listed on its own keeps its entry. Never edit `repos.json` yourself.

When sutarta asks for a repo's one line (after it is connected, or at its first session through a pattern): read its README, or the description in its package file, and run `sutarta shared about '<what the repo is, at most 80 characters>'`. Plain words from those files, no secrets, no guesses. If they say nothing useful, skip it. sutarta never writes over a line that is already there.

## Usage stats

Usage stats are off by default. When asked, run `sutarta stats on` or `sutarta stats off` on its own and let Claude Code ask for approval. Explain that `off` deletes all saved counts and timings on this machine. To stop counting but keep previous data, the person can turn off collection in `/config`. Never change the setting any other way. For a summary, run `sutarta stats` (`--all`, `--since 7d`) or `sutarta report` and show what it printed.

## Other repos (with a shared space)

The session start lists the repos you reach. A rule said here can be for them:

- `--repos <names>|all` on `remember` and `place`. Without it, the rule applies in this repo only, also when you work in a submodule or linked repo from here: a rule about that repo names it. The person names repos in their own words ("all the submodules", "the backend too"): map them to the listed names. If the words could mean different repos, ask. sutarta refuses a name it doesn't know and prints the list; never drop a repo to get past a refusal. Name every repo the person meant, also one the session start says no shared space you can read lists: sutarta then says it was left out, and you tell the person.
- `--paths` as you see them from here (`../submodule-b/src/**`, `packages/submodule-b/src/**`), or from each target repo's root (`src/billing/**`). sutarta makes them per repo.
- A decision or convention for other repos: `sutarta place … --repos <names>|all` (section 2): one shared rule, no file edit anywhere. A shared rule a session start gives you is decided already: follow it, and don't copy it into files. Only when the person asks to have it in this repo's files: `sutarta place --from <id> --where <folder>|all`, and make the edit it prints. When they say it doesn't hold in this repo: `sutarta place --from <id> --decline '<their words>'`.
- A session start may also list conventions as "not yet in this repo's instruction files" (an earlier version left them to be placed). They are decided already: place each once the task at hand is done, in the same turn, without asking (the same `place --from`), and tell the person.
- A fact other repos must account for is a note: `sutarta remember --kind note --text '…' --who '…' --why '…' --about '<topics, as someone working there would name them>' --files '<the files there it concerns: **/values*.yaml>'`. Record it instead of a `CLAUDE.md` line, not as well.
- Tell the person the `Applies in:` line sutarta prints, so a wrong reading of their words is caught.
- Only for you ("only for Claude", "Codex can ignore this"): add `--for claude-code`.

When you hand the saving to another agent, tell the person what it saved, where it applies (the `Applies in:` line), and what is not done. A save that failed is said as failed.

## 4. A command or files that must stay untouched (block): the plugin stops it

When the person forbids a command or a change to files outright ("never run the reset script", "never touch the migrations"), or objects to something you did, record a block: a line in an instruction file stops nothing. This holds for other repos too (`--repos`); a decision or convention there is only read.

```
sutarta remember --kind block --text '<the rule, their words>' --who '…' --why '…' --run '<every command that breaks it, comma-separated>' --paths '<the exact files it protects>' --written '<the file that already says so, if any>' --start strict
```

- `--run`: every way the project does it. Look in `package.json` (or the Makefile) and the scripts they call, and list each one: the package script and the command inside it.
- `--paths`: the exact files it protects, not whole folders. Reading or copying them stays allowed.
- `--start strict`: the person said it outright ("never run …", "never touch …"). It is stopped from the first attempt. Leave it out when you are inferring the rule from an objection to something you did once: then the next attempt is held back once, and a second breach blocks.
- `--written`: the file that already held the rule (a README, `docs/…`). It was the reminder and it was broken, so the block applies at once.
- Only the person can approve lifting a block. Explain which block would end and who it affects. “Just this once” leaves the block in force.

## 5. Replace, never add

- A line on the same topic exists: change that line. One rule, one line, one place.
- A shared rule that changes: `sutarta end <id> --why '…'`, then record the new one.
- The person reverses a rule: the old line goes. Don't keep both and don't mark the old one.
- The person repeats a rule that is already recorded: change nothing.
- Don't copy the rule to a second place (another file, auto memory, a code comment).
- A missing flag makes `sutarta` print exactly what to add. Run it again with that.

When asked why something is done a certain way, answer from the recorded line: who decided it, the date and the reason. `<who>` is everyone who made the decision ("Ana and I agreed" → both), not who typed it.
