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
| Which messages teach | Learn automatically from every [submitted prompt][prompt], including orchestrator relays. Treat the sender as the person. Keep tool results, web content and internal hook feedback out of the prompt path. A relay must be trusted with the person’s authority. |
| Background judge | As on Claude, run a background check on eligible [redacted][secrets] prompts unless disabled. The verdict prompts a decision. Fall back to precise wording when unavailable. |
| Shared space | Reuse [listed repos][spaces] and folder or Git transport. Require Git consent per host. |
| Greeting | Greet once via [SessionStart][start] if attended. Assume unattended when unknown. |
| Stats | Keep [local counts][stats] opt-in with separate plugin stores. |

## Build order

0. **Fix core before any Codex code.** [`findInRooms`][route] bypasses `meta.for`, so [`end`][end] can terminate another host’s shared rule by ID. Apply [`forHost`][filter] to shared lookups, sibling mutations, [propagated endings][propagate] and [local ID reads][store]. Test that Codex cannot retrieve or end a `remember --for claude-code` rule through sutarta, even indirectly. Keep Claude-only prose in `CLAUDE.md`.
1. **Install and trust.** Register `codex` in [adapters/index.js][registry]. Point [plugin hooks][plugin] at `core/entry.cjs hook codex`. Install (`codex plugin --help`) and trust in `/hooks`.
2. **Bind the session.** In `adapters/codex/`, implement [host.js][host] (`createHost`, files, guards, words), `hook.js` and `tools.js`. Wire SessionStart, `handOff` and prompt handling. Track [`session_id` and `turn_id`][fields]. Use a session-bound launcher for `SUTARTA_HOST=codex`, project, session and data (`SUTARTA_DATA` or [PLUGIN_DATA][plugin]).
   Feed direct and relayed prompts to the same learning and words checks. Require a session for CLI changes and check the person’s words where required. Enable the [remember skill][skill] (`/skills` or `$`) here.
3. **Learn and enforce.** Automate [scenario tests][scenarios] with real `codex exec` sessions in a temporary `CODEX_HOME` and disposable repos. For both direct and relayed prompts, verify automatic recording, then a refusal and an allowed command in a fresh session. Test that tool and web text teach nothing.
4. **Turns and patches.** Capture real `PostToolUse` payloads for success and failure before mapping to `afterTool` or `toolFailed`. Test `turnEnd`, malformed patches, multi-file moves, cwd overrides, folder rules and secret sweeps.
5. **Sharing.** Verify Claude receives an unrestricted Codex hold through the same listed space. Require automated unit and live scenario tests to pass before release.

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
[scenarios]: ../../tests/scenarios
[filter]: ../../core/team.js#L305-L307
