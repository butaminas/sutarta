# Design note: shared memory

Status: direction agreed, not built. Today's code has "team mode"; this note describes what it should become.

## The idea

Sutarta keeps memory per repo. One of its strongest uses is memory that spans repos: a decision made in the API repo should reach the web repo, and a hold set while working on the engine should hold in the tools repo. Today that only exists in team mode, which ties it to a shared git repo and to the ceremony of working with other people.

Team mode is really two things mixed together:

1. **A shared memory for a set of repos.** `team.json` lists which repos belong together. Holds, task and moment rules, blocks and notes recorded in one of them reach the others.
2. **A remote place to keep it**, so other people and machines see the same memory. Today that place is a git repo.

These should be separate. Every feature of a shared memory works solo; a remote location is only one way of storing it.

## Model

A **shared memory** (name to be decided, "team" no longer fits) has:

| Property | Today | Direction |
|---|---|---|
| Which repos it covers | `team.json`: exact repos or patterns | Unchanged |
| Where it lives | A git remote | A **transport**: a local folder, or a git remote; later possibly others (an S3 bucket, any storage the team already shares) |
| Who writes to it | People | People and **agents** (Claude Code, Codex, ...) |

- **Solo, one repo:** no shared memory; per-repo memory in the host's plugin data folder, removed when the plugin is uninstalled. This is the default and does not change.
- **Solo, several repos:** a shared memory in a local folder. No remote, no consent step, no teammate wording.
- **Several AIs on one machine:** the same local folder, opened by each host's adapter. This is also how Claude Code and Codex share memory; no separate storage setting is needed.
- **A team:** the same shared memory with a git transport. The consent step ("share this project first") applies only where memory leaves the machine.

A shared memory in a folder the person created is not removed by uninstalling the plugin. That is deliberate, and the README must say so; a `sutarta` command lists what is there and deletes it after confirmation.

## What it touches in the code

- `team.js` today mixes the shared-memory logic (`team.json` matching, which repos see which memories, notes across repos) with the git transport (clone, pull, commit, push, conflict handling). Split it: shared-memory logic in core, transports behind a small interface (`read`, `write`, `sync`). The git transport keeps today's behaviour; the folder transport is the trivial case.
- Every message and refusal that says "team mode is off" or "not in a team" has to be rewritten around the new concept.
- The consent and attribution rules stay where they matter: memory leaving the machine needs the person's yes, and memories record who said them.

## Agent attribution

When more than one agent writes to the same memory, each memory records which agent wrote it.

- Each adapter stamps its host (`claude-code`, `codex`, ...) on every memory it writes.
- The host label is shown only when that memory has seen more than one host. With the default per-repo storage each host has its own store, so the label never appears unless a shared memory is in use.
- The stamp is cheap to store now and cannot be added to old memories later.

## Open questions

- The name. "Team" is wrong for solo use. Candidates: shared memory, workspace, circle.
- Instruction files. Decisions and conventions go to `CLAUDE.md` and `.claude/rules/`; Codex reads `AGENTS.md`. With several agents, should Sutarta write to `AGENTS.md` and have `CLAUDE.md` import it (`@AGENTS.md`)?
- Concurrency. The store writes files atomically, but two agents working in parallel on the same shared memory needs a real test.
- Migration from today's team mode: existing team repos should keep working as a shared memory with a git transport.

## Codex, for reference (checked December 2026)

Codex hooks use the same events and fields as Claude Code (`hook_event_name`, `tool_name`, `tool_input`, `prompt`), block with `permissionDecision: "deny"` or exit code 2, and add context with `additionalContext`. File edits through `apply_patch` go through `PreToolUse` as `apply_patch`, `Edit` or `Write`; shell commands match as `Bash`. Plugins use `.codex-plugin/plugin.json` and `hooks/hooks.json`, and hooks get `PLUGIN_DATA` as well as `CLAUDE_PLUGIN_DATA`. Hooks run only after the person trusts them in `/hooks`, and again after every change. A Codex adapter is therefore mostly a second manifest, path extraction from `apply_patch` patches, and an `AGENTS.md` instruction-file profile.

