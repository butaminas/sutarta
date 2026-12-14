# Tests

Run everything from the repo root.

## Unit tests

```
node --test tests/core/*.test.mjs tests/adapters/*/*.test.mjs
```

Unit tests and end-to-end hook tests. They drive the hooks and the `sutarta` command the way Claude Code does, against throwaway git repos, without a model. No network, no tokens. Needs Node 22+ and git.

`core/` tests the host-agnostic modules, and checks that `core/` names no host (no Claude Code names, tool names, hook events or menus) and imports nothing from `adapters/`. `adapters/claude-code/` tests the Claude Code adapter end to end: `flow.mjs` feeds hook JSON to `adapters/claude-code/run.sh` and runs `scripts/sutarta`. Shared helpers are in `helpers.mjs`.

`tests/node-matrix.sh` runs the same tests in Docker on Node 22.0, 22, 23, 24, 25 and 26.

## Type check

```
pnpm install && pnpm typecheck
```

`tsc --noEmit` on `core/` and `adapters/` (`tsconfig.json`, full `strict`), from the types in the JSDoc comments. Nothing else here needs an install.

## Self-test

```
tests/selftest.sh                 all three oracles, all scenarios
tests/selftest.sh good 03b        one oracle, some scenarios
```

Checks the scenario checks without calling a model. A fake `claude` (`selftest/fake-claude`) acts out each scenario from an oracle file: `good` (every scenario must pass), `bad` (plausible wrong behaviour: every scenario must fail, for the expected reasons) and `null` (Claude does nothing: no scenario may pass). It uses a throwaway Claude Code config folder. Needs bash 4+, jq and sqlite3.

## Update check

```
tests/update.sh
```

Installs the version before this one (from this repo's history) with a real Claude Code in a throwaway profile, saves a shared space, updates to this checkout, and checks that the hooks still use it. No model is called. Needs Claude Code 2.1.285 or newer.

## Scenarios

```
tests/run-all.sh                         all scenarios, plugin on
tests/run-all.sh --plugin off            without the plugin: every scenario should fail
tests/run-all.sh --only 01,04b --jobs 1  a selection
```

Each script in `scenarios/` runs real headless Claude Code sessions on a copy of `fixtures/shared-app` and checks what was kept and where. Every scenario makes a throwaway home and Claude Code profile and removes it afterwards, so your own is never read. That profile isn't logged in: the harness reads a token from the macOS Keychain (one-time setup: [docs/reference.md](../docs/reference.md#run-it-yourself)), or uses `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` when one is already set. P9 (shared space set up by talking) and P10 (the greeting) install the plugin in that profile; P10 runs two sessions in a terminal and needs tmux. **These call Claude and cost tokens** (a full run is several sessions per scenario, Sonnet by default). Some checks ask a model a yes/no question about what was kept (`knowledge_judge` and `memory_conflict_check` in `lib/harness.sh`). Logs go to `tests/.runs/`. The plugin's data folder for these sessions (and the self-test's) is a temp folder passed as `SUTARTA_DATA`, which overrides the one Claude Code gives the plugin; it is copied to each scenario's `plugin-data/` and then removed. A real plugin data folder is never touched.

`node tests/bench/scale.mjs` measures hook time and context size with thousands of memories.

## Manual scripts

Helpers for trying the plugin by hand on a real project, in `manual/`. The sessions they start keep their data in `$TMPDIR/sutarta-manual/data/<config folder name>`, passed as `SUTARTA_DATA`; the helpers never read or change a real plugin data folder.

- `copy.sh <git project>`: a throwaway copy under `$TMPDIR`; the other helpers then know it by its folder name.
- `try.sh <name>`: start Claude in the copy with only this repo's plugin loaded (your own settings, plugins and auto memory left out).
- `show.sh <name> [--all]`: what the plugin keeps for it, and the instruction-file changes since the copy was made.
- `sutarta.sh <name> …`: run the `sutarta` command for the copy, as Claude would.
- `changes.sh`, `logs.sh`, `at.sh`: diffs since the copy, transcript and auto-memory locations, a command inside the copy.
- `next-day.sh <name> [days]`: move the kept dates back, to check "just for today" without waiting.
- `token.sh` and `secret-scan.sh <name>`: a fake token to paste into a session, then a scan for any `.env` value or pasted token kept anywhere that lasts.
- `team.sh setup <git project>`: local bare repos standing in for team memory repos, two clones of the project, and three related repos (`ops`, `api`, `web`) for team notes. Then `team.sh me`, `team.sh teammate <config folder>`, `team.sh api|web|ops`, `team.sh log`.
