# Adding support for another CLI

sutarta keeps a project's rules (holds, blocks, tasks, "before X, do Y", conventions, lessons) and holds a coding agent to them. All of that is in `core/`, which knows no agent. An **adapter** connects one agent CLI (a **host**) to it, in both directions: it tells core what happens in a session, and it tells the CLI what core answered.

**A CLI is supported when `TEST_HOST=<name> node --test tests/contract/*.test.mjs` passes.** Those tests say what core promises, once, and run on every adapter. `tests/contract/fake/` is the smallest adapter that passes: read it first; with its driver it is under 200 lines.

## What you write

| File | What it is |
|---|---|
| `adapters/<name>/host.js` | `createHost({ env, transcriptPath, envFile })`: an object that describes the CLI (below) |
| `adapters/<name>/hook.js` | `main([event])`: reads the CLI's event, calls core, prints the answer. The CLI runs it as `node core/entry.cjs hook <name> <event>` |
| `adapters/index.js` | one line in `HOSTS`: **this registers the adapter.** `SUTARTA_HOST=<name>` and `--for <name>` work from then on |
| `tests/adapters/<name>/driver.mjs` | plays the CLI for the contract tests; the header of `tests/contract/drivers.mjs` says what it gives |

Nothing in `core/` changes, and no list of names anywhere else. Set `SUTARTA_HOST=<name>` for the `sutarta` command in the agent's shell (`handOff`, below); without it the command takes the default, `claude-code`.

## What the CLI must be able to do

For each event, build a context with `engine.context(host, { cwd, sessionId, turnId, helper })` (`helper`: the id of the helper agent that makes the call, if it isn't the main one), call one function of `core/session.js`, then `engine.after(ctx)`. **Use a new process per event**: core keeps what it has read in memory for one event only.

| When | Call | Without it |
|---|---|---|
| a session starts, resumes, or its context is cleared or compacted | `sessionStart(ctx, { source })` | required |
| the person sends a message | `prompt(ctx, text)` | required |
| before a tool call | `beforeTool(ctx, call)` | required, and the CLI must be able to refuse the call |
| after a call that worked | `afterTool(ctx, call)` | required |
| after a shell command that failed | `toolFailed(ctx, call)` | required: see below |
| the agent ends its turn | `turnEnd(ctx, { quiet, reply, scheduled })` | required, and the CLI must be able to send the agent back to work once; `quiet: true` the second time. `scheduled`: the prompts the agent has set for later, so that they don't count as the person's when they come back; leave it out if the CLI has none or doesn't say |
| a helper agent starts | `helperStart(ctx, { loads })` | optional: helpers aren't told the rules at their start, but their calls are still checked. Without `helper` in the context, a note meant for whoever wrote a random-looking string can go to another agent |

`call` is a `ToolCall` (end of `core/host.js`): `read`, `write`, `shell` or `other`, with the file, the text or the command. A write should carry the file's text before and after; without them core sees only what was added.

**A failed command must not be reported as one that worked.** "Run the tests before you push" would then be met by tests that failed, and no lesson would ever be offered. If the CLI doesn't say how a command ended, call neither function for it: rules that wait for a command then stay unmet, which is the safe side.

Each call returns nothing, or an object with one or more of these:

| Field | What the CLI must do |
|---|---|
| `deny` | not run the call, and give the agent this text |
| `context` | give the agent this text |
| `notice` | show the person this text |
| `block` | (turn end) keep the agent working, with this text to answer |
| `ask`, `command` | ask the person; on a yes, run `command` in place of the original. **If the CLI can't ask, refuse the call with this text: never let it run.** The person then runs it in their own terminal |
| `allow` | optional: run the call without the CLI's own permission prompt |

An adapter that asks must also take the approval back out of a command (`withoutToken` in `core/approval.js`) before it reports that the command ran.

## What `createHost` must give

Types and details are in `core/host.js`; `pnpm typecheck` fails when a required member is missing.

- `name`: the adapter's folder name. `env`: the environment, with the CLI's own settings mapped to `SUTARTA_*`.
- `dataRoot`: the folder sutarta keeps its data in, or null when unknown. It must outlive sessions and updates.
- `files`: the CLI's instruction files: which there are, what kind each is, where a project-wide line goes, where a rule for one folder goes.
- `writeKind`, `knowledgeFiles`, `writesKnowledge`: is a write aimed at an instruction file; which files to check at the end of a turn for secrets and duplicates; which shell commands write into one.
- `isAgentMemory`, `memoryIndex`: the CLI's own memory. If it has none: `() => false` and `''`.
- `heard`: the words the person said this session, or `null` if the adapter can't read them. With `null`, the reason given for a rule isn't checked against what the person said.
- `handOff`: at session start, give the agent's shell what the `sutarta` command needs: `SUTARTA_HOST`, `SUTARTA_DATA`, `SUTARTA_PROJECT_ROOT`, `SUTARTA_SESSION`.
- `words`: the CLI's names for things, used in core's messages.

## What it may leave out

| Member | Without it |
|---|---|
| `judges` | no model is asked whether a message holds a rule; only clear wordings ("from now on…") are asked about at the turn's end |
| `typed`, `personPart`, `typedTurn` | every message counts as typed by the person |
| `byPerson` | whoever runs the command outside a session counts as the person |
| `attended` | the session counts as attended. Set `false` where nobody is there |
| `texts`, `lastHeard` | what needs the person's own words can't be confirmed: sharing through a git repo, turning usage stats on |
| `personSet`, `saveShared`, `saveStats` | the person sets the shared space and usage stats by hand; core tells them how (`words`) |
| `guardSetting`, `ownEnv` | an agent that changes the CLI's own sutarta settings, or its variables on a command line, isn't stopped |
| `isSwept` | instruction files outside the project, such as the person's own, aren't checked after this session writes to them. Inside it, a string that only looks random is refused once when the edit tool writes it, and every time in a shell command, instead of being let in with a note to the agent. One that only its surroundings mark as a secret ("the password is …") gets by on the second try, and the sweep then takes it out |
| `folderRules`, `scoped` | rules for one folder reach the agent only as the CLI loads them itself, and `sutarta why` can miss some |
| `sizeNotice` | nothing is said when the main file grows long |
| `agentCommit` | a commit another agent made that undoes the agent's work counts as the person's |
| `knownHosts` | `--for` takes only this host's name. Give `KNOWN_HOSTS` from `adapters/index.js` |
| `pluginDir` | `sutarta hook install` can't set up the commit check |
| `version` | left out of `sutarta report` |

A driver lists in `can` which of four optional parts its CLI has. With `ask` (it can put a question to the person) and `sweep` (`isSwept`), the same tests expect another answer: a question instead of a refusal, a note instead of one. Tests about `judge` (`judges`) and `helpers` (helper agents) run only for a CLI that has them, as there is nothing to test without. No other contract test is skipped. What an adapter adds beyond this page (reading the CLI's transcript, its settings, its output format) gets tests of its own in `tests/adapters/<name>/`.