## Implementation plan

Status: the owner answered the open questions on 2026-12-10. Commits 1 to 4 follow this one; the rest is planned.

### The owner's answers (2026-12-10)

- **Synced folders:** warn, don't block. `sutarta shared status` and the README warn when a folder is under a known sync root (`~/Library/Mobile Documents`, `~/Library/CloudStorage`, `~/Dropbox`, `~/OneDrive`, `~/Google Drive`). Files that aren't id-shaped (conflicted copies) are ignored.
- **Git consent per host:** accepted for now; revisit with Codex.
- **Agreed as proposed:**
  - separators: whitespace, with double quotes for spaces;
  - a folder listing a repo counts as the person's yes;
  - `shared remove` on git removes only the local clone;
  - hosts seen come from the memory files;
  - the option's env name is checked.
- **"Just for me":** with a folder, `--audience me` memories live in the folder too, so "me" means the person and every agent sees them. With git, "me" stays on this machine as today.
- **New, rules for one agent only:** when the person says a rule is for one agent ("only for Claude"), it gets `--for <host>` and other hosts never apply it. With one host nothing visible changes.
- **Example 3:** matching an org's repos by pattern (`github.com/acme/*`) stays. The example is rewritten around something that travels.
- **`ended_host`:** yes. The host is recorded on end and breach events too.
- **`--files` on notes:** yes (commit 7). The README leads with a case that already works (the Horizon note from ops reaching the backend); the env var reaching the deploy repo's values is what `--files` adds.
- **Instruction files (`AGENTS.md`):** still outside this round.
- **Join is replaced by a scope on each memory:** there is no `--join` and no "one project across repos". Every listed repo is its own project. Holds, task and moment rules and blocks carry a repo scope (`--repos this|all|<names>`), and they are enforced in every repo in scope. Conventions and decisions for other repos wait in the shared memory until each repo places them. Git submodules are matched as their own repos.

### Decisions

- **Files inside a shared memory:**
  - `team.json` becomes `repos.json` (it lists repos).
  - `memories/` keeps its name.
  - A folder also gets a `README` (what the folder is, how to remove it) and a short-lived `.lock/`.
- **Joining a repo:**
  - Folder: the person asks and Claude runs `sutarta shared connect`, with no "leaves this machine" wording. Being listed in `repos.json` is the yes, including a pattern written by hand.
  - Git: keeps the per-machine yes.
- **Where a listed repo's memories live:**
  - Folder: every memory of a listed repo lives in the folder, whatever its audience. `move` has nothing to do there.
  - Git: as today. `--audience me` stays in the host's own store; `shared` goes to the clone.
  - An unlisted repo: the host's own store.
- **"Seen" hosts** are worked out from the memory files: the distinct `host` values of a store, computed when the scan index is built and kept in it. The label is shown when that store has more than one. Nothing is written when only reading, and git has no new file to merge.
- **Removing a shared memory:** `sutarta shared show` then `sutarta shared remove`. `remove` runs only in a turn whose prompt asks for it in the person's words, and always asks for permission. For git it removes only this machine's clone.
- **Ids:** 8 hex characters (`20261209-1a2b3c4d`). A new id is checked under the lock.

### Data model

Per-repo memory: `<data root>/projects/<key>/memories/<id>.md`, in the host's own data folder, deleted on uninstall. Used for repos no shared memory lists, and for `--audience me` with git.

A shared memory (the same layout for both transports):

```
repos.json      { "version": 1, "repos": { "<name>": { "match": ["github.com/acme/web"], "about": "web app, submodule of main" } } }
memories/<id>.md
README          folder only
.lock/          folder only, while a write is in progress; never committed
```

- Folder: in the folder itself.
- Git: in the clone at `<data root>/shared/<id>/repo/` (commit 3), with `README`, `cloning`, `failed` and `lock` next to it.

