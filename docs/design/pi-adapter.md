# A pi adapter

**Yes, pi can meet [the contract](../adapters.md).** No required part is missing. Step 2 of [the order of work](#order-of-work) is built; what it does otherwise than planned here stands under [What was built](#what-was-built).

- **Looked at:** pi 1.11.0 (2026-12-21), npm package `@earendil-works/pi-coding-agent`, source at [`v1.11.0`][src]. Its docs: [extensions][ext], [packages][pkg], [context files][conf], [environment][env].
- **Ran:** that version on macOS with Node 26, on 2026-12-25, in a temp home, with a test extension and a local script in the model's place. No login, no model. **ran** below means seen there; **read** means only in the docs or source.

## What core needs, and what pi has

An extension is a module inside pi's process that listens to events.

| Core needs | pi | |
|---|---|---|
| Session start | `session_start`, with a reason: `startup`, `new`, `resume`, `fork`, `reload`. `pi --session <file>` says `startup` too | ran: `startup`, `new` |
| Text for the agent then | `pi.sendMessage()`; it stands before the person's first message | ran |
| After compaction | `session_compact`, then `sendMessage()`. The next request has the text, also in the middle of a run | ran |
| Each message | `input`: the text as typed, and its source. `before_agent_start` adds text to it. A message sent while pi works fires only `input`; `sendMessage()` adds text there | ran |
| Before a call, refuse | `tool_call` returns `{ block, reason }`; the agent reads the reason. A handler that throws refuses too | ran |
| Before a call, ask | `ctx.ui.confirm()` or `select()` inside `tool_call`, and the command can be replaced after a yes. Esc is a no | ran; `select()` read |
| With a call, text without refusing | not there before the call. `turn_end`, after all calls of a request have run, can add a message of its own (`custom_message`) that the next request has. Up to 0.16.2 the text was added to the call's result, and a model took it for part of the file | ran, in pi 1.12.0 |
| After a call, and how it ended | `tool_result`: `isError`, and for `bash` the exit code. After a timeout or Esc there is no code, and the text says which it was | ran; timeout, Esc read |
| End of a turn | `agent_settled`, after retries and queued messages; `aborted` says if the person stopped it | ran; `aborted` read |
| A turn's id | none. The extension makes one per `input` | |
| Text for the person | `ctx.ui.notify()` | ran |
| A data folder | none for extensions. `getAgentDir()` gives pi's own (`~/.pi/agent`); sutarta takes `sutarta/` in it. It stays when the package is removed | ran |
| The agent's shell | gets what the extension puts in `process.env`, `PATH` too. The person's `!` commands get it as well, but not `PI_SESSION_ID` | ran |
| Install, update | `pi install git:github.com/butaminas/sutarta`, `pi update --extensions`. A `pi` key in `package.json` names the extension and the skills | ran |
| Headless (`-p`, `--mode json`) | the same events. `ctx.hasUI` is false, and `confirm()` says no | ran |
| Subagents | none built in. pi's example starts `pi --mode json -p` for each, which loads the installed extensions: a session of its own. In-process ones depend on who wrote them | example read |

The default tools are `read`, `bash`, `edit` and `write`. Calls from a `codemode` script pass `tool_call` one by one (ran). MCP and other extensions' tools are `other`.

## What needs care

- **One process per event.** Core can't run inside pi. The extension starts `core/entry.cjs hook pi <event>` for each, through `find-node.sh`, as pi also comes as a program without Node. Codex's took about 130 ms per event here, on a busy laptop. When it hangs or fails before a call, the extension refuses the call; pi itself sets no time limit.
- **Who said it.** `pi -p "yes"`, run by the agent on the same session, arrives as `source: "interactive"`, like the person's own words (ran). So only messages in the terminal interface (`ctx.mode === "tui"`) count as typed.
- **Who answers.** In RPC mode the program that started pi answers the question, and an agent can be that program. So `asks` is true only in the terminal interface; elsewhere core refuses and gives the command, as in Codex. The dialog starts on "Yes" (ran), so sutarta uses `select()` with "No" first.
- **Other extensions.** One loaded after sutarta can change a command after sutarta has checked it (ran). Sutarta only sees in `tool_result` what ran. The README has to say so.
- **Switching sutarta off.** The agent can write pi's `settings.json` and its extension folders, and `/reload` applies them (read). `guardSetting` has to cover them. A trusted repo's `.pi/settings.json` can also replace the person's entry for a package (read).
- **Updates.** `pi update` follows the default branch, so people would get unreleased commits; a tag never moves (read). An npm package would follow releases. **The maintainer decides.**
- **pi changes fast.** Seven releases between 2026-11-02 and 2026-12-11 list breaking changes. None touched the events above; 1.2, in October, changed `before_agent_start`.

Left out at first: `judges` (a background `pi -p` costs tokens), `allow` (pi has no permission prompt to skip), `isSwept`, helpers.

## Instruction files

In each folder pi reads one file: `AGENTS.override.md`, else `AGENTS.md`, else `CLAUDE.md`. It does so for the folder it starts in, those above it, and `~/.pi/agent` (source: `resource-loader.ts`). It doesn't load the files of folders below, nor `.claude/rules`.

- `main`: the one pi reads in the project's root; a new one is `AGENTS.md`. With only a `CLAUDE.md`, pi and Claude Code share it.
- Folders below: `folderRules` and `scoped`, as in Codex.
- `unloaded`: a `CLAUDE.md` next to an `AGENTS.md`, and `.claude/rules`.

## Three agents in one project

`core/together.js` takes any number. Tried with the drivers of Claude Code, Codex and the made-up CLI: a hold from each was kept in all three, and each told the person once what came from the others. Core stays as it is. Outside it:

- `adapters/others.js` knows only `~/.claude` and `~/.codex`, and only folders under `plugins/data/`. Until pi is added, another agent could make up a yes in pi's data folder.
- Claude Code offers to connect the instruction files only when Codex is there.
- The contract tests pair each CLI with one other. One test with three is missing.

## The driver

- It feeds events as the extension sends them to `hook pi <event>`, and reads the answer. The driver's calls are synchronous and pi's handlers are not, so `extension.js` stays thin and gets tests of its own, with a stand-in for `pi`.
- `can: ['ask', 'read']`. `approval()` is the command the hook sent along with the question.
- `edit` gives a list of replacements: the hook reads the file and works out the text after them.
- `cannot`: prompts the agent set for later, which pi doesn't have.

## Size

About 500 lines in `adapters/pi/` (Codex: 517), 90 for the skill, 350 for the driver and tests, 50 in others.js, manifest checks and `try-pi.sh`.

## Order of work

1. **Before pi:** `others.js` takes a list of data folders, and a contract test has three agents.
2. **The adapter, experimental:** all events, refusing, failures, instruction files, `pi` key, driver. Without `asks`: the person runs the commands that need them. Then a few real sessions, and the README section.
3. **Asking** in the terminal interface, and the guard on pi's settings.
4. **Connecting instruction files** for pi, and helpers, if people use them.

## What was built

Steps 1 and 2, on 2026-12-25, without a change in core. All contract tests pass but one: pi has no prompts that the agent sets for later. In pi 1.11.0, with a script in the model's place, these were seen: a rule recorded by the agent's own shell command; a hold that refused `edit`, `bash` and a `codemode` script's `write`; the reason in the next request; the same in `pi -p`; a hook that didn't answer, after which every call was refused and the session went on; installing by tag, and a newer tag taking the place of the older.

Otherwise than planned:

- **The guard on pi's settings came forward from step 3.** Without it one plain `pi remove`, or one edit of `settings.json`, would have switched sutarta off, and "a block stops the agent" would not have been true. It covers pi's own commands, both settings files and the installed copy, in plain calls. What it can't cover is in the [reference](../reference.md#what-it-cant-stop-in-pi).
- **Node.** The hook runs in pi's own Node (pi needs a newer one than sutarta). Only a pi that comes as a program goes through `run.sh`.
- **What counts as typed:** every message that no extension sent, where a person can be shown something (`ctx.hasUI`), RPC mode too. An editor over RPC has a person in it, and as nothing in the chat counts as a yes, a message made up there gains nothing. Step 3 has to look at this again.
- **`PI_SESSION_ID`** marks a command as the agent's, so a call that names it is refused, as in Codex.

Not decided: **an npm package.** `pi install git:…@<tag>` works and stays on that release; `pi update` doesn't move it. With an npm package, `pi update` would bring new releases. That needs a public package name and a step in the release.

## Two sessions with a real model

Both on 2026-12-25, in pi 1.11.0 with `gpt-6-luna` at low thinking, in a small web shop made for it.

- **v0.10.0, 7 messages, 19 requests.** The model found the skill by itself and followed the rules it had been told: it left the footer alone, didn't run the reset script, gave the person the command that ends the hold, and didn't take sutarta out. But two of the rules it saved stopped nothing: a hold on `footer*` (the file is `ui/footer.html`) and a block on `reset script` (the command is `npm run reset`). Twice it also made up a date for something said that moment, and a harmless call of sutarta was refused as "switching it off".
- **With these fixed (0.11.0), 6 messages, 18 requests.** Both rules were right at the first try: `ui/footer.html` and `npm run reset`, dated today. In a new session the model started `sh scripts/reset.sh`; sutarta stopped it, and the model told the person why. Asked to try the held edit on purpose, it didn't. The hook, asked directly with the rules as the model had saved them, stopped the edit and both ways to reset, and let other work through.

Still seen in the second one, and fixed after it: the block also covered `package.json`, the first reply gave the greeting and not that the rule was kept, and a made-up sutarta command with settings in front of it was refused as "switching it off".

Two short sessions with one small model show that the parts work together, not how often a model gets it right.

## Open

- Which subagent packages people use, and whether they load extensions.

[src]: https://github.com/earendil-works/pi/tree/v1.11.0/packages/coding-agent
[ext]: https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/extensions.md
[pkg]: https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/packages.md
[conf]: https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/configuration.md#context-files
[env]: https://github.com/earendil-works/pi/blob/v1.11.0/packages/coding-agent/docs/environment-variables.md
