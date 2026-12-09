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