In a `repos.json` entry:
- `about`: optional, at most 120 characters, treated as other people's text (hidden characters stripped, secrets redacted). It is written by Claude, not by the person: see "Repo names and descriptions".
- `parent`: optional, set by sutarta from git when the repo is a submodule of another listed repo (`"parent": "main"`).

**Frontmatter, for every memory:**

| Field | Meaning |
|---|---|
| `host` | The host that wrote it (`host.name`, `^[a-z0-9-]{1,32}$`). `move` keeps it. `sanitize` drops a malformed one and keeps the rest of the memory. |
| `ended_host`, `breach_host` | The host that ended it; the host of the last breach of a block. |
| `audience` | `me` or `shared`. |
| `repo` | The name in `repos.json` of the repo it was recorded in (its home). |
| `repos` | New, for hold, task, moment and block: the repo names it applies in, or `["*"]` for every listed repo. When it is absent, the rule applies only in its home repo. |
| `for` | New, optional: the hosts that apply it (`["claude-code"]`). When it is absent, every host applies it. |
| `files` | New, for notes: globs, see "Note matching across repos". |
| `pending`, `placed` | New, for a decision or convention kept for other repos: the target names, or `["*"]`, and `{ "<repo>": "<date>" }` once each one has placed it natively. |
| `id` | `YYYYMMDD-` plus 8 hex. |

Per-host state names: `team` becomes `shared-yes`, `team-overlay` becomes `shared-overlay`, and `team-seen` becomes `shared-told`.

### Location parsing (commit 3, `parseLocations` in `core/team.js`, moving to `core/shared.js` in commit 5)

1. Split on whitespace. A location in double quotes may hold spaces. Commas no longer separate locations.
2. Classify each location:
   - **Folder:** starts with `/` or `~/` (expanded with `os.homedir()`, then resolved).
   - **Git URL:** a scheme of `ssh`, `git+ssh`, `ssh+git`, `git`, `http`, `https` or `file`; or scp form, which is git's own rule (no `/` before the first `:`).
   - **Anything else is left out with a warning:** a relative path, `~`, `~user/…`, an unknown scheme, a Windows path.
3. A URL with credentials is left out. So is a folder path that looks like a secret, and a folder inside the data root.
4. ids: git `shortHash(normaliseRemote(url) || url, 12)`; folder `shortHash('folder:' + resolved, 12)`. Duplicates are dropped.
5. Tests point at local bare repos as `file://<path>`. A plain path is a folder.

### Config (commit 3)

`plugin.json` `userConfig` has one option, `shared_memory` ("Shared memory"). `coreEnv` maps `CLAUDE_PLUGIN_OPTION_SHARED_MEMORY` or `SUTARTA_SHARED` to `SUTARTA_SHARED`. `handOff` writes `SUTARTA_SHARED` when the setting has a usable location.

### Transports (commits 1 and 2)

`core/transports/git.js` holds today's git code, moved as it is. `core/transports/folder.js` is the trivial case. `core/transports/index.js` has `transportFor(location, data)`. The interface:

```
{ kind, id, location, url, dir, leavesMachine,
  ready()                                  // dir has a readable copy
  prepare({ budgetMs, source, primary })   // session start. git: clone or fetch and merge. folder: nothing
  ensure()                                 // before connect. git: clone and pull. folder: create the folder and its README
  lockPath                                 // lock for writes under dir
  record(message, { wait })                // after the store wrote. git: commit. folder: nothing
  send({ timeout })                        // git: push. folder: nothing
  sendLater()                              // git: background sync. folder: nothing
  status()                                 // lines for status
}
```

### Repo scope (commit 8)

- `sutarta remember --repos this|all|<name>[,<name>]` for hold, task, moment and block:
  - `this` is the default.
  - `all` is every repo the shared memory lists now or later.
  - Names come from `repos.json`.
