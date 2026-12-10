<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/sutarta-readme-dark.svg">
  <img src="./assets/sutarta-readme-light.svg" alt="Sutarta. Your next session remembers. So does your teammate’s." width="1280">
</picture>

Tell Claude to leave the footer alone until the `footer-redesign` branch merges. Sutarta keeps that hold for your next sessions, refuses edits to the footer while it lasts, and lifts it once git shows the branch merged. It also keeps project decisions with who made them, when and why, and when a command fails and then works once it is run differently, it has Claude record the lesson.

Turn on team mode and a note can travel between repos. Say in the API repo, "Sessions now expire after 15 minutes. The UI should warn people before logout." When a teammate works on the login screen in the web repo, Claude gets that note with who said it, when and why. Team notes are Markdown files in a git repo your team owns.

Sutarta is a Claude Code plugin: hooks, a skill and a small CLI (`sutarta`). The understanding is done by Claude in your session. Sutarta calls no model and no service of its own.

## What it does

- **Decisions with who, when and why.** A lasting decision or convention becomes one line in `CLAUDE.md`, or in `.claude/rules/<folder>.md` when it applies to one folder. The line ends with who said it, the date and the reason. Ask "why do we do this?" later and Claude can answer. Lines you wrote yourself never get that ending added.
- **Rules that end.** A hold ("don't touch `ui/footer/` until the `footer-redesign` branch is merged"), a task rule or a moment rule is kept by the plugin, not written into `CLAUDE.md`. It ends by itself when the named branch lands in its target branch (merge, squash or rebase, as your local git sees it; the branch must exist in git when the hold is recorded), when the day it names is over ("just for today", "until Friday"), or when you say it is over. A hold whose end it can't read stays until it is ended with `sutarta end`. Edits under a held path are refused while the hold lasts. Instruction lines that point at moved files or removed scripts are reported at session start.
- **Rules scoped to a folder, a task or a moment.** Folder rules go to `.claude/rules/<folder>.md` with a `paths:` filter, and are handed to Claude when it works in that folder through the shell too. A task rule ("every release gets a changelog check") reaches only prompts that ask for that task. A moment rule ("lint before every commit") comes up when that command is about to run.
- **Learns from failures.** When a command fails and then works once it is run differently (a step first, a variable set) with no code changed in between, Claude is asked to record the lesson, attributed to the command that failed rather than to a person. When a command's output says it was removed while an instruction still recommends it, Claude is pointed at that line.
- **Instruction files without duplicates.** Before a rule is written, `sutarta place` finds the line it replaces, so an old line is edited instead of joined by a duplicate or a contradiction. A write that would add a duplicate, or put a rule in the wrong place, is refused once with the reason.
- **Blocks a rule that keeps getting broken.** When Claude breaks a rule and you object, it is recorded as a block. A watched block holds Claude back once with a reminder; broken again, or already written down as a rule, it becomes firm and stops every spelling of the command (`npm run x`, the script's body, `bash -c …`, `sail artisan …`) and every write to the protected path before it runs. Only you can lift it, in your own words.
- **Never keeps a secret.** Every write the plugin makes, and every line Claude adds to an instruction or memory file, is checked for values from your `.env` files, known key and token shapes, `Bearer …`, passwords in URLs, secret-named assignments, and secrets given in words ("the staging DB password is …"). A rule holding one is refused before it is written. A secret Claude adds to an instruction file is replaced with `[removed]`. Your own lines are never touched.
- **Team mode (optional).** Holds, task and moment rules, blocks and team notes are shared through a git repo your team owns. A hold one person records stops a teammate's Claude too, with the name and date. A team note recorded in one repo comes up in the team's other repos when the work touches its topic.

Ask "is there anything on hold?" and Claude gets the rules in force and the ones that ended recently, so it answers without searching.

## Install

In Claude Code:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

Then start a new session in your project. Nothing needs configuring: each repo keeps its own memory.

## Configuration

One option:

| Option | Value | Default |
|---|---|---|
| **Shared memory** (`shared_memory`) | Where memory shared by several repos is kept: a folder on this machine (`/…` or `~/…`), or a git URL, or several of them separated by spaces. Put a folder with a space in its name in double quotes. | empty: each repo keeps its own memory, on this machine |

Some Claude Code versions ask for it during install; others leave it empty without asking. To change it later: `/plugin` → **Installed** → **sutarta** → **Configure options**. Or set `SUTARTA_SHARED=<locations>` in the environment Claude Code starts in. Start a new session after a change. `sutarta team status` shows what is in use, and why a location was left out (a relative path, an unknown kind of URL, a URL holding a password).

A folder stays on this machine; every agent here reads it, and being listed in its `repos.json` is all a repo needs. A folder that a sync tool copies (iCloud Drive, Dropbox, OneDrive, Google Drive) leaves the machine with no yes asked, and two machines writing at once can leave conflicted copies, which are ignored: for more than one machine, use a git repo. Uninstalling the plugin never removes a shared memory folder.

### Team mode

1. Make an empty private git repo for the team's memory. Everyone needs push access, and `git clone <url>` must work without a prompt (ssh key or credential helper). Don't add anything to it: the plugin creates `repos.json` and `memories/`.
2. On every teammate's machine, set **Shared memory** to the repo's git URL, then start a new session.
3. One person, in each project: ask Claude to "share this project's memory with the team". It runs `sutarta team connect` (for a git repo, only after you asked for it in the conversation, and through your normal permission prompt), which creates `repos.json` in the team repo if there is none, adds this project to it, commits and pushes.
4. Each teammate, once per project: the first session in a listed project says so, and the team's rules apply from then on. Their own rules are shared only after they say yes the same way.

`repos.json` lists the projects a shared memory covers. `sutarta team connect` writes it; edit it by hand only for something the plugin doesn't do for you, for example to add a pattern such as `"match": ["github.com/acme/*"]`, which covers every repo of the org. It looks like this:

```json
{ "version": 1, "repos": {
    "web": { "match": ["github.com/acme/web"] },
    "api": { "match": ["github.com/acme/api"] },
    "ops": { "match": ["github.com/acme/ops"] } } }
```

In a pattern, `*` is one whole path part and a final `**` any number; a pattern must name the host and the owner. With several team repos, each project uses the one whose `repos.json` lists it, and an exact entry wins over a pattern. A project none lists keeps its own memory. `sutarta team connect --team <url>` picks the team when there are several; `--as <name>` says this repo is the listed repo `<name>` under another URL (an ssh host alias such as `git@github-work:acme/app.git`); a fork is a repo of its own.

**Team notes.** Every repo a team lists is treated as part of one system. When something said in one repo is a fact the others must account for, Claude records it as a team note with the topics that bring it up (`sutarta remember --kind note --about 'login, logout, session'`). In the team's other repos, the note goes into Claude's context, with the repo it came from, who said it, when and why, when your prompt names a topic or Claude reads, edits or runs something whose path or command does. At most the 3 newest matching notes, once per session, and never in unrelated work or in projects the team doesn't list. Holds and blocks stay per project: their paths only mean something in the repo they were recorded in.

**What is shared and who sees it.**

- Shared: holds, task and moment rules, blocks and team notes, as `memories/<id>.md` in the team repo, with who said it, who recorded it, when and why. A personal or one-day remark stays on your machine (`sutarta move <id> --to team|me` moves one). Lasting decisions go to `CLAUDE.md` or `.claude/rules/`, which reach the team when you commit them.
- Everyone with access to a team repo reads every rule in it, for every project it lists. Git can't grant access to part of a repo, so make one team repo per group of people who see the same projects.
- Your rules are only sent after you said yes for that project. Until then, ending a team rule or breaking a team block changes it on your machine only.
- Anyone with push access can add, end or lift a rule; there is no review step. Teammates' text is shown to Claude as a labelled rule with its author, with hidden characters and HTML comments stripped. A file without the shape the plugin writes is ignored. A block must name the command with its arguments: a bare `git` or `npm` is refused.
- When two people change the same rule, ended beats active and a firm block beats a watched one. Offline, the session starts from the last copy and what you recorded is pushed at the next session start.
- A hold "until Friday" ends when that day is over on the machine that checks it first, so across time zones it can end a few hours early for others.
- Secrets are checked before a rule is written and again on the added lines before each commit. Each machine only knows its own `.env`, so a plain-looking value that is only in a teammate's `.env` can still get through; only rewriting the team repo's history removes it.

## What it writes where

**In your project**, by Claude, through normal Edit and Write, so you see every change:

| File | What |
|---|---|
| `CLAUDE.md` (or `.claude/CLAUDE.md` if that's where yours is) | Project-wide decisions, conventions and lessons, one line each. Past 200 lines (the size Claude Code's docs suggest), Claude is asked to edit an existing line or use a folder rule before adding one, and you are told once at startup (again only after 50 more lines). |
| `.claude/rules/<folder>.md` | Rules for one folder, with a `paths:` filter. |

The plugin itself edits instruction and memory files (these, Claude's auto memory for the project, your own `~/.claude` rules) only to replace a secret Claude just added there with `[removed]`.

**It reads and keeps nothing of** this session's transcript (its last 16 MB, your own messages only), so that a reason Claude records for a rule is one you actually gave. A reason whose words you never used is refused; Claude records your words, or no reason.

**In the plugin's data folder**, never in your repo: `~/.claude/plugins/data/sutarta-sutarta/` (the folder Claude Code gives the plugin as `$CLAUDE_PLUGIN_DATA`), or the folder in `SUTARTA_DATA` if that is set in the environment Claude Code starts in:

| Path | What | Kept |
|---|---|---|
| `projects/<key>/project.json` | The project's root path, and the git root commit and origin used to recognise it | Until removed |
| `projects/<key>/memories/<id>.md` | Holds, task and moment rules, blocks, notes: text, who, when, why, what ends it, status | Until removed |
| `projects/<key>/sessions/<id>.json` | Per-session bookkeeping: hashes of what this turn did, the instruction file a rule was just placed in, ids of rules already mentioned, flags. No message text. | 3 days |
| `projects/<key>/sessions/<id>.lines.json` | Hashes of the lines in your instruction files at each turn's start, so your lines are told from Claude's. Hashes only. | 3 days |
| `projects/<key>/state/` | Small per-project state: the last branch-merge check per hold, team consent, local changes to team rules, the `CLAUDE.md` length you were last told about | While needed |
| `projects/<key>/cache/` | An index of the parsed memories, so hooks don't reread every file. A memory that would put a secret in it is listed by name only and read from its file. | Rebuilt when memories change |
| `hot/<key>` | The folders under which a file read can bring something up (a hold's folders, or the whole repo while a note can come up; `*` for every read); a read anywhere else doesn't start Node | While one is active |
| `cache/`, `node-path` | Project identity cache; one index per shared memory (as above); the Node path that worked | Until removed |
| `no-node-notice` | The day the "needs Node 22+" notice was last shown | Until removed |
| `.lock`, `shared/<id>/lock` | Short-lived lock folders, so two sessions don't write at once | Removed when done |
| `shared/<id>/repo/`, `README`, `cloning`, `failed` | A git shared memory only: a clone of each one, a note saying what the folder is, a marker while cloning, the last clone error | Until removed |

Nothing stored holds a command's output, a file's contents or a `.env` value. Memories are plain Markdown with front matter: `sutarta list --all` shows them, and you can read or delete them by hand.

**On uninstall**, Claude Code deletes the plugin's data folder when the plugin is removed from its last scope, and with it the holds, task and moment rules, blocks and anything not yet shared with a team. To keep it: `claude plugin uninstall sutarta@sutarta --keep-data`. Claude Code does not delete a folder set with `SUTARTA_DATA`. What lives in your repos stays either way:

- the lines in `CLAUDE.md` (or `.claude/CLAUDE.md`)
- the files in `.claude/rules/`
- in team mode, what was pushed to the team repo: `memories/<id>.md` and the project's entry in `repos.json`

**In the session environment:** `CLAUDE_ENV_FILE` gets `SUTARTA_DATA`, `SUTARTA_PROJECT_ROOT`, `SUTARTA_SESSION`, `SUTARTA_TRANSCRIPT`, `SUTARTA_HOST` (and with a shared memory, `SUTARTA_SHARED`), and the plugin's `scripts/` folder is put on `PATH` so Claude can run `sutarta`. Claude's `sutarta` recording commands are approved without a permission prompt, so recording never interrupts you. `sutarta end`, moving a team rule to just you, and any command with a pipe or substitution still ask.

## Network

**Without a shared memory, or with a folder: none.** The hooks run `git` read-only on your local repository (`rev-parse`, `log`, `status`, `diff`, `show`, `merge-base`, `cherry`, `for-each-ref`, `rev-list`, `symbolic-ref`, `config --get`, `stash show`), with a time limit and prompts off. They never fetch, pull or push. No model or web calls; the secret check runs locally.

**With a git shared memory (only when you set one):** `git clone`, `fetch` and `push` to the git URLs you configured, nowhere else.

- At session start: clone each team repo the first time (a clone too big for a few seconds is made in the background, for the next session); fetch and merge the one this project belongs to, waiting at most about 3 seconds before carrying on from the last copy; fetch the others at most every 10 minutes, to learn that a project was added. A fetch sends nothing about the project.
- After a rule is recorded, ended or moved: commit in the local clone and push.
- Every git call runs with prompts off (no terminal, no askpass, ssh in batch mode) and a time limit. Only `repos.json` and `memories/` are committed. A team repo URL holding a password or token is left out with a warning.

## The `sutarta` command

Claude runs it; you can too (`sutarta help`). In a session it is on `PATH`; outside one, run `scripts/sutarta` from the plugin folder.

| Command | What |
|---|---|
| `sutarta place --kind decision\|convention\|lesson --text … --who … --why … --where <folder>\|all` | Where a lasting rule goes and the exact line to write. Writes nothing itself. A lesson takes `--failed '<command>'` instead of `--who`. |
| `sutarta remember --kind hold\|task\|moment\|block\|note --text … --who … --why …` | Keeps a rule that ends or applies only at one moment. Holds take `--until` and `--paths`; task rules `--task`, `--trigger`; moment rules `--before`, `--run`; blocks `--run` and/or `--paths`; notes `--about`. |
| `sutarta end <id> --why …` | A kept rule no longer applies. |
| `sutarta list [--all] [--kind k]` | What is recorded (`--all` includes ended ones). |
| `sutarta status` | Where this project's memories are kept. |
| `sutarta move <id> --to team\|me` | Team mode: share a memory with the team, or keep it just for you. |
| `sutarta team status` | Team mode: the team repos, the projects each lists, which one this project uses, the last sync, anything waiting to be pushed. |
| `sutarta team connect [--team <url>] [--as <name>]` | Team mode: share this project's memory with a team repo. |

## Requirements

- Claude Code.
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
  store.js, team.js      the store on disk; team mode
  project.js, repos.js   which repo a file belongs to (nearest git root, and the ones around it) and
                         what it is called across machines (its origin; its first commit only without one)
  transports/            where a shared memory is kept: index.js (the interface), git.js (clone,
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
    scoped.js            folder rules handed over when the shell works there
    skills/remember/     the skill
scripts/sutarta          the command on PATH: finds Node 22+, runs core/entry.cjs cli
.claude-plugin/          plugin.json and the marketplace entry
```

**The host interface** (`core/host.js`) is a plain object the adapter builds and passes to core:

- `dataRoot` and `env`: where the store lives, and the settings core reads (`SUTARTA_SHARED`), already mapped from the host's own.
- `files`: the host's instruction files. Which ones it loads, what kind a path is, the main file, and how a rule is scoped to one folder.
- `writeKind`, `isAgentMemory`, `knowledgeFiles`, `writesKnowledge`: what a write touches, and which files the sweep checks.
- `heard`: the person's words this session, so a recorded reason is one they gave.
- `handOff`: at session start, give the `sutarta` command what it needs in the agent's shell.
- `words`: host wording in core's messages (how to edit, how to record, the help title).
- Optional: `scoped` (folder rules the shell would miss) and `sizeNotice` (a long main file).

The engine sees a tool call as `{ kind: 'read' | 'write' | 'shell' | 'other', file, edit, text, command, output, error }` and answers with `{ deny }`, `{ allow }`, `{ context }`, `{ notice }` or `{ block }`. The adapter turns these into what its host reads.

**A new host** gets a folder under `adapters/` with a `host.js` exporting `createHost({ env, transcriptPath })`, an entry in `adapters/index.js`, and whatever wires the host's events to the engine (for Claude Code, `hook.js` and `hooks.json`). Its session start writes `SUTARTA_HOST` so the command builds the same host. Core does not change: a static test fails if `core/` names Claude Code, its tools, its hook events or its menus.

## Running tests

```
node --test tests/core/*.test.mjs tests/adapters/*/*.test.mjs
tests/selftest.sh
```

The unit tests (`tests/core/` for the core modules, `tests/adapters/claude-code/` for the hooks and the CLI driven the way Claude Code does) run without a model. The self-test checks the scenario checks against a fake `claude`. The scenario suite (`tests/run-all.sh`) runs real Claude sessions and costs tokens. See [tests/README.md](tests/README.md).

## License

MIT. See [LICENSE](LICENSE).
