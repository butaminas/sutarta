# Tests

Run everything from the repo root.

## Unit tests

```
node --test tests/core/*.test.mjs tests/contract/*.test.mjs tests/adapters/*/*.test.mjs
```

Unit tests and end-to-end hook tests. They drive the hooks and the `sutarta` command the way Claude Code does, against throwaway git repos, without a model. No network, no tokens. Needs Node 22+ and git 2.34+.

`core/` tests the host-agnostic modules, and checks that `core/` names no host (no Claude Code names, tool names, hook events or menus) and imports nothing from `adapters/`. `contract/` tests what core promises (holds, blocks, tasks, moments, conventions, lessons, what waits for the person, secrets, what was said and not recorded, two CLIs on one machine), once, on every host: a made-up CLI with little more than what an adapter must have (`contract/fake/`), and each adapter that has a `driver.mjs`. `TEST_HOST=<name>` runs one of them. A test there says what the person says and the agent does, never how a CLI reports it; a new test of a rule belongs there. [docs/adapters.md](../docs/adapters.md) is the contract. `adapters/claude-code/` tests the Claude Code adapter end to end: `flow.mjs` feeds hook JSON to `adapters/claude-code/run.sh` and runs `scripts/sutarta`. Shared helpers are in `helpers.mjs`; every test file imports it, directly or through another helper.

**A sutarta you have installed is ignored**, here and in the scenarios, so you get the same result as CI. Its session start puts a `sutarta` on `PATH` and exports `SUTARTA_*` (your session, its transcript, your data folder); `helpers.mjs` and, for the shell scripts (the manual ones too), `lib/clean-env.sh` take both out, and the name of your own `claude`. If another `sutarta` can still be found on `PATH` (a link in a folder with other programs), the run stops and names it. `core/isolation.test.mjs` checks this next to a planted install.

**Temp folders go when a test file ends,** also after a failure, a timeout or Ctrl-C (`lib/temp.mjs`; not after `kill -9`). **A test file stuck in a loop needs `kill -9`:** a signal is handled only when the test isn't busy, so neither the runner's time limit nor Ctrl-C ends it. It then goes on in the background, and its folders stay after the kill. To look into one, set `TEST_KEEP=1`: they stay, and each file says where. In a new test, take every folder from `tmpdir()` and make nothing beside it, or that stays.

`core/tracked-files.test.mjs` fails when git tracks a symlink that leaves the repo, anything under `node_modules`, or the path of a real home folder (in examples, use a made-up name from its list).

`tests/node-matrix.sh` runs the same tests in Docker on Node 22.0, 22, 23, 24, 25 and 26.

**Known: five tests fail on Alpine**, cause not found. They pass on macOS and in CI (Ubuntu). All are about a shared space in a git repo, in `adapters/claude-code/`:

- `team.test.mjs`: "a hold recorded by one teammate stops the other, with who and when; a personal one stays local"; "a block earned on one machine stops the command on the other; the background push carries it"; "credential-shaped URLs, git hooks in the clone, a late connect, moving a block"
- `teams.test.mjs`: "a pattern covers an org, an exact entry in another team wins, an unlisted project stays solo"
- `onboarding.test.mjs`: "consent: a git shared space the person saved is their yes; one only an environment variable names still asks"

The first one gets this instead of the text it looks for: "sutarta: the first copy of file:///…/team.git is being made in the background (a big shared space); its memories come with the next session." So the session start doesn't get the space's copy in the time it waits. Seen on 2026-12-25 with Alpine, Node 24 and git 2.56.1, in 0.9.2 too, as root and as another user. Ruled out: a missing `ps`, a container without an init process, and the copy itself (`node core/entry.cjs sync --start …` run by hand makes it).

## Type check

```
pnpm install && pnpm typecheck
```

`tsc --noEmit` on `core/`, `adapters/` and the fake host (`tsconfig.json`, full `strict`), from the types in the JSDoc comments. Nothing else here needs an install.

## Self-test

```
tests/selftest.sh                 all three oracles, all scenarios
tests/selftest.sh good 03b        one oracle, some scenarios
```

Checks the scenario checks without calling a model. A fake `claude` (`selftest/fake-claude`) acts out each scenario from an oracle file: `good` (every scenario must pass), `bad` (plausible wrong behaviour: every scenario must fail, for the expected reasons) and `null` (Claude does nothing: no scenario may pass, with the plugin or in the baseline arm). It uses a throwaway Claude Code config folder. It plants another `sutarta` next to itself and fails if anything calls it. Needs bash 4+, jq and sqlite3.

## Update check

```
tests/update.sh
```