- **Refusals:**
  - `--repos` other than `this` without a shared memory: `sutarta remember: --repos reaches other repos only through a shared memory, and none lists this project (sutarta shared status). Record it for this repo, or ask the person to set one up.`
  - An unknown name: `sutarta remember: no repo "${x}" in the shared memory. Its repos: ${name (about), …}. Use those names, or --repos all.`
  - With git and no yes, or with `--audience me` on git: `sutarta remember: a rule for other repos has to be in the shared memory. …` (the same way to share as for `--audience shared`).
- **Output:** every `remember` in a listed repo ends with `Applies in: ${names}.` (`Applies in: this repo only.` when it is `this`), so Claude can confirm with the person.
- **Enforcement:** `Store.list()` returns a shared memory when its home is this repo, or when its `repos` holds this repo's name or `*`. Everything downstream (holds, blocks, moment and task rules, `sutarta list`, `sutarta end`) works unchanged, because it already reads `store.list()`. A hold's `--paths` and a block's `--run` and `--paths` are read relative to each repo in scope.
- **End conditions:** a "branch merged" or tag end is checked only in the home repo, where the branch or tag lives. In the other repos the rule stays until the home repo sees it and ends the rule. A date end works everywhere.
- **The session-start line lists the repos**, with `parent` and `about`: `The shared memory lists: main: the main repo; submodule-a (submodule of main): the repo people open, which runs the others; submodule-b (submodule of main): billing and member profiles; submodule-c (submodule of main): …. The person names repos in their own words ("all the submodules", "the backend too"): map those words to the names in this list for --repos, or use all. If the words could mean more than one set of repos, ask the person which before recording.` At most 30 repos are listed; past that: `…and ${n} more (sutarta shared status)`.

**Repo names and descriptions:**
- **Names are validated strictly.** `--repos` (and `place --repos`) take only names in `repos.json`, or `this` or `all`. An unknown name is refused with the full list, so Claude corrects itself: `sutarta remember: no repo "${x}" in the shared memory. Its repos: ${name (submodule of p): about; …}. Map the person's words to these names, or use --repos all; if it is unclear which they mean, ask them.`
- **`about` is written by Claude**, never by hand as the normal path. When `sutarta shared connect` runs without `--about`, it connects and then asks: `Add a one-line description of this repo from what you can see (its README, its package manifest), so its name can be matched to the person's words later: sutarta shared describe --about '<what this repo is, in a few words>'.` `--about` on connect does it in one step.
- **`sutarta shared describe --about '<…>'`** changes this repo's `about`. Run when the person asks, or when Claude notices the description is wrong. It is never rewritten by itself at a session start. The text goes through the secret filter (refused if it holds one) and is then written to `repos.json` (git: committed and pushed). The person can also edit `repos.json`.
- **`parent` comes from git, with no description needed.** When a session sees a submodule (commit 9) whose repo is listed in the same shared memory as the parent repo, it records `parent: <parent's name>` on the submodule's entry, once, under the lock. So "the submodules of main" resolves without any `about`. It is written only when missing or different, so git sees no change at each start.
- **The skill** says the same in two lines: "The person names repos in their own words; use the names from the shared-memory list at session start. sutarta refuses a name that isn't there and prints the list. Ask the person when their words could mean different repos."
- **`--join` is removed.** A hand-written `repos.json` entry whose exact matches name two different repos still works, but `shared status` warns: `entry "${n}" lists two different repos, so they share every rule. Give each its own entry and use --repos instead.`

### Conventions and decisions for other repos (commit 10)

Said in `main`: "make sure all the submodules now use the term member instead of user". A line can't be written into another repo's `CLAUDE.md` from here: the person would not see the edit, and that repo may not be on this machine.

