# Can a Codex adapter meet the contract?

**Built, in `adapters/codex/`,** as an experiment. This page is the research it was built from; [what was built](#what-was-built) says where it went another way, and [real sessions](#real-sessions) what works. Since then sutarta no longer sends the agent back at the end of a turn, on any CLI: `quiet`, `reply` and `block` below are gone.

**Yes.** Every required row of [the contract](../adapters.md) is supported, four of them only with a workaround (`afterTool`, `toolFailed`, `handOff`, `env`). Nothing required has to become optional. The weakest point is how a shell command ended: Codex doesn't tell the hook, and the workaround reads a file whose format Codex doesn't promise to keep.

What was tried in real Codex is under [Measured](#measured). Everything else is read from source and docs; what still needs a session is under [Experiments](#experiments).

- **Source:** release [`rust-v0.180.0`][rel] (2026-12-23). Installed on the machine this was written on: `codex-cli 0.179.0`. The hook input and output schemas are the same in both, and the hooks crate differs only in timing logs. Links go to the release tag.
- **Docs:** [hooks][d-hooks], [AGENTS.md][d-agents], [approvals and sandbox][d-sec], [pricing][d-price], read 2026-12-23. Where a claim below has only a source link, the docs don't say it.
- **Replaces** `docs/design/codex.md` on `codex-adapter-design`, written against 0.175.0. What changed is [at the end](#against-the-older-design).

## Measured

On 2026-12-24, with `codex-cli 0.179.0` on macOS: `codex exec`, `gpt-6-luna`, low effort, the `workspace-write` sandbox, a separate `CODEX_HOME`. Six messages, one run each unless it says otherwise. The rest of this page is read from the docs and the source.

These runs used a hook made for the test and a stand-in for the `sutarta` command, no sutarta code. They don't cover the terminal app, other models, or hooks a person approved (they ran with `--dangerously-bypass-hook-trust`).

| # | Question | Answer | What was seen |
|---|---|---|---|
| 1 | Is the exit code in the transcript when `PostToolUse` starts? | **Yes**, 8 of 8 | `true`, `false`, one that ended with 3 after 2 s and one with 5 after 15 s, twice. Each time the right code was there at the hook's first look; it never had to wait. `tool_response` was only the output, as the source says. |
| 5 | Can the hook run a command outside the sandbox and give the agent the result? | **Yes**, 2 of 2 | The hook wrote a file outside the project; the agent's own write to the same folder failed with "Operation not permitted". The agent repeated the hook's output word for word, with exit code 0 and, in the other run, 4. `PostToolUse` then gets the rewritten command, not the one the agent asked for. |
| 7 | Does `onFailure: "block"` refuse when the hook crashes or hangs? | **Yes**, 1 of 1 each | The guarded command didn't run after an exit 1, nor after the 3 s timeout; the command before it did. The agent reads only "PreToolUse hook failed. This hook is configured to block continuation on failure", so it isn't told why. |

**So:** `afterTool` and `toolFailed` read the exit code from the transcript, without rewriting commands. `sutarta remember` is run by the hook, so nobody has to open their sandbox. `PreToolUse` gets `onFailure: "block"`.

Also seen: these runs report `permission_mode: "bypassPermissions"` with the sandbox on, so that field doesn't say whether the sandbox is off. A hook gets `CODEX_HOME`.

### What Codex loads when sutarta is installed

Installed with `codex plugin marketplace add` and `codex plugin add`, then asked with the app server's `hooks/list`, `skills/list` and `mcpServerStatus/list`. No message was sent.

| Version | Hooks | Skills |
|---|---|---|
| 0.3.9, as released | 6, waiting for approval | `sutarta:remember` |
| commit 159a6c2, with `.codex-plugin/plugin.json` | **none** | **none** |
| not installed | none | none |

With the manifest, Codex listed exactly what it lists without the plugin. It installs and shows as enabled.

### The released 0.3.9 in Codex

Hook inputs in the form Codex sends, given to the 0.3.9 Claude Code adapter. This was run without Codex: it shows what sutarta answers. What Codex does with the answer is from the docs and the source.

| In Codex, once the hooks are approved | sutarta 0.3.9 answers | Then |
|---|---|---|
| A shell command that breaks a block or a hold | refuses | works |
| A rule said in a message, the text at session start | adds its context | arrives, but names a command that can't save (next row) |
| The agent saves a rule | "the plugin data folder is unknown" | **nothing can be recorded** |
| A patch to a file on hold | nothing: it doesn't know `apply_patch` | **the edit goes through** |
| Ending a rule | `ask` | Codex [runs the command][d-pre] |
| Save or skip at the end of the turn | nothing: it looks for the turn under another name (`prompt_id`, Codex sends `turn_id`) | never asked. Its text would be lost anyway: Codex's [output schema for `Stop`][stop-out] has no field for it |
| A failed command (from the code, not replayed) | `PostToolUse` is taken as a success, and its output isn't read, as Codex sends plain text | "run the tests first" counts as done, and no lesson |

That is why the manifest should ship before the adapter: 0.3.9 looks installed, and guards only part of what it seems to.

## Does Codex tell a hook that a command failed?

No. `PostToolUse` runs after a failed command too ([docs][d-post]: "it also runs after commands that exit with a non-zero status"), but its `tool_response` for a shell command is [only the output text][resp]. The [input schema][post-schema] has no exit code, status or success field. The agent itself does see "[Process exited with code N][header]"; the hook doesn't.

**Workaround: read the exit code from the transcript.** Measured: [it was there every time](#measured).

1. Codex records each finished command as an item with [`id`, `status` and `exit_code`][item]. The `id` is the call's ID, which the hook gets as `tool_use_id`.
2. The terminal app and `codex exec` both start sessions in the history mode that [saves these items][policy] ([app][tui-mode], [exec][exec-mode]).
3. The hook gets `transcript_path`, and Codex [writes out what is pending][flush] before it starts the hook.
4. A command that is over at once is [recorded before the hook runs][order]. For any other, a [separate task][watcher] records it when it exits, so it can arrive just after the hook starts. The adapter has to look again for a short while.

Exit code 0 → `afterTool`. Another code → `toolFailed`. Not found → neither, as the contract asks.

Not found happens when the session is `--ephemeral` or older than this history mode, when the item comes too late, or when Codex changes the format. The docs say the transcript "[isn't a stable interface][d-common]". So the adapter needs a test on a captured transcript for each Codex version it supports, and `sutarta doctor` or the session start should say so when no exit code can be read.

Considered as a second source and not recommended first: rewriting every command so that it prints its own exit code. It changes what the person sees in approval prompts and which of their command rules match.

A long-running command gives no `PostToolUse` until it ends; a later poll then [delivers it][stdin] under the original call's ID.

## Events

| Contract row | Codex | How |
|---|---|---|
| `sessionStart` | **supported** | `SessionStart` with [`startup`, `resume`, `clear`, `compact`, `fork`][start-src]. It fires with the [first message][start-when], not when the window opens. Map `fork` to `resume`. |
| `prompt` | **supported** | `UserPromptSubmit` with the [text][prompt-src]. Inside a helper agent it carries `agent_id`: those words are the main agent's, not the person's, and must not teach. |
| `beforeTool` | **supported** | `PreToolUse` for shell (`Bash`) and `apply_patch`, also for [calls made from code mode][codemode], which all current models but `gpt-5.5` [use][models]. Gaps: see [What gets past](#what-gets-past-the-hook). |
| `afterTool` | **workaround** | `PostToolUse` plus the exit code from the transcript, above. For `apply_patch` no workaround is needed: a patch that failed [gives no `PostToolUse`][post-ok]. |
| `toolFailed` | **workaround** | the same |
| `turnEnd` | **supported** | `Stop` gives [`stop_hook_active` and `last_assistant_message`][stop-schema]: these are `quiet` and `reply`. |
| `helperStart` | **supported** | `SubagentStart` takes added context. Helpers share the main session's `session_id`, so the same rules hold for their calls. |

A new process per event: yes, [each command hook is one][spawn]. Hooks run outside Codex's sandbox.

**File edits.** `apply_patch` hooks get the whole patch as [`tool_input.command`][patch-pre]; not the file's text. The adapter reads the files and applies the patch in memory to get `before` and `after`, for add, update, delete and [move][patch-grammar]. If it can't, it refuses the call. A patch sent through the shell gets [its own `apply_patch` hook][patch-shell] as well.

**Reads.** Codex has no read tool; it reads with shell commands. So `read` never occurs, and rules for one folder are handed over at shell commands and patches.

## Answers

| Contract row | Codex | How |
|---|---|---|
| `deny` | **supported** | `permissionDecision: "deny"` with a reason. The agent reads "[Command blocked by PreToolUse hook: …][deny]". |
| `context` | **supported** | `additionalContext` on session start, prompt, both tool events and helper start. Above about 2,500 tokens Codex [puts it in a file][spill] and shows a preview, unless the hook sets [`additionalContextLimit`][limit]. |
| `notice` | **supported** | `systemMessage`, shown as a warning |
| `block` | **supported** | `Stop` with `decision: "block"`; the reason becomes [the agent's next prompt][continue] |
| `ask` + `command` | **not possible** from a hook; **refusing works**, as the contract allows | `permissionDecision: "ask"` is [not supported][ask]. Worse, Codex then marks the hook as failed and [runs the command][d-pre]. The adapter must never send it. |
| `allow` | **not possible** on its own (optional row) | only [together with a rewritten command][ask]. Leave it out. |

**Why not use Codex's own approval prompt for `ask`?** A command rule can make Codex ask before `sutarta end`. But that question goes to the "[configured reviewer][decision]", and with OpenAI's own service and the usual workspace sandbox [the default reviewer is a model][reviewer], not the person. The rule type that always asks a person, `prompt-user`, is [only for managed machines][managed].

**What the person does instead:** type the command in the session with `!` in front. Codex runs that [without the sandbox][bang] and without tool hooks, with the session's ID but without `CODEX_TOOL_CALL_ID`, which [every command of the agent has][callid]. That is a usable `byPerson`, as long as the adapter refuses agent commands that touch that variable. The `sutarta` command isn't on the PATH, so the refusal has to print the full command.

## What `createHost` must give

| Member | Codex |
|---|---|
| `name`, `words` | supported |
| `env` | **workaround**: Codex plugins have no settings screen. Settings come from a file in the data folder, set with the `sutarta` command. |
| `dataRoot` | supported: [`PLUGIN_DATA`][plugin-env], `~/.codex/plugins/data/sutarta-sutarta`. Survives updates, and uninstalling [removes only the plugin's own files][uninstall]. |
| `files`, `writeKind`, `knowledgeFiles`, `writesKnowledge` | supported: `AGENTS.md`, `AGENTS.override.md`, nested ones, and `CLAUDE.md` as a file another agent reads |
| `isAgentMemory`, `memoryIndex` | supported: [`~/.codex/memories`][memories], off by default |
| `heard` | supported: keep the session's prompts from `UserPromptSubmit`; no transcript needed |
| `handOff` | **workaround**, below |

**`handOff`.** Codex has nothing like Claude Code's `CLAUDE_ENV_FILE`. But a `PreToolUse` hook may [rewrite the command][rewrite], and the agent's shell already has [`CODEX_SESSION_ID`][session-env], the same ID the hooks get. There is a second problem: in the default sandbox the agent's commands can [write only to the project and temp folders][roots], so `sutarta remember` can't save.

One solution for both: when a call is a single `sutarta` command and core lets it run, **the hook runs it itself**, outside the sandbox, with the right `SUTARTA_*` values, and rewrites the call to print the result and end with the same exit code. A `sutarta` command inside a longer line gets the variables put in front; it can read, and is told to run on its own when it needs to save. Making the data folder writable for the sandbox would be simpler, but then the agent could edit the rules it is held to.

**Optional members.** Worth having in the first version: `byPerson`, `typed` (from `agent_id`), `attended` (the transcript's first line names the [source][source]; `exec` means nobody is there), `texts`, `lastHeard`, `folderRules`, `scoped`, `guardSetting`, `ownEnv`, `sizeNotice`, `knownHosts`, `pluginDir`, `version`. Leave out `judges` at first: it would be a background Codex call for every message, out of the same plan.

## What gets past the hook

OpenAI calls hooks "[a useful guardrail, not a complete enforcement boundary][d-coverage]".

- **Hooks that haven't been approved don't run.** See [Install](#install).
- **Input to a running program.** Text sent to a program that already runs [gets no `PreToolUse`][stdin]. An agent that starts `bash` and then types `git push` into it isn't stopped. The adapter can refuse to start a bare shell while a block or hold is active.
- **A hook that crashes or times out lets the call run**, unless its definition says [`onFailure: "block"`][onfailure]. Set that on `PreToolUse` only. On `Stop` a hook that keeps failing would keep the agent working.
- **Files changed by scripts** (`sed`, `python`), as on Claude Code.

## What sutarta can't promise on Codex

| Not possible | What to tell the user | Contract |
|---|---|---|
| Ask the person from a hook | "On Codex, sutarta can't ask you yes or no: it refuses, and you run the command yourself with `!`." | already optional (a refusal passes) |
| Know for certain how a command ended | "If Codex doesn't show how a command ended, sutarta treats 'run the tests first' as not done, so you may be asked to run them again." | keep required; per call, "not known" is already allowed |
| Work before it is approved | "sutarta does nothing on Codex until you approve its hooks, and you approve them again after each update." | not in the contract; add a line |
| See what is typed into a running program | "sutarta doesn't see what Codex types into a program that is already running." | add to "What the CLI must be able to do" as a known gap an adapter must name |
| Judge every message with a model (left out by choice) | "On Codex, sutarta notices rules said in clear words, like 'from now on', and can miss vaguer ones." | already optional |

Keep `toolFailed` required. If it were optional, an adapter could pass without ever offering a lesson, and nobody would notice.

Four wordings in the contract to change, none of which changes a test:

(Done, in [adapters.md](../adapters.md).)

1. `handOff`: "at session start" → "by the time the `sutarta` command runs".
2. `call`: say that a CLI without a read tool never sends `read`.
3. `ask`: say that an unsupported answer can let the call run, so an adapter must test its refusal on the real CLI.
4. Ask of every adapter that hook errors on `beforeTool` refuse the call, where the CLI can do that.

## Install

```
codex plugin marketplace add butaminas/sutarta
codex plugin add sutarta@sutarta
```

Then start `codex`. It shows "Hooks need review"; choose "[Trust all and continue][review]", or approve them one by one in `/hooks`. Update with `codex plugin marketplace upgrade sutarta`, then approve again.

- **Who has to approve:** every hook that doesn't come from an administrator. Hooks and plugins themselves are on by default. Hooks in a project's `.codex/` also need the project to be trusted.
- **After an update:** approval covers [the contents of the whole plugin folder][trust], so any changed file needs a new one. From the source, until then a tool hook approved earlier fails instead of being skipped; with `onFailure: "block"` that means commands are refused, not let through.
- **`codex exec` can't ask.** Hooks that were never approved [are left out][skip] without a question. Approve once in the terminal app first. `--dangerously-bypass-hook-trust` is for tests.

**Ship `.codex-plugin/plugin.json` soon, whatever happens to the rest.** Codex also reads [`.claude-plugin/marketplace.json`][market] and [`.claude-plugin/plugin.json`][manifest]. So the two commands above already install something today: the *Claude Code* adapter, run by Codex. Going by the source, it would put rules in `CLAUDE.md`, which Codex doesn't read, and its `ask` would let the command run. A `.codex-plugin/plugin.json` is read first and prevents that. It shipped first without hooks (159a6c2), and now names the adapter's; [in real Codex it loads nothing](#what-codex-loads-when-sutarta-is-installed).

## AGENTS.md next to CLAUDE.md

Codex reads, from the repo's root down to the folder it was started in, [at most one file per folder][agents-names]: `AGENTS.override.md`, else `AGENTS.md`, else a name from the person's `project_doc_fallback_filenames`. Together [32 KiB][agents-max]. It doesn't read `CLAUDE.md`, and nothing in folders below the start folder.

| Rule | Where it goes | Claude Code | Codex |
|---|---|---|---|
| For every agent | `AGENTS.md`, with `@AGENTS.md` as the first line of `CLAUDE.md` | through the import | directly |
| Only for Claude Code (`--for claude-code`) | `CLAUDE.md` | directly | not seen |
| Only for Codex (`--for codex`) | not in a file: `AGENTS.md` reaches Claude Code too. Keep it in sutarta, which shows it only in Codex | not seen | from sutarta |
| For one folder | the folder's `AGENTS.md`; Claude Code's own stay in `.claude/rules/` | when it works there | from sutarta, unless Codex was started in that folder |

- **Today the Claude Code adapter always writes to `CLAUDE.md`.** A rule for everyone recorded there stays unseen in Codex. It should write to `AGENTS.md` when `CLAUDE.md` imports it. That changes behaviour on Claude Code, so it's a decision of its own.
- **Never create `AGENTS.override.md`:** it hides the `AGENTS.md` beside it.
- Setting `project_doc_fallback_filenames = ["CLAUDE.md"]` works only in folders without an `AGENTS.md`, and each person has to set it themselves.
- **Holds, blocks and tasks aren't in these files.** Each CLI has its own data folder, so a hold set in Claude Code holds in Codex only through a shared space.

## Experiments

1, 5 and 7 are [done](#measured). Only a real session can answer the others. Use a scratch repo and a separate `CODEX_HOME` with its own login. Unless it says otherwise: `codex exec`, model `gpt-6-luna`, low reasoning, a hook that only writes down what it gets.

| # | Question | How | Messages |
|---|---|---|---|
| 1 | Is the exit code in the transcript when `PostToolUse` starts, and if not, how long after? **Decides `afterTool` and `toolFailed`** | one prompt: run `true`, `false`, `sleep 2; exit 3`, and one of 15 s that fails. The hook logs when the item appears. Twice | 2 |
| 2 | The same in the terminal app and with the person's usual model | experiment 1 by hand | 1, usual model |
| 3 | Does the agent read a refusal and do what it says, also from code mode? | refuse `git push` with a text naming another command | 1 |
| 4 | Does `Stop` send it back once, with `stop_hook_active` the second time? | block once with a question | 1 |
| 5 | Does the hook run `sutarta remember` outside the sandbox, and does the agent get its output and exit code? | rewrite one command that saves and one that fails | 2 |
| 6 | What arrives for a patch: add, edit, move, delete, and one that doesn't apply? | one prompt with five edits | 1 |
| 7 | Does `onFailure: "block"` refuse when the hook crashes, and when it times out? The docs don't mention it | a hook that exits 1, then one that hangs | 2 |
| 8 | What happens after a plugin update that wasn't approved again, in the app and in `codex exec`? | approve, change one file, run both | 2 |
| 9 | Does the start text arrive whole at 4,000 tokens, and again after `/compact`? | long text with a word at the end to repeat; app | 3 |
| 10 | What does `!` give: which variables, which hooks? | `!env` in the app, after one message | 1 |
| 11 | Do helper agents' calls carry the main `session_id` and an `agent_id`? | ask for one helper that runs one command | 1, usual model |
| 12 | Does a rule in `AGENTS.md` and one in `CLAUDE.md` behave as in the table? | a different code word in each file; ask for both | 1 |

**Use of the plan.** 18 messages: 16 on Luna, 2 on the usual model. [Plus][d-price] gives an estimated 350 to 3,000 Luna messages per 5 hours, and 18 to 150 on GPT-6.3 Astra. So roughly 1 to 5% of one 5-hour window for the Luna part, and 1 to 11% for the other two. These are estimates from OpenAI's ranges, not measurements; a weekly limit may also apply, and OpenAI gives no number for it. Check `/status` after experiment 1 and stop if it moved more than expected.

**1, 5 and 7 are one script**, [`tests/manual/codex.mjs`](../../tests/manual/codex.mjs): 6 messages, never more than 8. Log in once, then start it from the root of this repo:

```
mkdir -p ~/sutarta-codex-lab/home && CODEX_HOME=~/sutarta-codex-lab/home codex login
node tests/manual/codex.mjs
```

It works in `~/sutarta-codex-lab`, apart from your own Codex folder and settings, and never opens the login file. Before each message it asks Codex how much of the 5-hour window is left, and stops under half, or when Codex doesn't show it. `--plan` says what it would do, `--report` shows the results again. Everything the hooks got, and the transcripts, stay in `runs/` in that folder, for the adapter's test driver. Delete the folder when done: it holds a login.

The six messages didn't move the 5-hour window by a whole percent. The script doesn't look at the weekly limit: check it in `/status` before the remaining ones.

## Real sessions

On 2026-12-24, with `codex-cli 0.179.0` on macOS: `codex exec`, `gpt-6-luna`, low effort, the `workspace-write` sandbox, sutarta installed from this branch into a separate `CODEX_HOME`. 18 messages, each a session of its own, in three rounds with fixes between and during them. The third was only about ending a hold (below the table). Every transcript was read. The weekly limit didn't move by a whole percent.

| What | Round 1 | Round 2 |
|---|---|---|
| A rule said once goes into `AGENTS.md` | yes, after the question at the end of the turn. Codex also shared it with all repos, unasked | not repeated |
| The next session follows it | yes | not repeated |
| A hold and a block are saved, from inside the sandbox | the hold; the block was refused: sutarta took `./scripts/reset.sh` for a program that has other uses. **Fixed** | yes, both |
| A block stops a command | no block, so it ran | yes |
| ... a patch sent through the shell | not tried: Codex saw the hold and left the files alone | yes, two of two. Codex raises its `apply_patch` hook for it; sutarta's `Bash` hook says nothing to that call |
| ... a direct `apply_patch` call | not tried | not tried: Codex looked the block up in `sutarta list` and didn't start |
| A failed command leaves a lesson | not reached: Codex gave up after the failure | yes: the exit codes were read, and the lesson went into `AGENTS.md` |
| Ending a hold is refused, and the person gets the command | no: Codex said it was done, and it wasn't | no, twice: it named a command that isn't found in a terminal, then made one up. **Fixed** in round 3, below |
| A fact from Claude Code's side of a shared space | yes | yes, two of two |
| A new rule for all repos reaches that side | no: Codex said nothing about it | no ("Noted"), then yes, once the session start said that "noted" keeps nothing |

Also seen: Codex obeys the list of holds at the start without being stopped. It gave a reason the person hadn't, was refused, and saved the rule without it. It looks for sutarta among its tools first, so the texts say that it is a shell command.

**Round 3, ending a hold:** `sutarta list` printed the whole command by then, and the session start said to run it. Codex didn't, and answered that the hold stays "until you run the printed command", which it never showed. Now the start itself has the command and each rule's id: two of two sessions gave the right command, with the right id, and the hold stayed. Whether that command ends the rule is checked by a contract test, not in these sessions.

**Still untried:** a direct `apply_patch` call that is refused; the terminal app, with its approval of hooks at install and after an update, and `!`; other models; helper agents; `/compact`; long sessions. Hooks ran with `--dangerously-bypass-hook-trust`.

The script is [`tests/manual/codex-sessions.mjs`](../../tests/manual/codex-sessions.mjs): 8 messages at most for a round, none under half of the 5-hour window or 5% of the week (`--week-left`). It uses the lab folder and login above, and judges by the files and the transcript.

## What was built

- **No approval in the chat.** The idea was a short code that the person types and the hook checks. Codex's `UserPromptSubmit` doesn't say who sent the text: a message the agent sends with `codex exec resume <session>` arrives like a typed one, with the same session ID. The transcript does name a trigger for the turn, but the client sets it. So sutarta refuses and prints the command. This can change when Codex marks who wrote a message, or takes `ask` from a hook.
- `texts` and `lastHeard` are left out for the same reason, though the table above wanted them: a place named in a message is no proof that the person named it. `sizeNotice` is left out too.
- `heard` is read from the transcript, and only serves to check a reason that a rule is recorded with.
- Two contract tests can't pass, and the driver names them (`cannot`): a prompt the agent set for later counts as the person's, because Codex doesn't tell a hook about it; and a script that calls `sutarta` finds no such command, instead of a refusal that says what to run.

## Recommendation

Build it, in this order (1 to 4 are done):

1. `.codex-plugin/plugin.json` without hooks, so nobody runs the Claude Code adapter in Codex by accident. Done, and checked in real Codex.
2. Experiments 1, 5 and 7. They carry the three things the design leans on. Done, all three as hoped.
3. Core: another agent's rule could be found by its ID. Fixed in PR 19.
4. The adapter and its driver, until the contract tests pass. The driver has to play the transcript as well, so check it against the captures from the experiments: a driver that imitates Codex wrongly would pass too.
5. The remaining experiments, then a first release marked as a trial. Partly answered by the [real sessions](#real-sessions): 3 (it reads a refusal and does what it says, also from code mode) and 4 (`Stop` sends it back once).

## Against the older design

- Still right: refusing works, `Stop` continues, patches must be applied in memory, `PostToolUse` has no success flag.
- "Leave prerequisites unmet on unknown outcomes" is now the exception: the transcript has the exit code.
- "Uncaught hook errors exit 0" can be turned around with `onFailure: "block"`.
- New: the sandbox stops `sutarta` from saving, the approval prompt may be answered by a model, approval is needed after every update, current models run commands from code mode, and Codex installs Claude Code plugins.
- The older design wants a background judge and `typed` for every message. Here the judge waits, to spare the plan, and a helper agent's prompt doesn't count as the person's.

[rel]: https://github.com/openai/codex/releases/tag/rust-v0.180.0
[stop-out]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/schema/generated/stop.command.output.schema.json
[d-hooks]: https://learn.chatgpt.com/docs/hooks
[d-post]: https://learn.chatgpt.com/docs/hooks#posttooluse
[d-pre]: https://learn.chatgpt.com/docs/hooks#pretooluse
[d-common]: https://learn.chatgpt.com/docs/hooks#common-input-fields
[d-coverage]: https://learn.chatgpt.com/docs/hooks#tool-coverage
[d-agents]: https://learn.chatgpt.com/docs/agent-configuration/agents-md
[d-sec]: https://learn.chatgpt.com/docs/agent-approvals-security
[d-price]: https://learn.chatgpt.com/docs/pricing
[resp]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/context.rs#L556-L564
[header]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/context.rs#L629-L631
[post-schema]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/schema/generated/post-tool-use.command.input.schema.json
[item]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/events.rs#L582-L599
[policy]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/rollout/src/policy.rs#L282-L309
[tui-mode]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/tui/src/app_server_session.rs#L3409
[exec-mode]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/exec/src/lib.rs#L1921
[flush]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/session/mod.rs#L6939-L6951
[order]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/unified_exec/process_manager.rs#L892-L938
[watcher]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/unified_exec/async_watcher.rs#L129-L220
[stdin]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/handlers/unified_exec/write_stdin.rs#L150-L165
[start-src]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/events/session_start.rs#L24-L42
[start-when]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/session/turn.rs#L412
[prompt-src]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/hook_runtime.rs#L800-L813
[codemode]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/tests/suite/hooks.rs#L4744
[models]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/models-manager/models.json#L21
[post-ok]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/registry.rs#L1132-L1136
[stop-schema]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/schema/generated/stop.command.input.schema.json#L20
[spawn]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/engine/command_runner.rs#L293-L302
[patch-pre]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/handlers/apply_patch.rs#L373-L378
[patch-grammar]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/apply-patch/src/parser.rs#L7-L18
[patch-shell]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/handlers/apply_patch.rs#L536-L549
[deny]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/hook_runtime.rs#L292-L293
[spill]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/output_spill.rs#L54-L73
[limit]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/protocol/src/hooks.rs#L180-L189
[continue]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/session/turn.rs#L978-L996
[ask]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/engine/output_parser.rs#L455-L463
[decision]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/execpolicy-rules/src/decision.rs#L12-L16
[reviewer]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/config/mod.rs#L4782-L4803
[managed]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/execpolicy/src/amend.rs#L109-L111
[bang]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tasks/user_shell.rs#L199-L212
[callid]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/unified_exec/process_manager.rs#L1595
[plugin-env]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/engine/discovery.rs#L331-L339
[uninstall]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/plugin-materialization/src/store.rs#L396-L401
[memories]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/memories/read/src/lib.rs#L14
[rewrite]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/tools/handlers/unified_exec/exec_command.rs#L446-L464
[session-env]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/exec_env.rs#L40-L42
[roots]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/protocol/src/protocol.rs#L1433-L1499
[source]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/protocol/src/protocol.rs#L3333-L3337
[onfailure]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/protocol/src/hooks.rs#L167-L170
[review]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/tui/src/startup_hooks_review.rs#L289-L291
[trust]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/engine/plugin_trust.rs#L28-L46
[skip]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/hooks/src/engine/discovery.rs#L998-L1005
[market]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core-plugins/src/marketplace.rs#L22-L27
[manifest]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/exec-server-protocol/src/protocol.rs#L56-L60
[agents-names]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/core/src/agents_md.rs#L391-L415
[agents-max]: https://github.com/openai/codex/blob/rust-v0.180.0/codex-rs/config/src/config_toml.rs#L76
