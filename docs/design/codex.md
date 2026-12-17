# Sutarta in the local Codex CLI

On 2026-12-17, a temporary profile reported 0.175.0 (`codex --version`) and stable, enabled hooks and plugins (`codex features list`). Version and feature states on target installs, live payloads and export to later shells remain **unverified**.

| Feature | Mechanism and limits |
|---|---|
| Instruction files | [Discovery][agents] checks `$CODEX_HOME` (default `~/.codex`), then project root through startup cwd. At most one file per level, preferring `AGENTS.override.md`, then `AGENTS.md`, then project fallbacks. Default cap 32 KiB. [Core injects scoped rules only for shell calls][scoped]. Inject matching folder rules for patch paths too. Fix [place’s claim that reads load rules][place]. |
| Holds | [Core][engine] checks expiry and blocks matching writes. Scripts can hide writes. |
| Command blocks | Synchronous [PreToolUse][pre] exposes `Bash` commands in `tool_input.command`. Return `permissionDecision: "deny"` with a reason. [Coverage][coverage] includes `exec_command` but skips later stdin and some tools. |
| Edit blocks | [apply_patch][pre] uses the same field. Resolve [add, update, delete and both move paths][grammar] against cwd. Apply hunks in memory. Give each write full `edit.before`, `edit.after` and added lines as `text` for [secret, duplicate and placement checks][guards] and [recording][record]. Catch parse and reconstruction errors. Explicitly deny the whole patch on error or refusal. [Uncaught hook errors exit 0][entry]. |
| Tasks and moments | [UserPromptSubmit][prompt] adds task context. Check triggers before commands. [PostToolUse][post] fires on nonzero exits. Its payload has no documented success flag. Leave prerequisites unmet on unknown outcomes. |
| Save or skip | [Stop][stop] can continue with `decision: "block"` and a reason. Ask once using `stop_hook_active`. Never learn from that continuation. |
| Only typed messages teach | [Prompt fields][prompt] don’t prove human origin. The [transcript][fields] is optional and unstable. Default `typed` to false and enforce the CLI checks below. |
| Background judge | Off initially. An opt-in `judges()` provider may flag verified, [redacted][secrets] input for review only. |
| Shared space | Reuse [listed repos][spaces] and folder or Git transport. Require Git consent per host. |
| Greeting | Greet once via [SessionStart][start] if attended. Assume unattended when unknown. |
| Stats | Keep [local counts][stats] opt-in with separate plugin stores. |

## Build order

0. **Fix core before any Codex code.** [`findInRooms`][route] bypasses `meta.for`, so [`end`][end] can terminate another host’s shared rule by ID. Apply [`forHost`][filter] to shared lookups, sibling mutations, [propagated endings][propagate] and [local ID reads][store]. Test that Codex cannot retrieve or end a `remember --for claude-code` rule through sutarta, even indirectly. Keep Claude-only prose in `CLAUDE.md`.
1. **Install and trust.** Register `codex` in [adapters/index.js][registry]. Point [plugin hooks][plugin] at `core/entry.cjs hook codex`. Install (`codex plugin --help`) and trust in `/hooks`.
2. **Bind the session.** In `adapters/codex/`, implement [host.js][host] (`createHost`, files, guards, words), `hook.js` and `tools.js`. Wire SessionStart, `handOff` and prompt handling. Track [`session_id` and `turn_id`][fields]. Use a session-bound launcher for `SUTARTA_HOST=codex`, project, session and data (`SUTARTA_DATA` or [PLUGIN_DATA][plugin]).
   Refuse CLI mutations (record, lift, end, consent) unless the request comes from a verified human message in the matching session and turn. Check before [automatic approval][allow] and inside the CLI. [`remember`][remember] accepts [unverifiable reasons][heard]. [Missing session IDs permit lifts][lift].
3. **First live block.** Route `Bash` through `beforeTool`. Test a stored block and an allowed command.
4. **Turns and patches.** Capture real `PostToolUse` payloads for success and failure before mapping to `afterTool` or `toolFailed`. Test `turnEnd`, malformed patches, multi-file moves, cwd overrides, folder rules and secret sweeps.
5. **Sharing.** Verify Claude receives an unrestricted Codex hold through the same listed space. Enable the [remember skill][skill] (`/skills` or `$`) only after the mutation checks pass.

[User config][config] lives in `~/.codex/config.toml`. Trusted project overrides in `.codex/config.toml` cannot grant consent. [MCP][mcp] tools over stdio or Streamable HTTP are optional.

Keep [CLI policy][policy] (`codex --help`). Sandbox `-s` selects `read-only`, `workspace-write` or `danger-full-access`. Approval `-a` selects `on-request` or `never`. [Workspace network access defaults off][sandbox].

[pre]: https://learn.chatgpt.com/docs/hooks#pretooluse
[agents]: https://learn.chatgpt.com/docs/agent-configuration/agents-md
[coverage]: https://learn.chatgpt.com/docs/hooks#tool-coverage
[grammar]: https://developers.openai.com/cookbook/examples/gpt-5/codex_prompting_guide
[prompt]: https://learn.chatgpt.com/docs/hooks#userpromptsubmit
[post]: https://learn.chatgpt.com/docs/hooks#posttooluse
[stop]: https://learn.chatgpt.com/docs/hooks#stop
[fields]: https://learn.chatgpt.com/docs/hooks#common-input-fields
[start]: https://learn.chatgpt.com/docs/hooks#sessionstart
[plugin]: https://learn.chatgpt.com/docs/hooks#plugin-bundled-hooks
[skill]: https://learn.chatgpt.com/docs/build-skills
[config]: https://learn.chatgpt.com/docs/config-file/config-basic
[mcp]: https://learn.chatgpt.com/docs/extend/mcp?surface=cli
[policy]: https://learn.chatgpt.com/docs/developer-commands?surface=cli
[sandbox]: https://learn.chatgpt.com/docs/agent-approvals-security
[secrets]: ../adr/0007-secret-policy.md
[spaces]: ../reference.md#shared-spaces
[stats]: ../reference.md#options
[registry]: ../../adapters/index.js
[host]: ../../core/host.js
[engine]: ../../core/session.js
[scoped]: ../../core/session.js#L788-L801
[place]: ../../core/place.js#L283
[guards]: ../../core/guards.js#L60-L174
[record]: ../../core/session.js#L975-L983
[entry]: ../../core/entry.cjs#L34-L37
[route]: ../../core/route.js#L529-L568
[end]: ../../core/cli.js#L696-L741
[propagate]: ../../core/session.js#L190-L204
[store]: ../../core/store.js#L315-L324
[allow]: ../../core/session.js#L766-L768
[heard]: ../../core/heard.js#L14-L17
[remember]: ../../core/cli.js#L552
[lift]: ../../core/cli.js#L706-L710
[filter]: ../../core/team.js#L305-L307