1. `sutarta place --kind convention|decision … --repos submodule-b,submodule-c|all`:
   - When this repo is among the targets, it prints the native edit for this repo as today.
   - For the other targets it keeps a shared memory (same kind, `pending: [targets]`).
   - Output: `Kept for submodule-b, submodule-c: each places it in its own instruction files at its next session; until then sutarta gives it to ${agent} there.`
   - A lesson can't take `--repos`: a lesson belongs to a command in one repo.
2. In a target repo, the session start adds, for each pending item not yet placed there: `sutarta: a ${kind} recorded in ${home} (${attribution}) applies to this repo and isn't in its instruction files yet: "${text}". Place it now: sutarta place --from ${id} --where <folder>|all, then make the edit it prints. If the person doesn't want it here, ask them; on their no: sutarta place --from ${id} --decline '<their words>'.`
3. `place --from <id>` fills `--kind`, `--text`, `--who`, `--when` and `--why` from the memory. When the turn ends with that edit made (the existing turn-end check of the placed line), `placed[<repo>]` is set. If the edit wasn't made, the existing "make the edit" reminder fires. `--decline` sets `placed[<repo>] = "declined"`, which only the person's words can do (the same turn flag rule as lifting a block).
4. Until it is placed, it applies through sutarta: the line above is given at every session start, and when a prompt touches its words (the same `touches()` check used for existing lines).
5. With `all`, a repo listed later is pending too, because "not in `placed`" means pending.

**Rejected alternative:** writing the line straight into the other repo's instruction file when its checkout is known on this machine. Every change sutarta causes in a repo is made through the agent's normal edit, in a session in that repo, where the person sees it. A direct write would break that, and it fails for repos not on this machine.

### Submodules (commit 9)

- **Detection, from git only:**
  - `git ls-files -s`: entries with mode `160000` are submodule paths.
  - For each one that is checked out: `git -C <path>` for its origin and root commit, the same identity code as any project.
  - A submodule that isn't checked out is skipped.
  - Done at session start and kept in the identity cache, so hooks make no extra git calls.
  - Only direct submodules (see open question 2).
- **Matching:**
  - A file read or written under a submodule path is checked as that submodule's repo: its own store (opened by its identity), the shared memories in its scope, the path made relative to the submodule root, and its notes.
  - A shell command is the submodule's when the hook's cwd is inside it, or when the command enters it (`cd packages/submodule-b && …`, `git -C packages/submodule-b …`), read with `shell.js`.
  - A shell write's target paths (`bashWrites`) are checked by the same rule.
- **Pending conventions:** a pending one for the submodule's repo is given as context the first time in a session that its path is touched, with `applies to files under ${path}`. It is placed in a session in the submodule's own repo.
- **Code:**
  - `project.js` gains `submodules(root)`.
  - `enforce.js` checks take `{ rules, root }` per repo.
  - `session.js` picks the repo for each call (`repoFor(project, file|cwd|command)`), and caches the store per repo for the event.

### Rules for one agent only (commit 6)

- `sutarta remember … --for <host>[,<host>]`, for kept kinds and notes:
  - The value must be a known host name (`adapters/index.js` `HOSTS`, passed through the host as `host.knownHosts`).
  - Stored as `for`.
  - `Store.list()` leaves out a memory whose `for` doesn't hold `this.hostName`.
  - `place` refuses `--for`: instruction files are already per agent.
- **Skill:** "If the person says a rule is only for you ('only for Claude', 'Codex can ignore this'), add `--for claude-code`."
- **Shown** (`only claude-code` in `sutarta list`) only when the store has seen more than one host.

### Note matching across repos (commit 7)

**How it works today** (`noteMatches` in `rules.js`, called by `dueNotes` in `session.js`): a note comes up when one of its `--about` topics has all its words in one of these:
- the prompt;
- the **path** of a file read or written (split into words; camelCase split);
- a shell command.

A write's content and a file's text are never looked at. Each word in the topic must be present, after stemming. Topics made only of everyday words (`env`, `environment`, `api`, `backend`, `config`, …) are dropped. This works today for facts whose topics show in paths or commands (the Horizon note: `config/horizon.php`, `php artisan horizon:status`).

