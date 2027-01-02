# Adding support for another CLI

sutarta keeps a project's rules (holds, blocks, tasks, "before X, do Y", conventions, lessons) and holds a coding agent to them. All of that is in `core/`, which knows no agent. An **adapter** connects one agent CLI (a **host**) to it, in both directions: it tells core what happens in a session, and it tells the CLI what core answered.

**A CLI is supported when `TEST_HOST=<name> node --test tests/contract/*.test.mjs` passes.** Those tests say what core promises, once, and run on every adapter. `tests/contract/fake/` is the smallest adapter that passes: read it first; with its driver it is under 200 lines.

## The state of an adapter

It stands in one place: the badges under the title of the [README](../README.md#agents). A new adapter adds one badge there, linked to its own section under "Install", and a column in "What differs". It comes off the "Planned" line.

- **preview**: the contract tests pass, and it installs and runs in the real CLI. Hardly any real sessions yet.
- **experimental**: the contract tests pass, and it has done what the README says in a few real sessions.
- **stable**: the [scenarios](../tests/README.md#scenarios) have been run with real sessions of that CLI, and the results are in [docs/proof](proof/).

What was tried, what failed and what is untried goes into the adapter's page in [docs/design](design/), for whoever works on it next: [Codex](design/codex-adapter.md#real-sessions), [pi](design/pi-adapter.md). The README gets the badge, how to install and update it, and what someone must know before they use it.

Which CLIs were looked at for a next adapter, and what each lacks: [roadmap](roadmap.md#more-agents).

## What you write

| File | What it is |
|---|---|
| `adapters/<name>/host.js` | `createHost({ env, transcriptPath, envFile })`: an object that describes the CLI (below) |
| `adapters/<name>/hook.js` | `main([event])`: reads the CLI's event, calls core, prints the answer. The CLI runs it as `node core/entry.cjs hook <name> <event>` |
| `adapters/index.js` | one line in `HOSTS`: **this registers the adapter.** `mark` is the variable the CLI gives every command of its agent; without it the agent would count as the person. `SUTARTA_HOST=<name>` and `--for <name>` work from then on |
| `adapters/<name>/folders.js` | where the CLI keeps sutarta's data, with its line in `FOLDERS` in `adapters/others.js`: the agents beside it leave that alone, also before the CLI was ever started |
| `adapters/<name>/skills/remember/SKILL.md` | what the agent is told about recording a rule. Start from Codex's. It is read whole at every save, so only what matters every time stands there |
| `adapters/<name>/skills/remember/<topic>.md` | what only matters sometimes: `sutarta help <topic>` prints it (`block`, `change`, `lesson`, `repos`) |
| the CLI's manifest | what the CLI reads to find the hooks and the skill, such as `.codex-plugin/plugin.json`, or the `pi` key in `package.json`. `scripts/release.mjs` lists the files with a version, and those whose change needs a changelog line |
| `tests/adapters/<name>/driver.mjs` | plays the CLI for the contract tests; the header of `tests/contract/drivers.mjs` says what it gives |

Before that, write down what the CLI offers and what you saw it do: [the pi design](design/pi-adapter.md) is an example, two pages long.

**How the CLI starts the hook.** Its own Node may be too old or missing, so go through a `run.sh` like Codex's, with `scripts/find-node.sh`. A CLI that loads extensions into its own process gets a thin one, which starts a process for each event and turns the answer into what the CLI wants: `adapters/pi/extension.js`. Core is never imported there. When the hook gives no answer before a call, refuse that call; at any other event, let the session go on.

If your adapter asks git something, use `git()` in `core/git.js`: a repo's config can name programs for git to start, and a hook may run outside the CLI's sandbox.

Nothing in `core/` changes. Outside it, one more place knows the CLIs by name: `unloaded` and `offer` in each adapter's `files.js` (instruction files of the others). Set `SUTARTA_HOST=<name>` for the `sutarta` command in the agent's shell (`handOff`, below); without it the command takes the default, `claude-code`.

## What the CLI must be able to do

For each event, build a context with `engine.context(host, { cwd, sessionId, turnId, helper })` (`helper`: the id of the helper agent that makes the call, if it isn't the main one), call one function of `core/session.js`, then `engine.after(ctx, result)`, and send what that returns. **Use a new process per event**: core keeps what it has read in memory for one event only.

`turnId` is required: the same for every event of one turn, and a new one with each message of the person. If the CLI has none, make one when a message comes in, also one sent while the agent works, and keep it for the session: in a file under `dataRoot`, or in the extension, if yours lives as long as the session. Without it core remembers nothing about a turn: a rule in the message doesn't come up again, and a failed command teaches nothing.

| When | Call | Without it |
|---|---|---|
| a session starts, resumes, or its context is cleared or compacted | `sessionStart(ctx, { source })` | required |
| the person sends a message | `prompt(ctx, text, { planning })` | required. `planning`: the agent can only plan now, so what was said before and not recorded waits for a later message; leave it out if the CLI has no such mode |
| before a tool call | `beforeTool(ctx, call)` | required, and the CLI must be able to refuse the call |
| after a call that worked | `afterTool(ctx, call)` | required |
| after a shell command that failed | `toolFailed(ctx, call)` | required: see below |
| the agent ends its turn | `turnEnd(ctx, { scheduled })` | required. The agent is never sent back to work. `scheduled`: the prompts the agent has set for later, so that they don't count as the person's when they come back; leave it out if the CLI has none or doesn't say |
| a helper agent starts | `helperStart(ctx, { loads })` | optional: helpers aren't told the rules at their start, but their calls are still checked. Without `helper` in the context, a note meant for whoever wrote what may be a secret can go to another agent |

`call` is a `ToolCall` (end of `core/host.js`): `read`, `write`, `shell` or `other`, with the file, the text or the command. A CLI whose agent reads files only through the shell never sends `read`. A call that changes several files is one `write` for each; when one is refused, refuse the whole call. A write should carry the file's text before and after (`edit`). Without them all the text you give counts as added, and a rule written into an instruction file isn't checked for a duplicate; the secret checks still run.

**A failed command must not be reported as one that worked.** "Run the tests before you push" would then be met by tests that failed, and no lesson would ever be offered. If the CLI doesn't say how a command ended, call neither function for it. A rule that waits for a command then stays unmet. But a block that is only watched (a rule nobody has broken yet) never becomes a firm one: it refuses the command once in each turn, and lets it run the second time.

Each call returns nothing, or an object with one or more of these:

| Field | What the CLI must do |
|---|---|
| `deny` | not run the call, and give the agent this text |
| `context` | give the agent this text. If the CLI can't do that before a call without refusing it, give it before the agent's next step, best as a message of its own: at the end of a file's content it can pass for part of the file |
| `notice` | show the person this text |
| `ask`, `command` | (only with `asks`, below) put this text to the person; on a yes, run `command` in place of the original. **On anything else, don't run the call** |
| `allow` | optional: run the call without the CLI's own permission prompt |

**Try a refusal on the real CLI.** An answer it doesn't support can let the call run: Codex does that with `ask`. Often this needs no login: point the CLI at a local script that answers like a model, with the calls you want to see. And where the CLI can do it, a hook that crashes or hangs before a tool call must refuse the call.

An adapter that asks must also take the approval back out of a command (`withoutToken` in `core/approval.js`) before it reports that the command ran.

## What `createHost` must give

Types and details are in `core/host.js`; `pnpm typecheck` fails when a required member is missing.

- `name`: the adapter's folder name. `env`: the environment, with the CLI's own settings mapped to `SUTARTA_*`. Start from `ownEnv(env, name)` in `adapters/index.js`: a CLI can be started from another one's shell, and that one's session, data folder and shared space are in the environment then.
- `dataRoot`: the folder sutarta keeps its data in, or null when unknown. It must outlive sessions and updates, and be this CLI's alone: rules, sessions, stats and the person's yes to a shared space are all kept there. Take `dataFolder(env, name)` from `adapters/index.js` first (it reads `SUTARTA_DATA`), then the folder the CLI gives, or, if it gives plugins none, one of sutarta's own in the CLI's config folder. With null there is no sutarta: every call in the table above throws `the data folder is unknown`, nothing is held back, and the `sutarta` command stops with `words.noData`. Catch it at the session start and show it to the person.
- `files`: the CLI's instruction files: which there are, what kind each is, where a project-wide line goes, where a rule for one folder goes. `kind` must say `env` for the project's `.env` files (`.env`, `.env.local`, `.env.example`): with another kind, an edit that puts a key where it belongs is refused.
- `writeKind`, `knowledgeFiles`, `writesKnowledge`: is a write aimed at an instruction file; which files to check at the end of a turn for secrets and duplicates; which shell commands write into one.
- `isAgentMemory`, `memoryIndex`: the CLI's own memory. If it has none: `() => false` and `''`.
- `heard`: the words the person said this session, or `null` if the adapter can't read them. With `null`, the reason given for a rule isn't compared with what the person said, and the agent isn't asked about it.
- `handOff`: by the time the `sutarta` command runs, give the agent's shell what the `sutarta` command needs: `SUTARTA_HOST`, `SUTARTA_DATA`, `SUTARTA_PROJECT_ROOT`, `SUTARTA_SESSION`. Hand over `SUTARTA_SHARED` too, empty when there is none and it came from another CLI (`fromAnother`). The person's own terminal has none of these. Where core leaves a command to them, it writes it out with `SUTARTA_HOST` and `SUTARTA_DATA` in front (and `SUTARTA_SHARED`, if set), and they run it in the project's folder: `createHost` must work from that alone.
- `words`: the CLI's names for things, used in core's messages.

## What it may leave out

| Member | Without it |
|---|---|
| `asks` | what needs the person's approval (ending a rule, the commit check, …) is refused, and the agent gets the whole command for the person to run in their own terminal. Set `true` only if the CLI can put a question to the person and run another command in place of the original, and only in sessions where no program can answer for them |
| `judges` | no model is asked whether a message holds a rule; only clear wordings ("from now on…") are noticed, and come up once more when they weren't recorded. The session start tells the agent to judge the rest itself |
| `typed`, `personPart`, `typedTurn` | every message counts as typed by the person, but for the notes of Solo and what Paseo sends for an agent or a schedule, which core knows |
| `agentId` | with "my word in a message is enough" on, words that another agent passes on never count as come in unmarked in its own session; only an agent named with `sutarta trust <id>` can pass them on. Give the id by which an orchestrator's marker names this session |
| `nested` | in a session started from inside another CLI's agent, a shared space the person named isn't asked about, though the command then refuses it. Give `isNested` from `adapters/index.js` when the CLI can ask |
| `typedByPerson` | nothing run in a session is the person's, also what they type into its own shell prompt, where that gets the same environment as the agent's commands. Core settles the rest for every CLI: with a session's variable or any CLI's `mark` set, nobody counts as the person |
| `attended` | the session counts as attended. Set `false` where nobody is there |
| `texts`, `lastHeard` | it can't be told that the person named a place, so with `asks` they are asked each time, and without it this isn't done from a session, also when they named it: `sutarta shared use` (a folder too), `shared cover`, sharing through a git repo. Usage stats aren't turned on from a session either. Core tells the agent what the person does instead: a setting (`words`), or a command in their own terminal |
| `personSet`, `saveShared`, `saveStats` | the person sets the shared space and usage stats by hand; core tells them how (`words.setByHand`, `words.setStats`, `words.statsOn`: each is given the whole command for their own terminal, which has no `sutarta` on its PATH) |
| `guardSetting`, `ownEnv` | an agent that changes the CLI's own sutarta settings, or its variables on a command line, isn't stopped |
| `switchesOff` | an agent that switches sutarta off in the CLI isn't stopped. With `asks`, the person is asked; a CLI that can't ask refuses it in `guardSetting`, as Codex and pi do. `undoes` in `core/guards.js` reads what a line does to the installed copy |
| `agentFolders` | the agent can write into sutarta's data folder in another agent CLI that wasn't used in one of the person's projects yet, and so make up a yes there. Give the one from `adapters/others.js` |
| `isSwept` | instruction files outside the project, such as the person's own, aren't checked after this session writes to them. Inside it, a note about what may be a secret comes for the files `knowledgeFiles` lists and for ordinary code and docs, not for others the CLI reads, such as its settings |
| `folderRules`, `scoped` | rules for one folder reach the agent only as the CLI loads them itself, and `sutarta why` can miss some |
| `sizeNotice` | nothing is said at the session start when the main file grows long. `sutarta place` still warns, past `files.longLines` lines |
| `agentCommit` | a commit another agent made that undoes the agent's work counts as the person's |
| `knownHosts` | `--for` takes only this host's name. Give `KNOWN_HOSTS` from `adapters/index.js` |
| `pluginDir` | `sutarta hook install` refuses: it can't set up the commit check |
| `version` | left out of `sutarta report` |
| `givenData` | the project's rules are never shared with the person's other agents on the machine (`core/together.js`). Give the data folder only when the CLI itself named it, never one from `SUTARTA_DATA`: a repo can set a variable |
| `mains`, `unloaded`, `offer` (in `files`) | `sutarta place` replaces an earlier version only in the main file; recorded lines in instruction files of other agents that this one doesn't load aren't given to it; nobody offers to connect the files |

A driver's calls are synchronous: each returns what was said, so start the hook with `spawnSync`. It lists in `can` which of six optional parts its CLI has. With `ask` (`asks`), `sweep` (`isSwept`) and `allow` (it can run a call without its own permission prompt), the same tests expect another answer: a question instead of a refusal, a check of files outside the project, an approval instead of nothing. Tests about `judge` (`judges`) and `helpers` (helper agents) run only for a CLI that has them, as there is nothing to test without; the note a hold gives when a file is read is expected only with `read`. No other contract test is skipped. **What a CLI can't do at all** goes into the driver's `cannot`: the exact title of the test, and the reason. That test must then fail; when it passes, the entry has to go. Codex has two. `tests/contract/without.test.mjs` checks each row of this table on the fake CLI, which has none of it. The tests run in a home folder of their own. For what you try by hand a temp `HOME` isn't enough, as the place for shared rules comes from the system's user record: import `tests/helpers.mjs` first. What an adapter adds beyond this page (reading the CLI's transcript, its settings, its output format) gets tests of its own in `tests/adapters/<name>/`.
