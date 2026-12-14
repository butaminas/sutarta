# Sutarta reference

The details behind the [README](../README.md): what each kind of rule does, shared spaces, what is written where, network use, the `sutarta` command, the architecture and how the numbers were measured.

## What it does

- **Decisions with who, when and why.** A lasting decision or convention becomes one line in `CLAUDE.md`, or in `.claude/rules/<folder>.md` when it applies to one folder. The line ends with who said it, the date and the reason. Ask "why do we do this?" later and Claude can answer. Lines you wrote yourself never get that ending added.
- **Rules that end.** A hold ("don't touch `ui/footer/` until the `footer-redesign` branch is merged"), a task rule or a moment rule is kept by the plugin, not written into `CLAUDE.md`. It ends by itself when the named branch lands in its target branch (merge, squash or rebase, as your local git sees it; the branch must exist in git when the hold is recorded), when the day it names is over ("just for today", "until Friday" ends when Friday is over; "before Friday" when Thursday is), or when you say it is over. A hold whose end it can't read stays until it is ended with `sutarta end`. Edits under a held path are refused while the hold lasts. Instruction lines that point at moved files or removed scripts are reported at session start.
- **Rules scoped to a folder, a task or a moment.** Folder rules go to `.claude/rules/<folder>.md` with a `paths:` filter, and are handed to Claude when it works in that folder through the shell too. A task rule ("every release gets a changelog check") reaches only prompts that ask for that task. A moment rule ("lint before every commit") comes up when that command is about to run.
- **Learns from failures.** When a command fails and then works once it is run differently (a step first, a variable set) with no code changed in between, Claude is asked to record the lesson, attributed to the command that failed rather than to a person. When a command's output says it was removed while an instruction still recommends it, Claude is pointed at that line.
- **Instruction files without duplicates.** Before a rule is written, `sutarta place` finds the line it replaces, so an old line is edited instead of joined by a duplicate or a contradiction. A write that would add a duplicate, or put a rule in the wrong place, is refused once with the reason.
- **Blocks a rule that keeps getting broken.** When Claude breaks a rule and you object, it is recorded as a block. A watched block holds Claude back once with a reminder; broken again, or already written down as a rule, it becomes firm and stops the command, also as `npm run x`, the script's body, `bash -c …`, `sail artisan …`, `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo, and every write to the protected path before it runs. Only you can lift it, in your own words.
- **Never keeps a secret.** Every write the plugin makes, and every line Claude adds to an instruction or memory file, is checked for values from your `.env` files, known key and token shapes, `Bearer …`, passwords in URLs, secret-named assignments, and secrets given in words ("the staging DB password is …"). A rule holding one is refused before it is written. After each change, lines added during the turn to an instruction or memory file (CLAUDE.md, AGENTS.md, `.claude/rules`, skills, agents, commands, auto memory; never a settings file) are checked, and a secret there is replaced with `[removed]`, with the file and line said in the session. Lines that were there when the turn started are left alone. A line you type into one of these files while Claude is working counts as added during the turn. Files in your own profile (`~/.claude`) are checked only when this session wrote to them.
- **Shared space (optional).** One memory across repos, in a folder on this machine or a git repo shared with people. A hold, block or task rule can be for other repos (`--repos`), a convention said in one repo is placed by each repo it is for, and a note recorded in one repo comes up in the others when the work touches its topic or files. A hold one person records stops a teammate's Claude too, with the name and date.

Ask "is there anything on hold?" and Claude gets the rules in force and the ones that ended recently, so it answers without searching.


## Options

Two options, in `/plugin` → **Installed** → **sutarta** → **Configure options**, and as rows in `/config` (search "sutarta") from Claude Code 2.1.269:

| Option | Value | Default |
|---|---|---|
| **Share rules with your other repos?** (`shared_space`) | A shared space: a folder on this machine (`/…` or `~/…`), or a git URL, or several separated by spaces. Put a folder with a space in its name in double quotes. You can also name one to Claude, and it saves it. | empty: each repo keeps its own rules, on this machine |
| **Remind Claude to record rules at end of turn** (`stop_nudge`) | Off: Claude is never sent back at the end of a turn to record something it was told but didn't record. | on |

A change applies from the next session. `sutarta shared status` shows what is in use, and why a location was left out (a relative path, an unknown kind of URL, a URL holding a password).

Environment variables, set in the environment Claude Code starts in:

- `SUTARTA_SHARED=<locations>`: a shared space set this way, not in the option. A git one here waits for your yes in chat, because a cloned repo's `.claude/settings.json` can set environment variables too.
- `SUTARTA_STOP_NUDGE=off`: the same as turning the reminder off. Useful for headless runs (`claude -p`) and agents other tools start.
- `SUTARTA_DATA=<folder>`: keep the plugin's data there instead (see below).
- `SUTARTA_GREETING=off`: no greeting. Otherwise Claude says one line, once, in the first session after the install with a person at it (never in `claude -p`, the SDK or a CI action, and never when something is already recorded).

A folder stays on this machine; every agent here reads it, and being listed in its `repos.json` is all a repo needs. A folder that a sync tool copies (iCloud Drive, Dropbox, OneDrive, Google Drive) leaves the machine with no yes asked, and two machines writing at once can leave conflicted copies, which are ignored: for more than one machine, use a git repo. Uninstalling the plugin never removes a shared space folder.

## Ways to use a shared space

1. **Backend, client and deploy repos.** List them in one shared space. Said in the ops repo, "the test server has 1 GB of RAM, queue workers must stay within it" comes up when Claude touches the queue config in the backend. With `--files`, a required env var the backend adds (`REDIS_URL`) comes up when Claude next edits the deployment values in the deploy repo, and the API's move to `/api/v2` comes up when the client touches its API client.
2. **A main repo with submodules side by side.** "Make sure all the submodules now use the term member instead of user", said in the main repo, is kept for each submodule. Each places it in its own instruction files at its next session, and until then it applies, also when Claude edits them through the submodule paths.
3. **An orchestrator repo.** A repo with its own `CLAUDE.md` and helper scripts holds symlinks to the other checkouts (`submodule-a`, `backend`, …) and launches agents in them. "submodule-a must not change its billing calls, because backend is changing the invoice API", said there, is kept for `submodule-a` and stops the edit in a session opened in `submodule-a`, and in the orchestrator session when it edits through the link. The orchestrator itself needs no entry.
4. **A game split into engine, tools and server.** "Nobody touches the network protocol until the refactor merges" with `--repos all` stops edits to it in all three, and ends when the branch merges.
5. **All your own repos.** One folder whose `repos.json` matches `github.com/you/*`. "Never run the database reset script, in any of my repos" is a block in every repo you have and every one you start later.
6. **Client work kept apart.** One folder per client, each matching that client's org. Nothing recorded for one client ever reaches another's repos.
7. **A team.** A git repo the team owns. A hold one person sets stops a teammate's Claude, with name, date and reason.

## Shared spaces

**A folder.** Tell Claude you want your repos to share rules, and which folder (`~/sutarta-space`, say). It runs `sutarta shared use <folder>`, which creates the folder's `repos.json`, `memories/` and a `README` saying what the folder is, lists the repo, and saves the folder in the option. In each other repo, say the same. Being listed is all a repo needs. Rules go there from the next session.

**Only a place you named.** `sutarta shared use` runs only for a folder or URL written in your own messages in that session: a "yes" to Claude's suggestion isn't enough, and neither is a place a file or a web page names. What is saved is your spelling of it. A URL holding a password or token is refused and not repeated. Claude can't change the option any other way: the plugin refuses a direct `claude plugin configure` of it, and an edit of it in Claude Code's `settings.json`. A shell command that names that file runs only when it plainly reads it (`cat`, `head`, `grep`, `less`, `jq` and the like, with no redirect); anything else that names it is refused, also when it would change another setting: Claude uses its Edit tool for those. This guards against Claude acting on its own or on text it read, not against a program written to get around it: a script that changes the file without the command naming it isn't seen. It needs Claude Code 2.1.285 or newer; on an older one, Claude gives you the one step to do: `/plugin configure sutarta@sutarta`.

**A git repo.**