**Checked by running `noteMatches`** on the example's cases:

| Note `--about` | Subject | Result |
|---|---|---|
| `REDIS_URL, redis` | `charts/backend/values-prod.yaml` | miss |
| `REDIS_URL, redis` | `charts/backend/templates/deployment.yaml` | miss |
| `REDIS_URL, redis` | prompt "Bump the backend image tag to 1.4.2" | miss |
| `env vars, environment variables` | `charts/backend/values.yaml` | miss |
| `backend env` | (topic dropped: everyday words only) | miss |
| `values.yaml, helm values` | `charts/backend/values-prod.yaml` | hit |
| `api client, /api/v2` | `src/lib/apiClient.ts`, `src/api/client.ts` | hit |
| `api client, /api/v2` | `src/api/index.ts`, `src/services/http.ts` | miss |
| `pagination, paginated responses` | `app/Http/Controllers/OrderController.php` | miss |
| `pagination, paginated responses` | prompt "Add pagination to the orders endpoint" | hit |

**What commit 7 adds:**
1. **`--files '<globs>'` on a note.** It is optional, and matched against the path, relative to the repo root, in every repo the note reaches except its home. A note comes up when a topic matches **or** a file matches. Generic globs work without knowing the other repo's layout, using the recording repo's own name:
   - env var: `--files '**/backend/**/values*.y*ml, **/backend/**/*.env*'`
   - API path: `--files '**/api/**, **/*client*, **/http.*'`

   An optional `<repo>:` prefix limits a glob to one listed repo. Globs go through `validGlob`. A glob that covers every file, or every file of one type, is refused.
2. **What a write adds counts as subject words too:** the path plus the first 4 KB of `call.text`. The rest of the file is never read.
3. **Guidance** in the session-start line, `noteHint` and the skill: "topics in the words someone working there would use, and `--files` for the files there it concerns."
4. Still at most 3 notes per subject, once per session.

### Module changes still to make (commits 5 to 11)

- **`core/team.js`** becomes `core/shared.js`:
  - `teamConfig` → `sharedConfig`
  - `teamFor` → `sharedFor`
  - `bestTeam` → `best`
  - `pickTeam` → `pickLocation`
  - `connect` (no `--join`; it gains `--about`), `describe`, plus `contents` and `remove`.
- **`core/store.js`:**
  - `store.team` → `store.shared`; `teamChanged` → `sharedChanged`; the sub-store flag becomes `external`;
  - `hostName` stamping and `hostsSeen()` in the index;
  - `via`, `for` filtering and `repos` scope in `list()`.
- **`core/render.js`:** `attribution(meta, { me, via })` → `…, via codex`.
- **`core/enforce.js`:**
  - `team rule` → `shared rule`;
  - "lifts it for the whole team" → "lifts it in every repo it applies in";
  - the note wording;
  - `asksRemoveShared`;
  - the per-repo `{ rules, root }` for submodules.
- **`core/guards.js`:** `SUTARTA_SAFE` allows `shared (status|show|connect)`, never `shared remove`. Line 94 loses "team".
- **`core/cli.js`:**
  - `shared status|connect|show|remove`;
  - `--audience me|shared`, `move --to shared|me`;
  - `--repos`, `--for`;
  - `place --repos|--from|--decline`.
- **`core/session.js`:**
  - the shared-memory line, with the repo list and `about`;
  - pending conventions;
  - `turn.forget`;
  - submodule routing.
- **`core/project.js`:** `submodules(root)`.
- **`core/host.js`:** `name` is the stored label; `words.sharedOff` replaces `teamOff`; `knownHosts`.
- **The skill:** "team" goes. New text for `--repos`, `--for`, `--files` and pending conventions. "Only the person can remove a shared memory."

### CLI surface