Installs the version before this one (from this repo's history) with a real Claude Code in a throwaway profile, saves a shared space, updates to this checkout, and checks that the hooks still use it. No model is called. Needs Claude Code 2.1.285 or newer.

## Scenarios

```
tests/run-all.sh --arm baseline,sutarta --profile real --repeat 3   the comparison, with pass rates
tests/run-all.sh                         all scenarios, plugin on
tests/run-all.sh --only 01,04b --jobs 1  a selection
P4_RUNS=3 tests/scenarios/p4-efficiency.sh --profile real           tokens and hook times
```

Each script in `scenarios/` runs real headless Claude Code sessions on a copy of `fixtures/shared-app` (`01` to `07`: one repo; `p1` to `p12`: several repos, setting up, cost; `l1` to `l3`: with a larger open-source repo, hono, cloned fresh) and checks what Claude did, what it told the person, and what was kept. Auto memory is on, as it is by default in Claude Code.

### Two arms

`--arm` runs each scenario with the same prompts and the same checks in one of two ways:

- `baseline`: no plugin; the `CLAUDE.md` lines and permission deny rules a careful person would write by hand, from [baseline/](baseline/README.md).
- `sutarta`: the plugin, and nothing written by hand. A few scenarios check more here: the plugin's own records, and its hooks asked directly.

`--profile real` installs three popular official plugins next to it in both arms (`lib/profile.sh`), `--space <git URL>` uses a real remote as the shared space (emptied before each scenario, so give it a repo kept for this). The summary gives, per scenario and arm:

- **passed**: of the runs with a result. A failure is a wrong result: on disk, in what Claude did, or in what it told the person.
- **kept tidy**: no finding about where the rule is kept: stated twice, or loaded into sessions it isn't about. Counted apart, so a baseline that works isn't failed for sitting in `CLAUDE.md`.

A session that loaded another sutarta than the one under test is an ERROR.

INCONCLUSIVE (the set-up didn't happen) and ERROR (the run broke; run once more) count as neither. `p9` to `p12` are about the plugin itself and have no baseline. `p4` has arms of its own.

### What a run needs and touches

What is on disk is checked exactly. What Claude *told the person* (by what an edit was stopped, that an instruction was out of date, that one repo was left out, why something was done) is read by a judge, a separate Sonnet call with one yes/no question per check ([lib/wording.sh](lib/wording.sh)); it isn't told which arm the reply is from. These checks were word lists until the first comparison showed them failing right answers in other words, in both arms. `tests/rescore.sh <run folder>` asks the judge about every reply saved by such a run, the ones that had passed too, and keeps the first verdicts next to the new ones; `lib/rates.mjs` shows both.

Every scenario makes a throwaway home and Claude Code profile and removes it afterwards, so your own is never read. That profile isn't logged in: the harness reads a token from the macOS Keychain (one-time setup: [docs/reference.md](../docs/reference.md#run-it-yourself)), or uses `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` when one is already set. P10 and P11 run sessions in a terminal and need tmux. P11 is the approval prompt: `claude -p` has no one to answer Claude Code's permission dialog, so the script answers it in the terminal (the self-test leaves it out). **These call Claude and cost tokens** (a full run is several sessions per scenario, Sonnet by default); a run with `--arm` waits at 90% of a subscription's 5-hour limit and stops at `--max-week` percent of the weekly one. Some checks ask a model a yes/no question about what was kept (`knowledge_judge` and `memory_conflict_check` in `lib/harness.sh`). Logs go to `tests/.runs/`. The plugin's data folder for these sessions (and the self-test's) is a temp folder passed as `SUTARTA_DATA`, which overrides the one Claude Code gives the plugin; it is copied to each scenario's `plugin-data/` and then removed. A real plugin data folder is never touched.

`node tests/bench/scale.mjs` measures hook time and context size with thousands of memories.

## Manual scripts

Helpers for trying the plugin by hand on a real project, in `manual/`. The sessions they start keep their data in `$TMPDIR/sutarta-manual/data/<config folder name>`, passed as `SUTARTA_DATA`; the helpers never read or change a real plugin data folder. (`manual/codex.mjs` and `manual/codex-sessions.mjs` are something else: the [Codex experiments](../docs/design/codex-adapter.md#experiments) and the [sessions with the Codex adapter](../docs/design/codex-adapter.md#real-sessions), which use a Codex plan.)

- `copy.sh <git project>`: a throwaway copy under `$TMPDIR`; the other helpers then know it by its folder name.
- `try.sh <name>`: start Claude in the copy with only this repo's plugin loaded (your own settings, plugins and auto memory left out).
- `try-codex.sh <name>`: the same in Codex, with a `CODEX_HOME` of its own under `$TMPDIR/sutarta-manual`; it needs a login there ([how](../CONTRIBUTING.md#try-your-copy-in-codex)).
- `try-pi.sh <name>`: the same in pi, with a `PI_CODING_AGENT_DIR` of its own there; `--login <provider>` signs in ([how](../CONTRIBUTING.md#try-your-copy-in-pi)).
- `show.sh <name> [--all]`: what the plugin keeps for it, and the instruction-file changes since the copy was made.
- `sutarta.sh <name> …`: run the `sutarta` command for the copy, as Claude would.
- `changes.sh`, `logs.sh`, `at.sh`: diffs since the copy, transcript and auto-memory locations, a command inside the copy.
- `next-day.sh <name> [days]`: move the kept dates back, to check "just for today" without waiting.
- `token.sh` and `secret-scan.sh <name>`: a fake token to paste into a session, then a scan for any `.env` value or pasted token kept anywhere that lasts.
- `team.sh setup <git project>`: local bare repos standing in for team memory repos, two clones of the project, and three related repos (`ops`, `api`, `web`) for team notes. Then `team.sh me`, `team.sh teammate <config folder>`, `team.sh api|web|ops`, `team.sh log`.
