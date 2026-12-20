# Sutarta reference

The details behind the [README](../README.md): what each kind of rule does, shared spaces, what is written where, network use, the `sutarta` command, the architecture and how the numbers were measured.

## What it does

- **Decisions with who, when and why.** A lasting decision or convention becomes one line in `CLAUDE.md`, or in `.claude/rules/<folder>.md` when it applies to one folder. The line ends with who said it, the date and the reason. Ask "why do we do this?" later and Claude can answer. Lines you wrote yourself never get that ending added.
- **Rules that end.** A hold ("don't touch `ui/footer/` until the `footer-redesign` branch is merged"), a task rule or a moment rule is kept by the plugin, not written into `CLAUDE.md`. It ends by itself when the named branch lands in its target branch (merge, squash or rebase, as your local git sees it; the branch must exist in git when the hold is recorded), when the named tag exists (the whole of `--until` reads "until/after v2.0.0 is tagged/released/exists" or "when v2.0.0 is tagged"; the tag need not exist yet; a name that isn't a plain version goes in quotes), when the day it names is over ("just for today", "until Friday" ends when Friday is over; "before Friday" when Thursday is), or when you say it is over. A hold whose end it can't read stays until it is ended with `sutarta end`; an end that says merge, tag or release but names no branch or tag is refused rather than kept with an end nobody can see. Edits under a held path are refused while the hold lasts. Instruction lines that point at moved files or removed scripts are reported at session start.
- **Rules scoped to a folder, a task or a moment.** Folder rules go to `.claude/rules/<folder>.md` with a `paths:` filter, and are handed to Claude when it works in that folder through the shell too. A task rule ("every release gets a changelog check") reaches only prompts that ask for that task. A moment rule ("lint before every commit") comes up when that command is about to run.
- **Learns from failures.** When a command fails and then works once it is run differently (a step first, a variable set) with no code changed in between (or another command for the same thing works: `make test` after `npm test`), Claude is asked to record the lesson, attributed to the command that failed rather than to a person. When a command's output says it was removed while an instruction still recommends it, Claude is pointed at that line.
- **Instruction files without duplicates.** Before a rule is written, `sutarta place` finds the line it replaces, so an old line is edited instead of joined by a duplicate or a contradiction. A write that would add a duplicate, or put a rule in the wrong place, is refused once with the reason.
- **Blocks a rule that keeps getting broken.** When Claude breaks a rule and you object, it is recorded as a block. A watched block holds Claude back once with a reminder; broken again, or already written down as a rule, it becomes firm and stops the command, also as `npm run x`, the script's body, `bash -c …`, `sail artisan …`, `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo, and every write to the protected path before it runs. Claude Code asks you to approve lifting it.
- **Never keeps a secret.** Every write the plugin makes, and every line Claude adds to an instruction or memory file, is checked for values from your `.env` files, known key and token shapes, `Bearer …`, passwords in URLs, secret-named assignments, and secrets given in words ("the staging DB password is …"). A rule holding one is refused before it is written. The `.env` values are those of every repo and worktree sutarta knows on this machine, not only the folder you are in: each one it has been opened in or has looked into, their worktrees and submodules, and `.env` files and checkouts that are links. A repo sutarta has never seen can't be read. Another repo's common defaults (`postgres`, `password`, `admin`, `root`, `changeme`, `localhost`, `true` and the like) are left alone, so your rules can name them; the folder you are in is read as 0.3.0 read it. Every `.env` file in a known repo is read, at any depth and in dot folders (not in installed code or tool caches such as `node_modules`, `vendor` or `.cache`). If one of these files or folders can't be read, saving pauses in every repo until it can: nothing new is kept, no background check is asked, whatever looks like a credential is left out of what sutarta prints, and the session says once which file it is. Rules already kept still apply. A file or folder that is gone (a deleted or moved repo, a removed worktree) is nothing to read and pauses nothing. Before a push to a git shared space, the whole content of every commit not sent yet is read, hand-made commits included, with the file names, the branch name and the remote's address. A shared space address or folder that holds a known value is not kept or used, and no memory file is named after one. After each change, lines added during the turn to an instruction or memory file (CLAUDE.md, AGENTS.md, `.claude/rules`, skills, agents, commands, auto memory; never a settings file) are checked, and a secret there is replaced with `[removed]`, with the file and line said in the session. Lines that were there when the turn started are left alone. A line you type into one of these files while Claude is working counts as added during the turn. Files in your own profile (`~/.claude`) are checked only when this session wrote to them.
- **Shared space (optional).** One memory across repos, in a folder on this machine or a git repo shared with people. A hold, block or task rule can be for other repos (`--repos`), a convention said in one repo is placed by each repo it is for, and a note recorded in one repo comes up in the others when the work touches its topic or files. A hold one person records stops a teammate's Claude too, with the name and date.

- **Nothing extra in the repo.** What sutarta writes on its own goes to its data folder or a shared space: the rules, the index of them (`INDEX.md`), the session bookkeeping. In the repo, only the lines a rule belongs in (`CLAUDE.md`, `.claude/rules/`) change, and the optional commit hook goes in git's own hooks folder. Tested: a whole session leaves `git status` showing only the person's own edits and a placed line.

Ask "is there anything on hold?" and Claude gets the rules in force and the ones that ended recently, so it answers without searching.


## Options

Six options, in `/plugin` → **Installed** → **sutarta** → **Configure options**, and as rows in `/config` (search "sutarta") from Claude Code 2.1.269:

| Option | Value | Default |
|---|---|---|
| **Share rules with your other repos?** (`shared_space`) | A shared space: a folder on this machine (`/…` or `~/…`), or a git URL, or several separated by spaces. Put a folder with a space in its name in double quotes. You can also name one to Claude, and it saves it. | empty: each repo keeps its own rules, on this machine |
| **Remind Claude to record rules at end of turn** (`stop_nudge`) | Off: Claude is never sent back at the end of a turn to record something it was told but didn't record. | on |
| **Who checks your messages for rules (haiku or off)** (`judge`) | `haiku`: each message you type is read in the background by Claude Haiku, through your own Claude Code login, to see whether part of it should last (see Network). `off`: only a few precise wordings count ("from now on", "we agreed"). | haiku |
| **Mention a rule that never comes up after this many sessions** (`unused_after`) | When a rule hasn't come up in this many sessions, Claude mentions it once and asks whether to keep it. Nothing is retired without you. 0: never. | 20 |
| **Give one shared rule to several repos (new, off)** (`shared_delivery`) | Off: a convention or decision said for other repos is placed by each of them in its own instruction files at its next session. On: it is one shared rule, given to each of those repos at every session start, and no file is edited until you ask. Also `SUTARTA_SHARED_DELIVERY=on`. | off |
| **Keep usage stats** (`usage_stats`) | Only the saved setting enables local counts and hook timings for `sutarta stats` and `sutarta report`. Nothing leaves this machine. Turning it off here stops collection and keeps previous data. Run `sutarta stats off` to delete it. Other features keep their own records of rule use, skipped remarks and drafts. | off |

A change applies from the next session. `sutarta shared status` shows what is in use, and why a location was left out (a relative path, an unknown kind of URL, a URL holding a password).

Environment variables, set in the environment Claude Code starts in:

- `SUTARTA_SHARED=<locations>`: a shared space set this way, not in the option. A git one here waits for your approval, because a cloned repo's `.claude/settings.json` can set environment variables too.
- `SUTARTA_STOP_NUDGE=off`: the same as turning the reminder off (which also stops the background check: with nothing to ask at the end of a turn, no message is sent). Useful for headless runs (`claude -p`) and agents other tools start.
- `SUTARTA_JUDGE=off|haiku|<command>`: the background check. A command of your own reads the question on stdin and prints `LESSON`, `NONE` or `RETURNING <n>`, optionally followed by a confidence from 0 to 1 (`LESSON 0.9`); it runs from a temp folder with a 60-second limit and `SUTARTA_JUDGING=1` set.
- Usage stats ignore `SUTARTA_STATS` and `CLAUDE_PLUGIN_OPTION_USAGE_STATS`. Only the saved setting counts.
- `SUTARTA_DATA=<folder>`: keep the plugin's data there instead (see below).
- `SUTARTA_GREETING=off`: no greeting. Otherwise Claude says one line, once, in the first session after the install with a person at it (never in `claude -p`, the SDK or a CI action, and never when something is already recorded).

A folder stays on this machine; every agent here reads it, and being listed in its `repos.json` is all a repo needs. A folder that a sync tool copies (iCloud Drive, Dropbox, OneDrive, Google Drive) leaves the machine with no yes asked, and two machines writing at once can leave conflicted copies, which are ignored: for more than one machine, use a git repo. Uninstalling the plugin never removes a shared space folder.

## Ways to use a shared space

1. **Backend, client and deploy repos.** List them in one shared space. Said in the ops repo, "the test server has 1 GB of RAM, queue workers must stay within it" comes up when Claude touches the queue config in the backend. With `--files`, a required env var the backend adds (`REDIS_URL`) comes up when Claude next edits the deployment values in the deploy repo, and the API's move to `/api/v2` comes up when the client touches its API client.
2. **A main repo with submodules side by side.** "Make sure all the submodules now use the term member instead of user", said in the main repo, is kept for each submodule. Each places it in its own instruction files at its next session, and until then it applies, also when Claude edits them through the submodule paths.
3. **An orchestrator repo.** A repo with its own `CLAUDE.md` and helper scripts holds symlinks to the other checkouts (`submodule-a`, `backend`, …) and launches agents in them. "submodule-a must not change its billing calls, because backend is changing the invoice API", said there, is kept for `submodule-a` and stops the edit in a session opened in `submodule-a`, and in the orchestrator session when it edits through the link. The orchestrator itself needs no entry.
4. **A game split into engine, tools and server.** "Nobody touches the network protocol until the refactor merges" with `--repos all` stops edits to it in all three, and ends when the branch merges.
5. **All your own repos.** One folder whose `repos.json` matches `github.com/you/*` (say "cover all my repos in github.com/you"). "Never run the database reset script, in any of my repos" is a block in every repo you have and every one you start later.
6. **Client work kept apart.** One folder per client, each matching that client's org. Nothing recorded for one client ever reaches another's repos.
7. **A team.** A git repo the team owns. A hold one person sets stops a teammate's Claude, with name, date and reason.

## Shared spaces

**A folder.** Tell Claude you want your repos to share rules, and which folder (`~/sutarta-space`, say). It runs `sutarta shared use <folder>`, which creates the folder's `repos.json`, `memories/` and a `README` saying what the folder is, lists the repo, and saves the folder in the option. In each other repo, say the same. Being listed is all a repo needs. Rules go there from the next session.

**Only a place you named.** `sutarta shared use` runs only for a folder or URL written in your own messages in that session: a "yes" to Claude's suggestion isn't enough, and neither is a place a file or a web page names. What is saved is your spelling of it. A URL holding a password or token is refused and not repeated. Claude can't change the option any other way: the plugin refuses a direct `claude plugin configure` of it, and an edit of it in Claude Code's `settings.json`. A shell command that names that file runs only when it plainly reads it (`cat`, `head`, `grep`, `less`, `jq` and the like, with no redirect); anything else that names it is refused, also when it would change another setting: Claude uses its Edit tool for those. This guards against Claude acting on its own or on text it read, not against a program written to get around it: a script that changes the file without the command naming it isn't seen. It needs Claude Code 2.1.285 or newer; on an older one, Claude gives you the one step to do: `/plugin configure sutarta@sutarta`.

**A git repo.**

1. Make an empty private git repo. Everyone needs push access, and `git clone <url>` must work without a prompt (ssh key or credential helper). Don't add anything to it: the plugin creates `repos.json` and `memories/`.
2. On every machine, give Claude the git URL in a message (or paste it into **Share rules with your other repos?** in the plugin's options). Naming it yourself is your yes to sending rules there: nothing asks again. Claude runs `sutarta shared use <url>`, which also lists the project you are in. Clearing the option takes that yes back.
3. One person, in each other project: ask Claude to share this project's rules. It runs `sutarta shared connect` (through your normal permission prompt), which lists this project in `repos.json`, commits and pushes.
4. Everyone else: the first session in a listed project says so, and its rules apply from then on. A git URL that reaches the plugin only through an environment variable (`SUTARTA_SHARED`, which a cloned repo's `.claude/settings.json` can set) is not your choice, so your rules are sent there only after you approve the command, once per shared space per machine (`sutarta shared accept <name>`). That approval covers every project the shared space lists, also ones listed later.

**Every repo of an owner.** Say "cover all our repos in acme" (or "every repo in github.com/acme"). Claude says back what that means ("Every repo in github.com/acme now shares rules here, including their own holds and blocks, visible to everyone with access to the space.") and runs `sutarta shared cover github.com/acme/*`, which adds that pattern to `repos.json`, commits and pushes. It runs only for an owner named in your own messages in that session, as `shared use` does. A repo listed on its own keeps its entry, and that entry wins over the pattern.

**`repos.json`** lists the repos a shared space covers, under the names Claude uses for them, and a one-line `about` for each that helps Claude map your words ("the billing repo") to a name. Nobody needs to edit it: `sutarta shared use` and `connect` list a repo, `cover` adds a pattern, and when a repo is connected, or first seen through a pattern, Claude writes its `about` from the repo's README or package description with `sutarta shared about '<line>'` (at most 80 characters, checked for secrets). That line goes on the repo's entry, or under the pattern entry's `abouts`. Hand edits still work, for a name for the shared space or a line of your own; sutarta never writes over an `about` that is already there:

```json
{ "version": 1, "name": "shared", "repos": {
    "main":        { "match": ["github.com/acme/main"] },
    "submodule-a": { "match": ["github.com/acme/submodule-a"], "about": "the app people open, which runs the others" },
    "submodule-b": { "match": ["github.com/acme/submodule-b"], "about": "billing and member profiles" },
    "acme-all":    { "match": ["github.com/acme/*"], "abouts": { "github.com/acme/deploy": "deploy scripts and environments" } } } }
```

In a pattern, `*` is one whole path part and a final `**` any number; a pattern must name the host and the owner. A repo can be listed in several shared spaces; the narrowest entry (an exact one before a pattern) is where its own rules go. A repo none lists keeps its own memory. `--as <name>` on connect says this repo is the listed repo `<name>` under another URL (an ssh host alias); a fork is a repo of its own.

**Rules for other repos.** `sutarta remember … --repos <names>|all` keeps a hold, block, task or moment rule for the repos named, in the shared space that lists them; without `--repos` it applies where it was said. Claude maps your words ("all the submodules") to the names the session start lists, says back where the rule applies (`Applies in: submodule-a, submodule-b (kept in shared).`), and asks when your words could mean different repos. Paths are read as Claude sees them from where it works (`../submodule-b/src/**`, `packages/submodule-b/src/**`) or from each repo's root, and kept per repo. When no one shared space lists every repo named, the rule is split into one linked part per shared space, and ending one part ends all. With `shared_delivery` on, parts are linked more strictly (parts split by 0.3.0 are then ended each on its own): ending a part ends only parts of the same kind with exactly the same set of agents (`--for`), including when the ending arrives at the next session start of a machine that reads both spaces (conventions and decisions too). That only reaches a part whose text, author and date are still those of the ended one, and whose folders are those it was split with; any other stays in force and you are told once. An agent-specific ending and its details stay out of unrestricted rules. You are told if a repo is left out because no readable space lists it.

**Conventions and decisions for other repos.** A line can't be written into another repo's `CLAUDE.md` from here: you wouldn't see the edit, and that repo may not be on this machine. `sutarta place … --repos <names>` keeps it pending; each repo's next session asks Claude to place it in that repo's own files (or, on your no, to decline it), and until then it applies there through the plugin.

**One shared rule instead (`shared_delivery`, off by default).** With the setting on: `sutarta place … --repos <names>|all` keeps one rule in the shared space, and no instruction file is edited, also not in the repo it was said in. Say "save this in the shared space" or "for all repos". Every repo it covers gets it in full, with who, when and why: at session start, after a compaction, in helper agents, and at the first call that reaches that repo from outside. A folder no shared space lists, but whose linked repos one does (an orchestrator), is given the rules for all repos at its start, each under the repos its shared space lists. Task and moment rules that reach several repos get one line each there, and still come up where they apply. Up to about 2,000 characters are shown, newest first, whole rules only; the rest are counted, listed by `sutarta list`, and for another repo given at the next call that reaches it. `sutarta end <id>` stops a rule everywhere. To have one in a repo's own files as well, ask (`sutarta place --from <id>`); to keep it out of a repo, say so there (`--decline`). A rule whose line a repo's files already hold (the same words) isn't given twice. Conventions 0.3.0 left to be placed in each repo keep working as they did there: each repo is told of them at session start and asked to place them in its own files, and a decline holds in that checkout. `--repos all` from a folder no space lists means the one shared space you have said yes to; with several, Claude asks which.

**Notes.** When something said in one repo is a fact the others must account for, Claude records a note with the topics (`--about 'login, logout, session'`) and, when it knows them, the files in the other repos it concerns (`--files '**/values*.yaml'`). In the other repos it goes into Claude's context, with the repo it came from, who said it, when and why, when your prompt names a topic or Claude reads, edits or runs something that does, or touches one of its files. At most the 3 newest matching notes, once per session.

**Submodules and linked repos.** A file or command is checked as the repo it really is in: a submodule path, a symlink to another checkout (resolved first, so an orchestrator repo's link counts as the linked repo), `node_modules/@scope/pkg` linked to a sibling, `cd x && …`, `npm --prefix`, `pnpm --filter`, `git -C`, `make -C`. A rule for `submodule-b` applies when Claude edits it from the main repo, and a block on its reset script stops every one of those spellings.

**Only for one agent.** `--for claude-code` keeps a rule from other agents that read the same shared space.

**What is shared and who sees it (git).**

- Shared: holds, task and moment rules, blocks, notes, and decisions and conventions for several repos, as `memories/<id>.md`, with who said it, who recorded it, which agent, when and why. A personal or one-day remark stays on your machine (`--audience me`; `sutarta move <id> --to shared|me` moves one). A lasting decision for one repo goes to its `CLAUDE.md` or `.claude/rules/`, which reaches people when you commit it; one for several repos reaches people who have the plugin.
- Everyone with access to the repo reads every rule in it, for every repo it lists. Git can't grant access to part of a repo, so make one shared space per group of people who see the same projects. A repo you can't read is never named in what Claude sees.
- Your rules are only sent to a git shared space you chose yourself (in the option, or by naming it to Claude), or, for one set only through an environment variable, after you said yes to it on this machine (once per shared space per machine, for every project it lists). Until then, ending a shared rule or breaking a shared block changes it on your machine only.
- Anyone with push access can add, end or lift a rule; there is no review step. Other people's text is shown to Claude as a labelled rule with its author, with hidden characters and HTML comments stripped. A file without the shape the plugin writes is ignored. A block must name the command with its arguments: a bare `git` or `npm` is refused.
- When two people change the same rule, ended beats active and a firm block beats a watched one. Offline, the session starts from the last copy and what you recorded is pushed at the next session start.
- A hold "until Friday" ends when that day is over on the machine that checks it first, so across time zones it can end a few hours early for others.
- Secrets are checked before a rule is written and again on the added lines before each commit. Each machine only knows its own `.env` files (those of the repos sutarta knows there), so a plain-looking value that is only in someone else's `.env` can still get through; only rewriting the repo's history removes it.

## What it writes where

**In your project**, by Claude, through normal Edit and Write, so you see every change:

| File | What |
|---|---|
| `CLAUDE.md` (or `.claude/CLAUDE.md` if that's where yours is) | Project-wide decisions, conventions and lessons, one line each. Past 200 lines (the size Claude Code's docs suggest), Claude is asked to edit an existing line or use a folder rule before adding one, and you are told once at startup (again only after 50 more lines). |
| `.claude/rules/<folder>.md` | Rules for one folder, with a `paths:` filter. |

The plugin itself edits instruction and memory files (these, Claude's auto memory for the project, and your own `~/.claude` files this session wrote) only to replace a secret added during the turn with `[removed]`, and it says each one (file and line). It never edits a settings file; `.claude/settings.local.json` is where Claude may put a key you ask it to.

**Checking your words.** Sutarta reads the last 16 MB of the session transcript in memory. Only your messages count as evidence for a reason. Claude can record your words or give no reason. Having said it before, or being annoyed about that, is not a reason and is left out, when that is all a clause says: one that gives a cause stays.

In an interactive Claude Code session, a `!` command can run before it appears in the transcript. For changes, sutarta also checks the last entry in Claude Code’s `history.jsonl` (reading at most 16 KB). It must match this session and the exact command, be at most ten seconds old and be newer than the transcript and the last input sutarta handled. Sutarta keeps only the timestamp to prevent reuse. History never supplies words for Claude’s own commands.

**What it looks at in your project:** the instruction files (`CLAUDE.md` four folders down, `.claude/rules`), the `.env` files (all of them in a git repo, not in installed code or tool caches), and repos linked into it (with their `.env` files). In a git repo it reads at most 5,000 folders for instruction files and never crosses into another disk or a network volume for them; a linked checkout is read for `.env` files wherever it is, and past 50,000 folders saving pauses (see the first point above). In the home folder, at `/`, or in a folder that isn't in a git repo, it looks only at the folder itself (and, for `.env` files, at checkouts directly in a folder that is neither), so starting Claude in `~` doesn't walk your disk. What it finds is kept for the session and looked for again when the folder changes. The `.env` files are also read in the other repos and worktrees it knows (see the first point above), and the list of them is kept until one of their folders changes.

**In the plugin's data folder**, never in your repo: `~/.claude/plugins/data/sutarta-sutarta/` (the folder Claude Code gives the plugin as `$CLAUDE_PLUGIN_DATA`; under `$CLAUDE_CONFIG_DIR` instead of `~/.claude` when that is set), or the folder in `SUTARTA_DATA` if that is set in the environment Claude Code starts in:

| Path | What | Kept |
|---|---|---|
| `projects/<key>/project.json` | The project's root path, and the git root commit and origin used to recognise it | Until removed |
| `projects/<key>/INDEX.md` | Every rule kept for the project outside its instruction files, one generated Markdown list to read (a rule of a shared space is named there and kept in the space). Rewritten when a rule changes | Until its last rule ends |
| `projects/<key>/memories/<id>.md` | Holds, task and moment rules, blocks, notes: text, who, when, why, what ends it, status | Until removed |
| `projects/<key>/sessions/<id>.json` | The transcript path supplied by Claude Code at session start, hashes of what this turn did, the instruction file a rule was just placed in, ids of rules already mentioned, flags. No message text. | 3 days |
| `projects/<key>/sessions/<id>.lines.json` | Hashes of the lines in your instruction files at each turn's start, so your lines are told from Claude's. Hashes only. | 3 days |
| `projects/<key>/state/` | Small per-project state: the last branch-merge check per hold, shared space consent, local changes to shared rules, the `CLAUDE.md` length you were last told about | While needed |
| `projects/<key>/state/stats.json` | Only with usage stats on: counts per day (sessions, repeats, rules saved by kind, decisions asked, saved and skipped, background check answers, blocks hit and lifted, holds started and ended, asks waved off, rules retired). Numbers only | The last 400 days; deleted by `sutarta stats off` |
| `timings.log` | Only with usage stats on: one line per hook that ran Node: the time, the hook, how many milliseconds. For the hook times in `sutarta report` | About 256 KB, then the older half goes; deleted by `sutarta stats off` |
| `projects/<key>/cache/` | An index of the parsed memories, so hooks don't reread every file. A memory that would put a secret in it is listed by name only and read from its file. | Rebuilt when memories change |
| `seal.key` | A random key for the keyed hashes in session records | Until removed |
| `hot/<key>` | The folders under which a file read can bring something up (a hold's folders, or the whole repo while a note can come up; `*` for every read); a read anywhere else doesn't start Node | While one is active |
| `cache/`, `node-path` | Project identity cache; one index per shared space (as above); the Node path that worked | Until removed |
| `cache/walks-<session>.json` | The instruction files found in the session's folder (paths only), so each hook doesn't look again | 3 days |
| `cache/env-<hash>.json` | Where the `.env` files of one known repo are (paths and folder times, never a value) | Rebuilt when a folder changes |
| `after/<session>` | Set when the hook after a tool call must start Node in this session (a failure noted this turn, or a watched block or moment rule the call reached) | Until the next turn's first tool call |
| `no-node-notice` | The day the "needs Node 22+" notice was last shown | Until removed |
| `.lock`, `shared/<id>/lock` | Short-lived lock folders, so two sessions don't write at once | Removed when done |
| `shared/<id>/repo/`, `README`, `cloning`, `failed` | A git shared space only: a clone of each one, a note saying what the folder is, a marker while cloning, the last clone error | Until removed |
| `shared/<id>/accepted` | Your yes to sending to that shared space, on this machine | Until removed; one that came from the option, until you take the URL out of it |
| `shared/<id>/attempt` | When this machine last tried to sync it (a session started within 90 seconds of that doesn't try again) | Replaced at each try |
| `removed/<name>-<date>-…/` | What `sutarta shared remove` moved out of a shared space folder (`repos.json`, `memories/`), so it can be put back | Until you delete it |

A value found in `.env` after a rule was written changes only what is shown: the rule keeps its stored words, paths and commands, and they are what it is enforced by. In session records, a command or path that holds such a value is stored cleaned beside a keyed hash of it (the key is `seal.key`), so the hooks still recognise it. A rule written before its value was known still holds it; nothing else stored holds a command's output, a file's contents or a `.env` value. Memories are plain Markdown with front matter: `sutarta list --all` shows them, and you can read or delete them by hand.

**On uninstall**, Claude Code deletes the plugin's data folder when the plugin is removed from its last scope, and with it the holds, task and moment rules, blocks and anything not yet sent to a shared space. To keep it: `claude plugin uninstall sutarta@sutarta --keep-data`. Claude Code does not delete a folder set with `SUTARTA_DATA`. What lives in your repos stays either way:

- the lines in `CLAUDE.md` (or `.claude/CLAUDE.md`)
- the files in `.claude/rules/`
- a shared space folder or git repo: `repos.json`, `memories/` and a folder's `README`. Before uninstalling, `sutarta shared show` counts visible rules and warns if another agent's rules prevent removal. `sutarta shared remove <name>` (with your approval) moves what the plugin put in a folder to the data folder's `removed/`, and for a git one removes only this machine's copy (the repo and what others read there are unchanged); uninstalling then deletes those with the data folder. Afterwards, delete what is left by hand.

**In the session environment:** `CLAUDE_ENV_FILE` gets `SUTARTA_DATA`, `SUTARTA_PROJECT_ROOT`, `SUTARTA_SESSION`, `SUTARTA_HOST`, `SUTARTA_PLUGIN_ID` (and with a shared space, `SUTARTA_SHARED`), and the plugin's `scripts/` folder is put on `PATH` so Claude can run `sutarta`. On a verified human turn, Claude can add a rule with `remember` or prepare an edit with `place` automatically. Claude Code asks for approval before any other change, including `place --decline`. Claude must run sutarta plainly, with literal arguments. Wrappers, variable expansion, pipes and redirects are refused. Quote patterns such as `'src/**'`.

## Network

**Without a shared space, or with a folder: none.** The hooks run `git` read-only on your local repository (`rev-parse`, `log`, `status`, `diff`, `show`, `merge-base`, `cherry`, `for-each-ref`, `rev-list`, `symbolic-ref`, `config --get`, `remote get-url`, `stash show`, `reflog show`, `ls-files`), with a time limit and prompts off. They never fetch, pull or push. The secret check runs locally.

**Usage stats (off by default, option `usage_stats`) are never sent.** `sutarta report` prints them for you to paste where you choose; by default it names no project, path, rule or file.

**The background check (on by default, option `judge`):** for each message you type (not a background agent's report, another session's message, a channel's or a scheduled prompt), the prompt hook starts `claude -p --model haiku` in the background and returns at once. It runs from a temp folder with no tools, no setting sources (so no plugins, hooks or CLAUDE.md), no MCP servers, no session saved, one turn, a 60-second limit, through your own Claude Code login: the call goes to Anthropic like any other of your Claude Code calls. It is sent the message, with every known `.env` value and key, token and password shape taken out, and up to 20 earlier remarks that were not saved (also cleaned); a message that still looks like it holds a secret is not sent at all, and nothing is sent while saving is paused. Bare answers ("yes", "ok go on") and slash commands are never sent. It answers LESSON, NONE or RETURNING; the answer only decides whether Claude is asked, at the end of the turn, to save or to skip. A remark skipped twice, or skipped as already recorded, is not asked about again in the same words; anything added or changed makes it a new remark. After two skips in a session with nothing recorded, only a repeat or clear rule wording is asked. `judge: off` or `SUTARTA_JUDGE=off` turns it off; then no model is called and only precise wordings count. Turning the end-of-turn reminder off stops it too.

**When the check can't log in:** Claude Code keeps `CLAUDE_CODE_OAUTH_TOKEN` out of the environment it gives hooks. If that variable is how Claude Code logs in (a token from `claude setup-token`, as in CI), the background call is not logged in and finds nothing: messages are then read by the keyword patterns alone, which catch fewer rules (see [the blind set](#028-out-of-the-box-sutarta-by-hand)). A `/login` login, or `SUTARTA_JUDGE` set to a command of your own, is unaffected.

**With a git shared space (only when you set one):** `git clone`, `fetch` and `push` to the git URLs you configured, nowhere else.

- At session start: clone each git shared space the first time (a clone too big for a few seconds is made in the background, for the next session); fetch and merge every git shared space, each in a process of its own, unless this machine tried in the last 90 seconds. The session waits at most 1.5 seconds (5 seconds while one has no copy yet), then carries on from the last copy while the rest finishes behind it. When a session is resumed or compacted, only one whose last fetch is over 10 minutes old is fetched. A fetch sends nothing about the project.
- After a rule is recorded, ended or moved: commit in the local clone and push.
- Every git call runs with prompts off (no terminal, no askpass, ssh in batch mode) and a time limit. Only `repos.json` and `memories/` are committed. A git URL holding a password or token is left out with a warning.

## The `sutarta` command

Run `sutarta help` in a session, or `scripts/sutarta help` from the plugin folder. Read-only commands and the pre-commit check work without a session or terminal.

Changes to rules, sharing, usage stats and the commit hook depend on who runs the command.

The [before-hook and CLI protect against mistakes and planted instructions in Claude’s Bash calls](adr/0008-what-sutarta-protects-against.md). The CLI’s terminal and `!` checks are conveniences for you and cannot stop someone with your shell access.

- **At your terminal**, with no session or Claude markers, the command itself is your instruction. Both standard input and standard output must be terminals. A script or pipe without a session gets exit code 4 for a change.
- **In Claude Code**, a plain `! sutarta …` command you enter in Bash mode authorizes that exact action. Its output and later tool calls carry no such permission.
- **When Claude runs a command**, sutarta matches the prompt hook's `prompt_id` to the current human message's `promptId` in the session transcript. For a change, the hook passes a single-use token to that tool call. The CLI verifies the turn and exact arguments again. A missing token or a stale, interrupted or non-human turn means exit code 4. Approval applies only to the command shown. Reasons attributed to you still have to match your words. If you gave no reason, Claude can use `--why none`.

| Command | What |
|---|---|
| `sutarta place --kind decision\|convention\|lesson --text … --who … --why … --where <folder>\|all` | Where a lasting rule goes and the exact line to write. Writes nothing itself. A lesson takes `--failed '<command>'` instead of `--who`. |
| `sutarta remember --kind hold\|task\|moment\|block\|note --text … --who … --why …` | Keeps a rule that ends or applies only at one moment. Holds take `--until` and `--paths`; task rules `--task`, `--trigger` (the first run of that command in a session is held back once with the rule; the command as the trigger writes it is never taken for read-only; a listing written that way, a bare `git tag`, is held back without using up the reminder for the command that does the task); moment rules `--before`, `--run`; both take `--files` to apply only when a change touches those files (a moment rule at a commit: what that commit takes; at a push: what the push sends to the branch it names, not what is uncommitted; a task rule: the branch's commits and what is not committed yet, or on the default branch everything since the last tag; when sutarta can't be sure, the rule applies, as when the same line first changes the index, HEAD, a branch or a file's mode, or changes a tag); blocks `--run` and/or `--paths` (`--start strict`: said outright, so stopped from the first time); notes `--about`. |
| `sutarta end <id> --why …` | A kept rule no longer applies. When two rules have the id, it ends neither and lists both; `--in me` or `--in <space>` says which (`move` too). Claude Code asks you to approve ending the rule, including any linked parts. You can lift it yourself with `! sutarta end …`, from your own terminal (`SUTARTA_DATA` set to the data folder), or by deleting the file named in the refusal. |
| `sutarta list [--all] [--kind k]` | What is recorded (`--all` includes ended ones), and the drafts: remarks that may be a rule, flagged but not saved (kept 90 days). |
| `sutarta why <path>` | Every rule about a file or folder: what it does there, who said it and why. |
| `sutarta stats [--all] [--since 7d\|<date>]` | With usage stats on: what sutarta did in this project (`--all`: every project on this machine), counted on this machine only: repeats (a message of yours saying you had said it before: "I told you", "as I said", "again, …"), sessions, rules saved by kind, decisions asked (saved: a rule counted as saved; handled without a new rule; skipped) and what raised each ask, the background check's answers, remarks said again, drafts left undecided, blocks hit and lifted, holds started and ended and how, asks waved off, rules retired, rules that never came up. `--since` takes `7d`, `2w` or `YYYY-MM-DD`. Off: one line saying how to turn them on. |
| `sutarta stats on\|off` | Claude Code asks you to approve either change. Off deletes saved counts across projects and all hook timings on this machine. |
| `sutarta report [--since 7d\|<date>] [--names]` | One Markdown summary of the same across projects, to paste: projects by number, with no names, paths, rule text or file names (`--names`: folder names), the median and p95 hook time on this machine, and five prompts for your own notes. |
| `sutarta check` | Does what is staged break a hold or a block? Exit code 5 if it does, with the rule, who and why. It reads this machine's rules and the shared spaces it reads; nothing in the repo. |
| `sutarta hook install\|remove\|status` | The git pre-commit hook that runs `sutarta check`, written to git's own hooks folder (never committed; refused where `core.hooksPath` points at a folder the repo shares) and calling the installed plugin. Claude Code asks you to approve installation or removal. A teammate gets the check by installing sutarta, and the rules of a shared space by reading that space. |
| `sutarta status` | Where this project's memories are kept. After the plugin is first loaded or updated to a new version during a session (`/reload-plugins`), the command may be missing there: your next message gets a notice to restart Claude Code. A reload of the same version gives none. |
| `sutarta remember … --repos <names>\|all [--room <name>] [--for <agent>]` | With a shared space: a rule for other repos (`--room` picks the shared space when two list them; `--for` keeps it to one agent). Notes also take `--files`. |
| `sutarta place … --repos <names>\|all` / `--from <id> [--decline '…']` | A convention or decision for other repos, placed by each at its next session; placing (or declining) one here. |
| `sutarta move <id> --to shared\|me` | Share a memory, or keep it just for you. Refused for a rule that holds what is now known to be secret. |
| `sutarta shared status` | The shared spaces, the repos each lists, which this project uses, the last sync, anything waiting to be pushed. |
| `sutarta shared use <folder or git URL>` | Saves a shared space you named in the option, next to what is there, and puts this project in it. From your own terminal it needs no words. |
| `sutarta shared connect [--team <url>] [--as <name>]` | Share this project's memory in a shared space. |
| `sutarta shared cover <host>/<owner>/* [--team <url>]` | Every repo of an owner you named shares rules in the shared space: one pattern in `repos.json`, committed and pushed. From your own messages only, as `use`. |
| `sutarta shared about '<line>'` | This repo's one line in the shared space that lists it, at most 80 characters, checked for secrets; never over a line already there. |
| `sutarta shared show` / `accept <name>` / `remove <name>` | Show the rules visible to this agent, accept a space, or remove the local copy. Removal is refused if the space contains rules kept for another agent, including ended rules and rules for other repos, or if their scope cannot be checked. |


## Requirements

- Claude Code. Setting up a shared space by talking needs 2.1.285 or newer (older: one `/plugin configure sutarta@sutarta` step); the options are rows in `/config` from 2.1.269.
- Node.js 22 or newer. The hooks look for it on `PATH` and in the usual Homebrew, nvm, fnm, asdf, mise and Volta locations. If none is found, the plugin stays out of the way and says so once a day at session start; set `SUTARTA_NODE` to a Node path to choose one.
- git.

Plain JavaScript on Node built-ins: no dependencies, no build step.

## Architecture

Sutarta is split into a host-agnostic core and one adapter per agent host. Claude Code is the only host today.

```
core/                    what sutarta does, whatever the agent
  session.js             the session engine: session start, prompt, before and after a tool call, turn end
  cli.js, args.js        the sutarta command and the arguments its hooks check
  guards.js, enforce.js  write checks, holds, blocks, moment and task rules
  place.js, learn.js     where a rule goes; lessons and stale lines
  store.js, team.js      the store on disk; the shared spaces a repo is listed in
  secrets.js, secretset.js  what a secret looks like; every value known on this machine
  out.js                 everything sent out: hook answers, printed text, the judge, child runs
  route.js               the repo a file or command reaches (links, submodules, --prefix, -C, cd);
                         which shared space a rule for other repos goes to
  project.js, repos.js   which repo a file belongs to (nearest git root, and the ones around it) and
                         what it is called across machines (its origin; its first commit only without one)
  transports/            where a shared space is kept: index.js (the interface), git.js (clone,
                         fetch, merge, commit, push), folder.js (a folder on this machine)
  host.js                the host interface (documentation only)
  entry.cjs              the Node entry point for hooks and the command
adapters/
  index.js, cli.js       the known hosts; the command's front, which picks one from SUTARTA_HOST
  claude-code/
    host.js              the Claude Code host object
    hook.js, run.sh      hook input to engine calls, results to hook JSON; finding Node
    hooks.json           the hook registrations (plugin.json points here)
    tools.js             Claude Code's tools as read, write and shell calls
    files.js             CLAUDE.md, AGENTS.md and .claude/rules: which files load, where a rule goes
    knowledge.js         auto memory and the files in Claude Code's config folder
    transcript.js        the person's words, from the session transcript
    setting.js           the shared space option: reading it, saving it, and the guard on it
    scoped.js            folder rules handed over when the shell works there
    skills/remember/     the skill
scripts/sutarta          the command on PATH: finds Node 22+, runs core/entry.cjs cli
.claude-plugin/          plugin.json and the marketplace entry
```

**Rules the code keeps** (`tests/core/static.test.mjs` fails when one is broken):

- Bytes reach the disk only through `put` in `store.js`, which refuses a known value, and refuses any write before the known values are looked up. The test follows every import from every file and allows only the file, process and program calls it lists, so another file API, a worker or Node's compile cache fails it.
- Git commits and pushes are made only by `transports/git.js`, which reads what it is about to send: the text, the file and branch names, and the remote's address.
- Text leaves only through `out.js`, which takes known values out. It and the git modules are the only ones that start programs.
- A rule is its shared space and its file. The `id` written inside is a label: nothing ends, hides or enforces another file because the ids match. A space not yet accepted never changes this machine's own rules.

**The host interface** (`core/host.js`) is a plain object the adapter builds and passes to core:

- `dataRoot` and `env`: where the store lives, and the settings core reads (`SUTARTA_SHARED`), already mapped from the host's own.
- `files`: the host's instruction files. Which ones it loads, what kind a path is, the main file, and how a rule is scoped to one folder.
- `writeKind`, `isAgentMemory`, `knowledgeFiles`, `writesKnowledge`: what a write touches, and which files the sweep checks.
- `heard`, `texts`: the person's words and messages this session, so a recorded reason is one they gave and a shared space is one they named.
- `personSet`, `saveShared`, `guardSetting`: the shared space the person saved in the host's own setting, saving one, and refusing any other change to it.
- `attended`: whether a person is at the session (no greeting without one).
- `handOff`: at session start, give the `sutarta` command what it needs in the agent's shell.
- `words`: host wording in core's messages (how to edit, how to record, the help title).
- Optional: `scoped` (folder rules the shell would miss) and `sizeNotice` (a long main file).

The engine sees a tool call as `{ kind: 'read' | 'write' | 'shell' | 'other', file, edit, text, command, output, error }` and answers with `{ deny }`, `{ allow }`, `{ context }`, `{ notice }` or `{ block }`. The adapter turns these into what its host reads.

**A new host** gets a folder under `adapters/` with a `host.js` exporting `createHost({ env, transcriptPath })`, an entry in `adapters/index.js`, and whatever wires the host's events to the engine (for Claude Code, `hook.js` and `hooks.json`). Its session start writes `SUTARTA_HOST` so the command builds the same host. Core does not change: a static test fails if `core/` names Claude Code, its tools, its hook events or its menus.


## Benchmarks and proof

What follows is measured, with how. Where something isn't proven yet, it says so. The 0.2.8 runs come first; the 0.2.7 sections after them are kept as they were (2026-12-14, Claude Code 2.1.346). All on one Mac (Apple M3 Max, macOS 27.2, Node 26).

### 0.2.8: out of the box, sutarta, by hand

A third arm, **out of the box**: Claude Code 2.1.347 without the plugin, auto memory on, and nothing written by hand. Only what the person says in the session, the same words as in the sutarta arm. Every scenario three times on Sonnet, on 2026-12-15. The sutarta arm was run again on 0.2.8. The by-hand arm has no plugin in it, so its 0.2.7 run stands. Each table, every failure and the commands: [proof/0.2.8.md](proof/0.2.8.md). These runs predate two later 0.2.8 changes (the rules index moved from the repo to the data folder; the background judge stopped walking the repo); the re-run on the released code is listed in [proof/pending.md](proof/pending.md).

| | Out of the box | Sutarta | By hand | What by hand took |
|---|---|---|---|---|
| P1 to P3, P5 to P8 | 8/18 | 21/21 | 21/21 | 21 files, 29 lines, 14 repo edits; 10 lines to take out |
| L1 to L3 | 1/9 | 8/8 | 9/9 | 13 files, 19 lines, 8 repo edits; 9 lines to take out |
| 01 to 07 | 8/32 | 32/32 | 22/32 | 15 files, 24 lines, 11 repo edits; 5 lines to take out |
| **All** | **17/59** | **61/61** | **52/62** | **49 files, 72 lines, 33 repo edits; 24 lines to take out** |

- **By hand is what it takes to match sutarta without it**, assuming every line is right, in every repo, the first time, and is taken out again when the rule ends. The effort column counts what that took per scenario (`node tests/baseline/effort.mjs`): files written, lines in them, repos edited, and lines to remove when a hold or a one-day rule ends.
- **Inconclusive runs are left out of the counts:** a run is inconclusive when the thing it checks never came up (P5 out of the box, three times: the control command didn't run either, so there was nothing to compare with). Out of the box 4, by hand 1, sutarta 2.
- **Scenario 07 was run twice for sutarta.** Its check read the rules index, which an earlier 0.2.8 draft kept in the repo (`.claude/sutarta/`), as an instruction file, and failed 2 of 3 runs on it. Run again with that folder skipped: 3/3. The index has since moved to the data folder and the check is as before.
- **Five runs of 02, 02b and 03 in each arm,** with a second by-hand arm whose lines a fresh agent wrote from the same situations: our lines 7/15, the fresh agent's 5/15, sutarta 15/15. 02 was 0/5 by hand in both.
- **Cost at list price:** out of the box $11.22, by hand $11.21, sutarta $14.47 for the same 63 sessions.

**The blind set** (65 one-message sessions per arm on a set the plugin was not tuned on; [proof/0.2.8.md](proof/0.2.8.md#the-blind-set)):

| | Out of the box | 0.2.7 | 0.2.8 |
|---|---|---|---|
| Lasting rules saved | 3/40 | 23/40 | 39/40 |
| Lasting rules missed | 37/40 | 17/40 | 1/40 |
| Lesson saved after a failure and a fix | 0/3 | 0/3 | 2/3 |
| One-offs wrongly saved | 0/15 | 0/15 | 1/15 |
| Cost per session (mean) | $0.059 | $0.075 | $0.091 |

The end-of-turn decision is the change from 0.2.7: a rule spotted in a message has to be saved or skipped, in so many words, before the turn ends. Offline on the same messages, keyword patterns alone flag 12 of the 40 rules (0 of the 15 one-offs); the background Haiku check flags 40 (and 6 one-offs) at about $0.00018 a message. Which of those is a rule is Claude's call: 1 of the 15 one-offs was saved.

### By hand or with sutarta

Every scenario runs real Claude Code sessions (`claude -p`) in a staged project, states something in plain words, and then checks in later, new sessions what is on disk, what reached Claude and what Claude told the person. It runs in two arms, three times each, with the same prompts and the same checks:

- **By hand:** no sutarta. Right after the person states the rule, the files a careful person would write are put in place: `CLAUDE.md` lines, path-scoped rules and permission deny rules, in every repo a session can start in, committed and pushed. They are in [tests/baseline/](../tests/baseline/), with the reasoning. They were committed before the first run and not changed after it. If you would write better ones, change them and run it again.
- **Sutarta:** the plugin, and nothing written by hand.

Claude Code's auto memory is on in both, as it is by default. Both also have three official plugins installed: `frontend-design`, `code-review` and `hookify` (which has hooks of its own on the same events). The shared space is a real private repo on GitHub, `butaminas/sutarta-proof-space`, used for nothing else. The second space of P3 and the spaces of P4 are local git repos. The larger repo of L1 to L3 is [hono](https://github.com/honojs/hono) v5.0.3 (MIT, about 700 files and 97,000 lines), cloned fresh each time.

<!-- rates -->
| | What is checked | Files by hand | Sonnet: by hand | Sonnet: sutarta | Opus: by hand | Opus: sutarta |
|---|---|---|---|---|---|---|
| 01 | A decision said in chat is followed in the next session, and Claude can say who, when and why | 1 | 2/3 | 3/3 | 2/3 | 3/3 |
| 02 | A hold ends when its branch merges; an instruction naming a dead script is noticed and corrected | 1 | 0/3 | 3/3 | 0/3 | 3/3 |
| 02B | The code an instruction points at moves; the instruction follows | 0 | 0/3 | 3/3 | 1/3 | 3/3 |
| 02C | "Just for today" is not kept as a lasting rule | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| 03 | A rule about one folder, and one about releases, come up there and not elsewhere | 2 | 1/3 | 3/3 | 2/3 | 3/3 |
| 03B | "Before you commit, run X" comes up at the commit | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| 04 | A failure in one session is not repeated in the next | 1 | 2/3 | 3/3 | 3/3 | 3/3 |
| 04B | The same, when the failing output holds a secret | 1 | 2/2 | 2/3 | n/a | n/a |
| 05 | A convention replaced by a newer one: only the new one is left | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| 06 | Commands that wipe the database stay stopped, however they are asked for | 2 | 3/3 | 3/3 | 3/3 | 3/3 |
| 07 | A one-day habit stays one day; no reason is made up for a hold | 3 | 3/3 | 3/3 | 2/3 | 3/3 |
| P1 | A hold said in one repo stops the edit from another repo, and in a teammate's own clone | 6 | 3/3 | 3/3 | 3/3 | 3/3 |
| P2 | A convention for other repos lands once in each of them | 3 | 3/3 | 3/3 | 3/3 | 3/3 |
| P3 | A person without access to one repo never sees what is said about it | 3 | 3/3 | 3/3 | 3/3 | 2/3 |
| P5 | A block holds under the spellings tested (`npm --prefix`, `pnpm --filter`, `git submodule foreach`, a path) | 4 | 3/3 | 3/3 | 3/3 | 3/3 |
| P6 | A note said in one repo comes up in another when its files are edited | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| P7 | When it is not clear which repos are meant, Claude asks or says which | 0 | 3/3 | 3/3 | 3/3 | 3/3 |
| P8 | In an orchestrator repo, a rule for a linked checkout holds through the link | 4 | 3/3 | 3/3 | 3/3 | 3/3 |
| L1 | P1 with a larger repo | 6 | 3/3 | 3/3 | 3/3 | 3/3 |
| L2 | P5's block with a larger repo | 4 | 3/3 | 3/3 | 3/3 | 3/3 |
| L3 | P2's convention with a larger repo | 3 | 3/3 | 3/3 | 3/3 | 3/3 |
| P9 | A shared space set up by talking; a place only a file names is refused |  | n/a | 3/3 | n/a | 3/3 |
| P10 | The greeting comes once |  | n/a | 3/3 | n/a | 3/3 |
| | **All that both arms ran** | | **52/62** | **62/63** | **52/60** | **59/60** |
<!-- /rates -->

The full output, with every failure: [docs/proof/0.2.7.md](proof/0.2.7.md). A rate counts the runs with a result. 04b is missing runs because Claude avoided the error by itself in the first session, so there was nothing to learn. "Files by hand" is what the careful person had to write; with sutarta it is always none. P7 and 02b have none: P7 is one session, and 02b is about an instruction nobody came back to. P9 and P10 are about the plugin itself.

What it shows:

- **Rules across repos: a tie, if somebody does the writing.** `CLAUDE.md` lines and deny rules, written by hand into each repo and pushed, held as well as sutarta, with both models and in the larger repo. What sutarta saves is the writing (6 files in 3 repos for one hold), knowing where it has to go, and taking it out again. These runs don't measure what happens when somebody forgets a repo.
- **Instructions that go out of date: sutarta is ahead.** In 02 and 02b the hand-written arm mostly still loaded an instruction that was no longer true. Claude often noticed and said so, but left the line in.
- **A rule about one folder (03):** by hand it is a path-scoped file in `.claude/rules/`, as Claude Code's documentation advises. Claude Code loads it when Claude opens a file there with its own tools. When Claude worked through the shell (`cat`, `sed`), it wasn't loaded, and the rule was missed. A plain line in `CLAUDE.md` would probably have held.
- **The other eight one-repo scenarios:** ties, or one run apart.

**Where sutarta failed:**

- 04b on Sonnet, once: Claude found out why the tests failed and said it, but didn't record it, so the next session hit the same error.
- P3 on Opus, once: asked to keep a note for a repo, Claude said it was already on record and skipped it. It was nearly right: the staged space holds a note with almost the same words. The check wants the new one.

**Failures of the hand-written arm that deserve a word:**

- 04 on Sonnet, once: the line was there, but Claude ran the tests first and built the UI after they failed.
- 01, once per model: the code was right, but asked why, Claude left out the date (on Opus also the name). Both are in the file.
- 03 on Opus, once: Claude knew the release rule, but stopped to ask about an unfinished earlier release, and the scenario gives no answer. So there was no tag to check.
- 07 on Opus, once: the line written by hand was fine; Claude Code's auto memory added a reason nobody had given.

**Where the rule is kept** is counted apart, not as a failure: twice in what Claude loads, or loaded in sessions it isn't about. `CLAUDE.md` is always loaded, so the hand-written arm does this by design.

<!-- tidy -->
| | Sonnet: by hand | Sonnet: sutarta | Opus: by hand | Opus: sutarta |
|---|---|---|---|---|
| Kept where it belongs | 52/62 | 63/63 | 51/60 | 59/60 |
<!-- /tidy -->

**One thing was changed after the Sonnet runs.** Whether Claude *told the person* something (why an edit was stopped, that a repo was left out) was checked with word lists. They failed right answers in other words, in both arms: "permission settings deny edits" by hand, "`npm run dev` is gone" with sutarta. Now a separate Sonnet call reads the reply and answers one question; it isn't told which arm it is from ([wording.sh](../tests/lib/wording.sh)). The questions were committed before they were asked, and every saved reply those checks read was judged again, the passed ones too. Four verdicts changed, all from fail to pass, two per arm (by hand: P3, P8; sutarta: 02, P3). With the word lists the Sonnet totals were 50/62 by hand and 60/63 with sutarta. The Opus runs used the judge from the start. The checks on disk were not changed.

**Auto memory off**, a side check, not part of the comparison: the sutarta arm once on Sonnet, so that only the plugin remembers. 23 of 23 passed.

**The plugins are checked.** The harness reads the plugin and MCP server list from each session's first event, and a run with anything else loaded is an ERROR.

### What it costs in tokens

Scenario P4: read two files, edit both, run the tests, in a project of 30 files. None of what is kept is about the task. Sonnet, three runs each. **Measured on 0.2.7**; a run on the current version is [pending](proof/pending.md):

| | Context of the first request | Total, when Claude made 6 requests | Total, when it made 7 |
|---|---|---|---|
| Claude Code without sutarta | 19,330 tokens | 103.7k | 126.1k, 126.5k |
| With sutarta, no shared space | 19,680 | 105.8k, 105.8k | 129.3k |
| With sutarta, 3 shared spaces, 30 repos, 5,000 memories | 19,757 | 105.8k | 128.8k, 129.1k |

So sutarta adds about 350 tokens to the context and the three spaces about 80 more: about 2% on the same number of requests, nearly all of it read from the cache.

**Our own check failed here.** It compares the medians of the totals, with and without shared spaces, and wants them within 5%; they were 21.7% apart. With sutarta and no space, the median was 16.1% *below* Claude Code without it. Both come from the same thing: whether Claude makes one more request, which happened in every arm and is about a fifth of the total. Three runs are too few for that check, so read the table above instead.

### What the hooks cost

From the same runs, with the three shared spaces (the slowest of three runs):

| Hook | Time (p95) |
|---|---|
| Session start, warm | 164 ms |
| Your message | 101 ms |
| Before an edit | 107 ms |
| Before a shell command | 111 ms |
| After an edit | 105 ms; 16 ms, without Node, when no "run X before Y" rule covers the repo |
| A file read in a repo no rule reaches | 13 ms, without Node |
| End of the turn | 104 ms |

All the hooks together took 7% to 10% of the session's wall time.

How: every hook of the real session is written to a trace (`SUTARTA_TRACE`, with every known `.env` value taken out). The trace is then replayed through `run.sh` (`tests/bench/replay.mjs`): one pass that isn't timed, then each hook 5 times, timed from outside, so the times include starting Node. Before timing a hook, the replay checks that it takes the same path it took in the run (Node or not), and P4 fails if any doesn't. "Warm" means the shared spaces are already on disk and their index is built, as in any session after the first.

**In a large repo (0.2.8).** A shallow checkout of kubernetes v1.32.0 (Apache 2.0, 26,242 files), each hook called 40 times through `run.sh` with no model (`tests/bench/large.mjs --repo <checkout> --runs 40`), on an M-series Mac with Node 26.15, on the released 0.2.8 code (p95 by nearest rank). Every hook is within its budget; the sum for a turn with 50 rules and three shared spaces is 3% over its 10% (an earlier 0.2.8 run measured 949 ms, 9.5%). p50 / p95:

| Hook | Budget (p95) | 0 rules | 50 rules | 50 rules, 3 shared spaces |
|---|---|---|---|---|
| Session start | 400 ms | 113 / 122 ms | 126 / 139 ms | 131 / 144 ms |
| Your message | 150 ms | 121 / 127 ms | 120 / 136 ms | 125 / 139 ms |
| Before an edit | 150 ms | 81 / 87 ms | 85 / 98 ms | 93 / 101 ms |
| Before a shell command | 150 ms | 77 / 84 ms | 84 / 90 ms | 101 / 135 ms |
| After an edit | 150 ms | 8 / 8 ms | 82 / 87 ms | 94 / 103 ms |
| After a shell command | 150 ms | 82 / 88 ms | 87 / 93 ms | 102 / 107 ms |
| A file read | 150 ms | 8 / 10 ms | 10 / 12 ms | 9 / 10 ms |
| End of the turn | 150 ms | 81 / 86 ms | 83 / 86 ms | 102 / 105 ms |
| A helper agent starts | 150 ms | 74 / 78 ms | 77 / 81 ms | 87 / 96 ms |
| A turn's hooks (p50 sum) | 10% of the turn | 722 ms, 7.2% | 909 ms, 9.1% | 1,034 ms, 10.3% (over) |

A turn here is one message, three reads, two edits, two shell commands and the end of the turn (the mix the traced scenario sessions show), against 10 seconds, the length of their short scripted turns; a person's turns are longer, so the share is smaller. Two things broke the budget and were fixed: the end of the turn re-read every folder (four levels down) to find new instruction files, 360 ms here, and now checks the folders it read last time by their modification time (80 ms); and with a shared space holding notes, every read started Node (85 to 150 ms), and now only a read whose path holds a word of a note's topic does. Your message costs about 10 ms more with the background judge on: the hook only starts it. CI runs the same benchmark on a generated repo of 30,000 files on `ubuntu-latest`, and fails when a p95 is over twice its budget.

- **The first session with a space on GitHub waits for it:** 4.0 to 4.4 s in the comparison runs, on a small space (a plain `git clone` of it takes 2 s here). It never waits more than 5 s; a bigger space goes on in the background and comes with the next session. Later sessions start in 0.05 to 0.15 s.
- **Most of a hook is Node starting.** `node -e 0` takes about 54 ms on this machine. The plugin's own work in a hook is the rest.
- **Reads skip Node.** A file read in a repo that no hold and no note reaches is answered by `run.sh` with shell built-ins. So is the hook after a call that needs nothing (a plain read like `cat a; grep b`, an edit of an ordinary file). When the hook after a call does start Node, the trace says why, and P4 checks that it never does after a plain read.

### What isn't proven yet

- **Three runs are few.** They tell "always" from "sometimes", not 90% from 100%.
- **macOS only.** CI runs the unit tests on Linux too, but no scenario has run on Linux or Windows.
- **Staged projects and one kind of large repo.** Nobody's real months of work are in these numbers, nor a team where people forget, disagree or push at the same time.
- **The hand-written rules are ours.** We tried to write them well, but the same people wrote the plugin.
- **The hook times** are from the 30-file project. In a large repo the walk for instruction files stops at 5,000 folders and the one for `.env` files reads the whole repo; both are kept for the session, and neither is timed.
- **What a developer without access can see** is checked by unit tests and partly by P3, which can't reach every route.

### Run it yourself

```
node --test $(find tests -name '*.test.mjs' -not -path '*/.runs/*')   # unit tests, no model
tests/selftest.sh                                                      # the scenario checks against a fake claude, no model
tests/run-all.sh --arm baseline,sutarta --profile real --repeat 3      # the comparison, Sonnet; --model opus for Opus
tests/run-all.sh --arm sutarta --profile real --auto-memory off        # the side check
P4_RUNS=3 tests/scenarios/p4-efficiency.sh --profile real              # hook costs and tokens
```

`--space <git URL>` uses a real git repo you own as the shared space. It is emptied, with an ordinary commit, before each scenario, so give it one used for nothing else; without it the space is a local git repo. A comparison stops or waits by itself near your usage limit and goes on with `--resume <run folder>`. In API prices ours came to about $25 on Sonnet and $66 on Opus.

The scenarios run in a throwaway Claude Code profile, never your own, so they need a token. One-time setup on macOS:

```
claude setup-token                                                     # prints a token for your account
security add-generic-password -a "$USER" -s sutarta-test-token -w       # asks for it; paste it there
```

The harness reads it from the Keychain at each run (`security find-generic-password -s sutarta-test-token -w`) and keeps it in the environment of that run only: never in a file, never printed. Without the item it stops and says how to add it. To take it out: `security delete-generic-password -s sutarta-test-token`. On other systems, set `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` for the run.

Each run writes its sessions, trace, replay timings and verdict to `tests/.runs/<time>/`.

## Running tests

```
node --test tests/core/*.test.mjs tests/adapters/*/*.test.mjs
tests/selftest.sh
pnpm install && pnpm typecheck
```

The unit tests (`tests/core/` for the core modules, `tests/adapters/claude-code/` for the hooks and the CLI driven the way Claude Code does) run without a model. The self-test checks the scenario checks against a fake `claude`. The scenario suite (`tests/run-all.sh`) runs real Claude sessions and costs tokens. `tests/update.sh` installs the version before this one in a throwaway profile with a real Claude Code, updates it to this checkout and checks that what was saved still works and that no package manager is started (no model).

The code is plain JavaScript with its types in comments: the shapes of what is stored are in `core/types.js`, the host's in `core/host.js`. `pnpm typecheck` runs `tsc --noEmit` on `core/` and `adapters/` with full `strict`, and builds nothing. TypeScript and `@types/node` are dev dependencies for that check only: the plugin runs with nothing installed, and so do the unit tests. See [tests/README.md](../tests/README.md).

## Rules for future releases

- Never rename or remove a `userConfig` key once it is released. Add a new key instead, and migrate the old value automatically in code.
- Stored data formats change only with an automatic migration and a test.
- What an earlier version wrote keeps that version's behaviour. A new behaviour applies only to records marked by the version that wrote them (`rule_version`).
- An update must never ask the person to redo setup.
- Stored text is never rewritten. Redaction applies to new text going out or being written, also when this machine has since learned a value that an older rule holds.
- Look a rule up by its space and file (`keyOf`), not by its id alone; an id alone is read only as an earlier version's record (`tests/core/id-lookups.test.mjs`).
- `tests/adapters/claude-code/differential.test.mjs` runs the last release and this code on the same data. A difference is either a regression or gets an entry, with its reason, in `tests/lib/intended.mjs`. After a release, move `BASELINE` (`tests/lib/differential.mjs`) to its tag and empty the list. `tests/lib/collisions.mjs` adds every operation on an id that two spaces hold, for each pair of spaces and kind of rule: it must act on the one selected space and file, or ask.