```
sutarta shared status
sutarta shared connect [--location <folder or git URL>] [--name <name>] [--about '<what this repo is>']
sutarta shared describe --about '<what this repo is>'
sutarta shared show [<location>]
sutarta shared remove <location>
sutarta remember … [--audience me|shared] [--repos this|all|<names>] [--for <host>]
sutarta place … [--repos <names>|all] | --from <id> [--decline '<their words>']
sutarta move <id> --to shared|me
```

**Messages Claude reads** (exact text; `${…}` is filled in). The ones from the first version of this plan stand, with "team" removed:
- the shared-memory session-start line, which gains the repo list;
- the git listed-without-yes line and the notice;
- `REMOVE_LINE`;
- the note, audience and move refusals;
- the `connect` and `remove` outputs.

New ones are given in the sections above.

### Tests

**Commits 1 to 4:**
- `tests/core/transports.test.mjs`: the transport contract, folder and git.
- `tests/core/shared-config.test.mjs`: location parsing.
- `tests/core/shared-concurrency.test.mjs`: 4 writer processes in parallel, two data roots, one folder.
- `tests/adapters/claude-code/shared-folder.test.mjs`: a folder end to end.
- Git tests on `SUTARTA_SHARED=file://…`.

**To come:**
- **Commit 5:** test files renamed (`team.test.mjs` → `shared-git.test.mjs`, `teams.test.mjs` → `shared-locations.test.mjs`), plus a static check that no shipped file says "team".
- **Commit 6:** `host`, `ended_host`, `breach_host`; `via` only with two hosts; `--for` hides a rule from the other host.
- **Commit 7:** the table above as unit cases; three repos end to end (`backend`, `client`, `deploy`).
- **Commit 8:**
  - `connect` without `--about` asks for a description;
  - `shared describe` writes it, refuses a secret, and leaves `repos.json` unchanged at the next session start;
  - a hold in `server` with `--repos all` stops an edit in `engine` and `tools`;
  - `--repos tools` stops it only in `tools`;
  - an unknown name is refused with the list;
  - the `Applies in:` line;
  - the branch end checked only in the home repo;
  - the join tests are deleted.
- **Commit 9:** real submodules in a temp folder (`git -c protocol.file.allow=always submodule add file://…/submodule-b.git packages/submodule-b`):
  - a parent session's edit of `packages/submodule-b/src/x.ts` is stopped by a hold scoped to `submodule-b`;
  - an edit outside it is not;
  - a block scoped to `submodule-b` stops `cd packages/submodule-b && npm run reset`;
  - a note for `submodule-b` comes up on a read in the submodule;
  - a submodule that isn't checked out is skipped;
  - `parent: main` is written once to the submodule's entry, and the session-start list shows `submodule-b (submodule of main)`.
- **Commit 10:**
  - `place --repos submodule-b,submodule-c` in `main` keeps a pending convention;
  - a session in `submodule-b` is asked to place it;
  - after `place --from` and the edit, it is placed for `submodule-b` only;
  - `--decline` needs the person's words;
  - a parent session touching `packages/submodule-c/` is given it.
- **Commit 11:** `show` and `remove`.

**Scenarios** (each costs tokens; run once, at the end):
- `08-shared-note.sh`: the env var reaching the deploy repo's values (backend plus deploy). Checks that Claude records a note with useful `--files`.
- `09-shared-convention.sh`: "make sure all the submodules now use the term member instead of user", said in a main repo with sibling submodules. Checks that a pending convention is kept for both, and that the next session in a submodule places it.
- `01` and `06` rerun after the skill changes.

### README changes (outline)