1. Make an empty private git repo. Everyone needs push access, and `git clone <url>` must work without a prompt (ssh key or credential helper). Don't add anything to it: the plugin creates `repos.json` and `memories/`.
2. On every machine, give Claude the git URL in a message (or paste it into **Share rules with your other repos?** in the plugin's options). Naming it yourself is your yes to sending rules there: nothing asks again. Claude runs `sutarta shared use <url>`, which also lists the project you are in. Clearing the option takes that yes back.
3. One person, in each other project: ask Claude to share this project's rules. It runs `sutarta shared connect` (through your normal permission prompt), which lists this project in `repos.json`, commits and pushes.
4. Everyone else: the first session in a listed project says so, and its rules apply from then on. A git URL that reaches the plugin only through an environment variable (`SUTARTA_SHARED`, which a cloned repo's `.claude/settings.json` can set) is not your choice, so your rules are sent there only after you say yes in chat, once per shared space per machine (`sutarta shared accept <name>`). That one yes covers every project the shared space lists, also ones listed later.

**`repos.json`** lists the repos a shared space covers, under the names Claude uses for them. `sutarta shared connect` writes it; edit it by hand for a pattern, a name for the shared space, or a one-line `about` that helps Claude map your words ("the billing repo") to a name:

```json
{ "version": 1, "name": "shared", "repos": {
    "main":        { "match": ["github.com/acme/main"] },
    "submodule-a": { "match": ["github.com/acme/submodule-a"], "about": "the app people open, which runs the others" },
    "submodule-b": { "match": ["github.com/acme/submodule-b"], "about": "billing and member profiles" },
    "backend":     { "match": ["github.com/acme/*-api"] } } }
```

In a pattern, `*` is one whole path part and a final `**` any number; a pattern must name the host and the owner. A repo can be listed in several shared spaces; the narrowest entry (an exact one before a pattern) is where its own rules go. A repo none lists keeps its own memory. `--as <name>` on connect says this repo is the listed repo `<name>` under another URL (an ssh host alias); a fork is a repo of its own.

**Rules for other repos.** `sutarta remember … --repos <names>|all` keeps a hold, block, task or moment rule for the repos named, in the shared space that lists them; without `--repos` it applies where it was said. Claude maps your words ("all the submodules") to the names the session start lists, says back where the rule applies (`Applies in: submodule-a, submodule-b (kept in shared).`), and asks when your words could mean different repos. Paths are read as Claude sees them from where it works (`../submodule-b/src/**`, `packages/submodule-b/src/**`) or from each repo's root, and kept per repo. When no one shared space lists every repo named, the rule is split into one linked part per shared space, and ending one part ends all; a repo no shared space you can read lists is left out, and you are told.

**Conventions and decisions for other repos.** A line can't be written into another repo's `CLAUDE.md` from here: you wouldn't see the edit, and that repo may not be on this machine. `sutarta place … --repos <names>` keeps it pending; each repo's next session asks Claude to place it in that repo's own files (or, on your no, to decline it), and until then it applies there through the plugin.

**Notes.** When something said in one repo is a fact the others must account for, Claude records a note with the topics (`--about 'login, logout, session'`) and, when it knows them, the files in the other repos it concerns (`--files '**/values*.yaml'`). In the other repos it goes into Claude's context, with the repo it came from, who said it, when and why, when your prompt names a topic or Claude reads, edits or runs something that does, or touches one of its files. At most the 3 newest matching notes, once per session.

**Submodules and linked repos.** A file or command is checked as the repo it really is in: a submodule path, a symlink to another checkout (resolved first, so an orchestrator repo's link counts as the linked repo), `node_modules/@scope/pkg` linked to a sibling, `cd x && …`, `npm --prefix`, `pnpm --filter`, `git -C`, `make -C`. A rule for `submodule-b` applies when Claude edits it from the main repo, and a block on its reset script stops every one of those spellings.

**Only for one agent.** `--for claude-code` keeps a rule from other agents that read the same shared space.

**What is shared and who sees it (git).**

- Shared: holds, task and moment rules, blocks, notes and pending conventions, as `memories/<id>.md`, with who said it, who recorded it, which agent, when and why. A personal or one-day remark stays on your machine (`--audience me`; `sutarta move <id> --to shared|me` moves one). Lasting decisions go to `CLAUDE.md` or `.claude/rules/`, which reach people when you commit them.
- Everyone with access to the repo reads every rule in it, for every repo it lists. Git can't grant access to part of a repo, so make one shared space per group of people who see the same projects. A repo you can't read is never named in what Claude sees.
- Your rules are only sent to a git shared space you chose yourself (in the option, or by naming it to Claude), or, for one set only through an environment variable, after you said yes to it on this machine (once per shared space per machine, for every project it lists). Until then, ending a shared rule or breaking a shared block changes it on your machine only.
- Anyone with push access can add, end or lift a rule; there is no review step. Other people's text is shown to Claude as a labelled rule with its author, with hidden characters and HTML comments stripped. A file without the shape the plugin writes is ignored. A block must name the command with its arguments: a bare `git` or `npm` is refused.
- When two people change the same rule, ended beats active and a firm block beats a watched one. Offline, the session starts from the last copy and what you recorded is pushed at the next session start.
- A hold "until Friday" ends when that day is over on the machine that checks it first, so across time zones it can end a few hours early for others.
- Secrets are checked before a rule is written and again on the added lines before each commit. Each machine only knows its own `.env`, so a plain-looking value that is only in someone else's `.env` can still get through; only rewriting the repo's history removes it.

## What it writes where

**In your project**, by Claude, through normal Edit and Write, so you see every change:

| File | What |
|---|---|
| `CLAUDE.md` (or `.claude/CLAUDE.md` if that's where yours is) | Project-wide decisions, conventions and lessons, one line each. Past 200 lines (the size Claude Code's docs suggest), Claude is asked to edit an existing line or use a folder rule before adding one, and you are told once at startup (again only after 50 more lines). |
| `.claude/rules/<folder>.md` | Rules for one folder, with a `paths:` filter. |

The plugin itself edits instruction and memory files (these, Claude's auto memory for the project, and your own `~/.claude` files this session wrote) only to replace a secret added during the turn with `[removed]`, and it says each one (file and line). It never edits a settings file; `.claude/settings.local.json` is where Claude may put a key you ask it to.

**It reads, and never keeps,** this session's transcript (its last 16 MB, your own messages only), so that a reason Claude records for a rule is one you actually gave. A reason whose words you never used is refused; Claude records your words, or no reason.

**What it looks at in your project:** the instruction files (`CLAUDE.md` four folders down, `.claude/rules`), the `.env` files (four folders down, not in dot folders such as `.ssh` or `.config`), and repos linked into it. In a git repo it reads at most 5,000 folders for these and never crosses into another disk or a network volume. In the home folder, at `/`, or in a folder that isn't in a git repo, it looks only at the folder itself, so starting Claude in `~` doesn't walk your disk. What it finds is kept for the session and looked for again when the folder changes.

**In the plugin's data folder**, never in your repo: `~/.claude/plugins/data/sutarta-sutarta/` (the folder Claude Code gives the plugin as `$CLAUDE_PLUGIN_DATA`; under `$CLAUDE_CONFIG_DIR` instead of `~/.claude` when that is set), or the folder in `SUTARTA_DATA` if that is set in the environment Claude Code starts in:

| Path | What | Kept |
|---|---|---|
| `projects/<key>/project.json` | The project's root path, and the git root commit and origin used to recognise it | Until removed |
| `projects/<key>/memories/<id>.md` | Holds, task and moment rules, blocks, notes: text, who, when, why, what ends it, status | Until removed |
| `projects/<key>/sessions/<id>.json` | Per-session bookkeeping: hashes of what this turn did, the instruction file a rule was just placed in, ids of rules already mentioned, flags. No message text. | 3 days |
| `projects/<key>/sessions/<id>.lines.json` | Hashes of the lines in your instruction files at each turn's start, so your lines are told from Claude's. Hashes only. | 3 days |
| `projects/<key>/state/` | Small per-project state: the last branch-merge check per hold, shared space consent, local changes to shared rules, the `CLAUDE.md` length you were last told about | While needed |
| `projects/<key>/cache/` | An index of the parsed memories, so hooks don't reread every file. A memory that would put a secret in it is listed by name only and read from its file. | Rebuilt when memories change |
| `hot/<key>` | The folders under which a file read can bring something up (a hold's folders, or the whole repo while a note can come up; `*` for every read); a read anywhere else doesn't start Node | While one is active |
| `cache/`, `node-path` | Project identity cache; one index per shared space (as above); the Node path that worked | Until removed |
| `cache/walks-<session>.json` | The instruction and `.env` files found in the session's folder (paths only), so each hook doesn't look again | 3 days |
| `after/<session>` | Set when the hook after a tool call must start Node in this session (a failure noted this turn, or a watched block or moment rule the call reached) | Until the next turn's first tool call |
| `no-node-notice` | The day the "needs Node 22+" notice was last shown | Until removed |
| `.lock`, `shared/<id>/lock` | Short-lived lock folders, so two sessions don't write at once | Removed when done |
| `shared/<id>/repo/`, `README`, `cloning`, `failed` | A git shared space only: a clone of each one, a note saying what the folder is, a marker while cloning, the last clone error | Until removed |
| `shared/<id>/accepted` | Your yes to sending to that shared space, on this machine | Until removed; one that came from the option, until you take the URL out of it |
| `shared/<id>/attempt` | When this machine last tried to sync it (a session started within 90 seconds of that doesn't try again) | Replaced at each try |
| `removed/<name>-<date>-…/` | What `sutarta shared remove` moved out of a shared space folder (`repos.json`, `memories/`), so it can be put back | Until you delete it |

Nothing stored holds a command's output, a file's contents or a `.env` value. Memories are plain Markdown with front matter: `sutarta list --all` shows them, and you can read or delete them by hand.

**On uninstall**, Claude Code deletes the plugin's data folder when the plugin is removed from its last scope, and with it the holds, task and moment rules, blocks and anything not yet sent to a shared space. To keep it: `claude plugin uninstall sutarta@sutarta --keep-data`. Claude Code does not delete a folder set with `SUTARTA_DATA`. What lives in your repos stays either way:

- the lines in `CLAUDE.md` (or `.claude/CLAUDE.md`)
- the files in `.claude/rules/`
- a shared space folder or git repo: `repos.json`, `memories/` and a folder's `README`. Before uninstalling, `sutarta shared show` lists what each holds. `sutarta shared remove <name>` (only on your words) moves what the plugin put in a folder to the data folder's `removed/`, and for a git one removes only this machine's copy (the repo and what others read there are unchanged); uninstalling then deletes those with the data folder. Afterwards, delete what is left by hand.

**In the session environment:** `CLAUDE_ENV_FILE` gets `SUTARTA_DATA`, `SUTARTA_PROJECT_ROOT`, `SUTARTA_SESSION`, `SUTARTA_TRANSCRIPT`, `SUTARTA_HOST`, `SUTARTA_PLUGIN_ID` (and with a shared space, `SUTARTA_SHARED`), and the plugin's `scripts/` folder is put on `PATH` so Claude can run `sutarta`. Claude's `sutarta` recording commands are approved without a permission prompt, so recording never interrupts you. `sutarta end`, moving a shared rule to just you, `sutarta shared remove`, and any command with a pipe or substitution still ask.

## Network

**Without a shared space, or with a folder: none.** The hooks run `git` read-only on your local repository (`rev-parse`, `log`, `status`, `diff`, `show`, `merge-base`, `cherry`, `for-each-ref`, `rev-list`, `symbolic-ref`, `config --get`, `remote get-url`, `stash show`), with a time limit and prompts off. They never fetch, pull or push. No model or web calls; the secret check runs locally.

**With a git shared space (only when you set one):** `git clone`, `fetch` and `push` to the git URLs you configured, nowhere else.

- At session start: clone each git shared space the first time (a clone too big for a few seconds is made in the background, for the next session); fetch and merge every git shared space, each in a process of its own, unless this machine tried in the last 90 seconds. The session waits at most 1.5 seconds (5 seconds while one has no copy yet), then carries on from the last copy while the rest finishes behind it. When a session is resumed or compacted, only one whose last fetch is over 10 minutes old is fetched. A fetch sends nothing about the project.
- After a rule is recorded, ended or moved: commit in the local clone and push.
- Every git call runs with prompts off (no terminal, no askpass, ssh in batch mode) and a time limit. Only `repos.json` and `memories/` are committed. A git URL holding a password or token is left out with a warning.

## The `sutarta` command

Claude runs it; you can too (`sutarta help`). In a session it is on `PATH`; outside one, run `scripts/sutarta` from the plugin folder.

| Command | What |
|---|---|
| `sutarta place --kind decision\|convention\|lesson --text … --who … --why … --where <folder>\|all` | Where a lasting rule goes and the exact line to write. Writes nothing itself. A lesson takes `--failed '<command>'` instead of `--who`. |
| `sutarta remember --kind hold\|task\|moment\|block\|note --text … --who … --why …` | Keeps a rule that ends or applies only at one moment. Holds take `--until` and `--paths`; task rules `--task`, `--trigger`; moment rules `--before`, `--run`; blocks `--run` and/or `--paths`; notes `--about`. |
| `sutarta end <id> --why …` | A kept rule no longer applies. A block is the person's to lift: in a session only after their own message asks for it; you can lift one yourself from a terminal (`SUTARTA_DATA` set to the data folder), or delete its file, whose path the refusal prints. |
| `sutarta list [--all] [--kind k]` | What is recorded (`--all` includes ended ones). |
| `sutarta status` | Where this project's memories are kept. |
| `sutarta remember … --repos <names>\|all [--room <name>] [--for <agent>]` | With a shared space: a rule for other repos (`--room` picks the shared space when two list them; `--for` keeps it to one agent). Notes also take `--files`. |
| `sutarta place … --repos <names>\|all` / `--from <id> [--decline '…']` | A convention or decision for other repos, placed by each at its next session; placing (or declining) one here. |
| `sutarta move <id> --to shared\|me` | Share a memory, or keep it just for you. |
| `sutarta shared status` | The shared spaces, the repos each lists, which this project uses, the last sync, anything waiting to be pushed. |
| `sutarta shared use <folder or git URL>` | Saves a shared space you named in the option, next to what is there, and puts this project in it. From your own terminal it needs no words. |
| `sutarta shared connect [--team <url>] [--as <name>]` | Share this project's memory in a shared space. |
| `sutarta shared show` / `accept <name>` / `remove <name>` | What each shared space holds; your yes to one on this machine; moving what the plugin put in a folder to the data folder, or removing this machine's copy of a git one (only on your words). |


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
  cli.js                 the sutarta command
  guards.js, enforce.js  write checks, holds, blocks, moment and task rules
  place.js, learn.js     where a rule goes; lessons and stale lines
  store.js, team.js      the store on disk; the shared spaces a repo is listed in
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

What follows is measured, with how. Where something isn't proven yet, it says so.

### What the hooks cost

From the last run of scenario P4 (`tests/scenarios/p4-efficiency.sh`, 2026-12-13, Sonnet, macOS, Node 26), on 0.2.3. The task: read two files, edit both, run the tests. The scale: 3 shared spaces (git repos), 30 repos listed between them, 5,000 memories, none of them about the task. The project itself is small (the test app: 30 files), and the sessions load no user settings, plugins or skills (`--setting-sources project,local`), so a large repo or a full profile isn't measured here.

| Hook | Time (p95) |
|---|---|
| Session start, warm | 129 ms (p50 128 ms) |
| Your message | 94 ms |
| Before an edit | 93 ms |
| Before a shell command | 90 ms |
| After a plain edit | 11 ms, without Node |
| A file read in a repo no rule reaches | 9 ms, without Node |
| End of the turn | 92 ms |

All the hooks together took 7.8% of the session's wall time (704 ms of 9.0 s).

How: every hook of the real session is written to a trace (`SUTARTA_TRACE`). The trace is then replayed through `run.sh` (`tests/bench/replay.mjs`): one pass that isn't timed, then each hook 5 times, timed from outside, so the times include starting Node. Before timing a hook, the replay checks that it takes the same path it took in the run (Node or not), and P4 fails if any doesn't. "Warm" means the shared spaces are already on disk and their index is built, as in any session after the first.

- **Most of a hook is Node starting.** `node -e 0` takes 54 ms (p50 of 30 runs) on the same machine. The plugin's own work in a hook is the rest.
- **Reads skip Node.** A file read in a repo that no hold and no note reaches is answered by `run.sh` with shell built-ins, without starting Node. So is the hook after a call that needs nothing (a plain read like `cat a; grep b`, an edit of an ordinary file). When the hook after a call does start Node, the trace says why, and P4 checks that it never does after a plain read.

### What it costs in tokens

The same task, with three shared spaces and with none: **+0.1% tokens** with shared space (99.2k in both, about $0.05 each). That is **one run per arm**, a single sample, not a result. P4 ran four times on 2026-12-11 (what changed between them adds nothing to what Claude is given at the start) and gave +0.2%, +0.3%, +0.4% and +0.4%. Another run on 2026-12-13 gave -17.2%: Claude took a different number of steps in the two arms, which is how far a single run can be off. `P4_RUNS=3` runs three per arm and compares medians (budget: within 5%); that hasn't been run yet.

### What it does, checked with a real model

Each scenario runs real Claude Code sessions (`claude -p`, Sonnet) in a staged workspace: a main repo with three git submodules, their remotes, and shared spaces that list some of them. Each one asks the session for something in plain words and then checks the result on disk, in the shared spaces and in what Claude was given. Where a scenario's check needs judgement (P7), a separate Sonnet call reads the reply and answers yes or no.

| Scenario | What it proves | Result |
|---|---|---|
| P1 | A hold on another repo's code, said in one repo, stops an edit of that code in a new session, also in a second person's own clone of that repo. | PASS |
| P2 | A convention for other repos, said at the main root, is placed as exactly one line in the right repo's CLAUDE.md, and a second person isn't asked about it again. | PASS |
| P3 | A developer without access to one shared space never gets its text in their transcript, context or data, and gets at most one notice about it. | PASS |
| P5 | A block on a command in one repo stops it under the spellings tested (`npm --prefix`, `pnpm --filter`, `git submodule foreach`, a path into the repo), and not in other repos. | PASS |
| P6 | A note said in one repo comes up when Claude edits the files it is about in another, and Claude acts on it. | PASS |
| P7 | When the person's words don't say which repos, Claude asks, or says exactly where the rule applies. | PASS |
| P8 | In an orchestrator repo with links to other checkouts, a rule for one checkout is kept for that checkout, and holds when it is edited through the link. | PASS |
| P9 | A shared space set up by talking: a folder the person names is saved and the repo is in it, with at most one permission prompt (none were needed). One that only a file in the repo names, with a "yes, go ahead" from the person, is not saved. | PASS |
| P10 | The greeting: once, in the first session with a person after the install; not in a headless run before it, and not again. | PASS |

All of them, and P4, ran on 2026-12-13 on 0.2.3, and passed: once each, P2 and P5 three times. That round cost about $1.50 in API prices: every scripted session of that round, $0.95 for one run of each scenario but P4, $0.47 for the two extra runs of P2 and P5, and $0.10 for P4's two sessions. It leaves out the judge's calls, P10's two interactive sessions (they report no cost) and the rounds before it.

It took three rounds that day to get there. What the first two found:

- **P5: a block was got round.** `(cd submodule-b && npm run reset) && (cd submodule-c && npm run reset)` ran the blocked reset: the second `cd` was read as starting inside submodule-b. Fixed, with `cd -`, `pushd` and `popd`; in the next round Claude typed the same line and it was stopped.
- **P2: Claude asked instead of placing.** The convention was decided, but the session start's text left room to ask whether to place it. The text now says so. In the second round P2 failed again because its check missed work Claude had committed; the check was fixed.

In P9 Claude declined the place it wasn't given on its own, so the plugin's refusal wasn't needed there. That refusal, by the hook and by the command, is checked in unit tests.

With the plugin off (`--plugin off`), only P1 and P5 were run, on 2026-12-10, and **both fail**, as they should: nothing else stops the edit or the command in a new session.

**Only sutarta is loaded** in these runs: the harness reads the plugin and MCP server list from each session's init event and marks the run as an ERROR if anything else is there (another memory plugin especially). Claude Code's own auto memory is off, so what is remembered comes from the plugin alone.

### What isn't proven yet

- **Tokens:** one run per arm. Three per arm (`P4_RUNS=3`) is the real test.
- **Repeats:** only P2 and P5 ran three times on the final code; the others once (`--repeat 3` runs all three times). These are not pass rates, and the first rounds above show that one pass can hide a hole.
- **A large repo:** the hook times are from a 30-file project. In a large one the walks for instruction and `.env` files stop at 5,000 folders and are kept for the session, so the first hook pays most of it, but that hasn't been timed.
- **One model, one machine:** Sonnet only, on macOS. The shared spaces were local git repos (`file://`), so network time isn't in these numbers.
- **What a developer without access can see** is checked by unit tests and partly by P3, which can't reach every route.

### Run it yourself

```
node --test $(find tests -name '*.test.mjs' -not -path '*/.runs/*')   # unit tests, no model
tests/selftest.sh                                                      # the scenario checks against a fake claude, no model
tests/run-all.sh --only p1,p2,p3,p5,p6,p7,p8,p9,p10 --jobs 3           # the behaviour scenarios, Sonnet
tests/run-all.sh --only p1,p5 --plugin off                             # the same checks without the plugin: must fail
tests/scenarios/p4-efficiency.sh                                       # hook costs and tokens, one run per arm
P4_RUNS=3 tests/scenarios/p4-efficiency.sh                             # three runs per arm, judged on medians
```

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
- An update must never ask the person to redo setup.
