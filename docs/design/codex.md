# Sutarta in the local Codex CLI

**Enforce existing rules first.** [Trusted hooks][plugin] can stop shell commands and patches before execution. Learning must wait until sutarta can verify who sent a prompt.

Checked 2026-12-17. `codex --version` reported 0.175.0. `codex features list` showed hooks and plugins stable and enabled. Hook behavior is documented but untested here.

| Feature | Mechanism and limits |
|---|---|
| Instruction files | Patch the effective [AGENTS.md][agents]. At startup Codex checks `$CODEX_HOME` (default `~/.codex`), then project root through cwd. It takes at most one file per level, preferring `AGENTS.override.md`, then `AGENTS.md`, then project fallbacks. The default cap is 32 KiB. Supply deeper rules on path matches. |
| Holds | [Core][engine] checks expiry and refuses matching patches and recognizable shell writes. Scripts can hide writes. |
| Command blocks | Synchronous [PreToolUse][pre] receives `Bash` in `tool_name` and the command in `tool_input.command`. Return `permissionDecision: "deny"` with a reason. [exec_command][coverage] matches too. Later stdin gets no new check. |
| Edit blocks | [apply_patch][pre] uses the same command field. Parse every [Add, Update, Delete and Move header][grammar]. Resolve paths against cwd, including both ends of a move. Pass each to core as a write and deny the whole patch on any refusal or unknown syntax. Verify CLI grammar and cwd overrides. |
| Task and moment rules | [UserPromptSubmit][prompt] adds task context. Check triggers before commands. [PostToolUse][post] includes failures, so verify success before crediting prerequisites. It cannot undo writes. |
| Save or skip | [Stop][stop] can request continuation with `decision: "block"` and a reason. Ask once, respect `stop_hook_active` and exclude the synthetic prompt from learning. |
| Only typed messages teach | [Prompt fields][prompt] don’t establish human origin. The [transcript][fields] is optional and unstable. Default `typed` to false. Enforce existing rules, but gate recording, lifting and consent on verified input. |
| Background judge | Start with `judges()` empty. Later run an opt-in judge in the background on verified, [redacted][secrets] messages only. Only Codex decides whether to save. |
| Shared space | Reuse [listed repos][spaces] and folder or Git transport. Require user consent per host for Git. |
| Greeting | [SessionStart][start] can inject context. Set `attended` false until human presence can be confirmed. |
| Stats | Keep [counts][stats] local and opt-in. Use separate stores so opting out on one host preserves the other’s counts. |

## Build order

1. **One command block.** Register `codex` in [adapters/index.js][registry]. In `adapters/codex/`, build [host.js][host] (`createHost`, files, knowledge guards, words, settings and message readers), `tools.js` and `hook.js`. Point [plugin hooks][plugin] at `core/entry.cjs hook codex`. Wire `Bash` to [beforeTool][engine]. Test a stored block and an allowed command. Core stays unchanged.
2. **Patches and turns.** Pass session and turn IDs to [core/session.js][engine]. Map post events to `afterTool` or `toolFailed` and Stop to `turnEnd`. Test multi-file moves, symlinks, failures and secret sweeps. Review new or changed hooks in `/hooks` or Codex skips them. [Some tools bypass hooks][coverage].
3. **Cross-host tests.** [`remember --for claude-code`][cli] sets `meta.for`, which [Store.list and fromRoom][store] filter by host. Keep Claude-only prose in `CLAUDE.md`. A Codex hold without `--for` reaches Claude through the same user-chosen folder or Git space listing the repo. `host` records authorship. Before sharing `SUTARTA_DATA` directly, extend core’s filter to local ID reads and mutations.
4. **Recording after provenance checks.** Bundle a [remember skill][skill] in [`.codex-plugin/plugin.json`][manifest] (`/skills` or `$`). For `handOff`, use a session-bound launcher setting `SUTARTA_HOST=codex`, project, session and data (`SUTARTA_DATA` or [PLUGIN_DATA][plugin]). Export to later shells is unconfirmed.

[User config][config] is `~/.codex/config.toml`. Trusted projects can supply overrides in `.codex/config.toml`. Never accept those as consent. Optional [MCP][mcp] servers offer tools over stdio or Streamable HTTP (`codex mcp --help`).

Preserve [CLI policy][policy] (`codex --help`). Sandbox `-s` accepts `read-only`, `workspace-write` or `danger-full-access`. Approval `-a` accepts `on-request` or `never`. [Workspace network access defaults off][sandbox]. Test storage and sync without bypassing approvals.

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
[manifest]: https://developers.openai.com/plugins/build/plugins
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
[cli]: ../../core/cli.js
[store]: ../../core/store.js