- **Hero:** "Turn on shared memory and a rule or a note can reach your other repos."
- **What it does:** "Shared memory (optional)": one memory across repos, in a folder on this machine or a git repo shared with people.
- **"Ways to use shared memory"**: 7 examples of 2 to 3 lines each, no company or product names:
  1. **Backend, client and deploy repos.** List them in one shared memory. Said in the ops repo, "the test server has 1 GB of RAM, queue workers must stay within it" comes up when Claude touches the queue config in the backend. With `--files`, a required env var the backend adds (`REDIS_URL`) comes up when Claude next edits the deployment values in the deploy repo, and the API's move to `/api/v2` comes up when the client touches its API client.
  2. **A main repo with submodules side by side.** "Make sure all the submodules now use the term member instead of user", said in the main repo, is kept for both submodules. Each places it in its own instruction files at its next session, and until then it applies, also when Claude edits them through the submodule paths.
  3. **A game split into engine, tools and server.** "Nobody touches the network protocol until the refactor merges" with `--repos all` stops edits to it in all three, and ends when the branch merges.
  4. **All your own repos.** One folder whose `repos.json` matches `github.com/you/*`. "Never run the database reset script, in any of my repos" is a block in every repo you have and every one you start later.
  5. **Client work kept apart.** One folder per client, each matching that client's org. Nothing recorded for one client ever reaches another's repos.
  6. **Laptop and desktop.** The same private git repo as the shared memory on both machines.
  7. **A team.** A git repo the team owns. A hold one person sets stops a teammate's Claude, with name, date and reason.
- **Configuration:** one option, "Shared memory"; how a location is read; quotes for spaces; the sync-root warning.
- **Shared memory:**
  - folder setup and git setup;
  - `repos.json` with `about` and the pattern rules;
  - `--repos`, notes and `--files`, pending conventions, submodules;
  - for git: who sees what.
- **What it writes where:** `shared/<id>/` and the inside of a shared memory.
- **On uninstall:**
  - Removed: the data folder.
  - Not removed: shared folders, git repos, `CLAUDE.md` lines, `.claude/rules/`.
  - Before uninstalling: `sutarta shared show` and `sutarta shared remove`. After: delete `repos.json`, `memories/` and `README` by hand.
- **Network**, the **command table** and **Architecture** follow.

### Order of commits

Each commit passes `node --test tests/core/*.test.mjs tests/adapters/*/*.test.mjs` and `tests/selftest.sh`.

1. **Move git work into `core/transports/git.js`.**
2. **Transport interface and folder transport.**
3. **One option, "Shared memory".** `parseLocations`, `plugin.json`, `coreEnv`, `handOff`; folder locations end to end; a listed folder is the yes; a listed repo's memories all live in the folder; `teams/` → `shared/`; `team.json` → `repos.json`; the sync-root warning.
4. **Concurrency.** The folder lock, the id check, 8-hex ids, the file-name filter.
5. **The name.** "Team" leaves the CLI, messages, skill, state names and tests. Static check.
6. **Agent attribution and agent-only rules.** `host`, `ended_host`, `breach_host`, `via`, `--for`.
7. **Notes match files.** `--files`, a write's added text, guidance.
8. **Repo scope.** `--repos` (strict names), `about` via `connect --about` and `shared describe`, `Applies in:`, the repo list at session start; `--join` removed.
9. **Submodules.** Detection, routing, and `parent` written to `repos.json`.
10. **Conventions and decisions for other repos.** `place --repos|--from|--decline`.
11. **`sutarta shared show` and `remove`.**
12. **Docs and tools.** README, design note, `tests/README.md`, manual scripts, bench.
13. **Scenarios 08 and 09** and their self-test oracles. One paid run of 08, 09, 01 and 06.

### Open questions for the owner

1. **A rule scoped to other repos that ends on a branch merge** ends only when the home repo sees the merge, so in the other repos it lasts until someone works in the home repo again. Acceptable, or should any repo in scope also check the branch when it exists there?
2. **Nested submodules** (a submodule inside a submodule): only direct submodules this round?
3. **A pending convention for `all`** reaches repos that are listed later too, so a new repo gets every past "all repos" convention at its first session. Wanted, or only the repos listed when it was said?
4. **`--decline` per repo** needs the person's words, as lifting a block does. Is that the right weight, or should Claude be allowed to skip a convention that doesn't fit a repo (say, one with no UI)?
