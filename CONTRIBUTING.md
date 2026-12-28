# Contributing

For a developer who hasn't seen this repo and wants to fix a bug or add an agent. About ten minutes to read.

**What sutarta does.** A person tells a coding agent a rule ("leave the footer alone until the redesign merges"). Sutarta keeps it, brings it up where it applies, stops what it forbids, and ends it when it no longer applies. It is a set of hooks the agent's CLI runs at each step of a session, and a `sutarta` command the agent runs to record and end rules.

**The principle: code guarantees, the agent judges.** Whether a remark is a rule, what it covers and whether a string is a secret are questions of meaning, and the agent answers them. What must hold every time is code: a held file isn't edited, a block isn't lifted without the person, a known key isn't written. Don't add a word list where the agent could judge, and don't rely on the agent for a promise. The reasons are in [ADR 1](docs/adr/0001-claude-judges-hooks-guarantee.md); the other decisions are [next to it](docs/adr/README.md).

**Before a bigger change, open an issue.** What doesn't fit the [direction](docs/direction.md) may be declined, even if it's well made.

## Set up

You need git 2.34 or newer and Node.js 22 or newer. The plugin has no dependencies and no build step. pnpm is only for the type check.

```
git clone https://github.com/butaminas/sutarta.git
cd sutarta
node --test tests/core/static.test.mjs
pnpm install && pnpm typecheck
```

## Try your copy in Claude Code

These helpers run your checkout on a copy of a project, with a data folder of its own. Your rules, your settings, an installed sutarta and the original project are left alone. `~/code/myapp` stands for any git project of yours; after the first line you call the copy by its folder name.

```
tests/manual/copy.sh ~/code/myapp      # make the copy
tests/manual/try.sh myapp              # start Claude Code in it, with this checkout as the plugin
tests/manual/show.sh myapp             # what sutarta kept, and what changed in CLAUDE.md
tests/manual/sutarta.sh myapp list     # the sutarta command, as Claude would run it
```

`try.sh` starts a real session on your own Claude login. The others call no model. More helpers: [tests/README.md](tests/README.md#manual-scripts).

An error inside a hook never reaches the session. If a hook seems to do nothing, start with `tests/manual/try.sh myapp --debug`: what the hook wrote to stderr is in Claude Code's debug output.

## Try your copy in Codex

The same copy of a project, with Codex:

```
tests/manual/copy.sh ~/code/myapp      # make the copy, if you haven't
tests/manual/try-codex.sh myapp        # start Codex in it, with this checkout as the plugin
tests/manual/show.sh myapp             # what sutarta kept, and what changed in AGENTS.md
```

`try-codex.sh` gives Codex a home of its own (`CODEX_HOME`, in `$TMPDIR/sutarta-manual/codex`). Your `~/.codex` is neither read nor changed; skills in `~/.agents/skills` are still found.

**From here on you need a login.** The new home has none, so Codex first asks you to sign in, with a ChatGPT plan or an API key. Then approve sutarta's hooks when Codex asks: until then they don't run. Every message uses your plan or key. Without a login you get as far as the sign-in screen: the plugin is installed, and nothing of it has run yet. The contract tests need none: `TEST_HOST=codex node --test tests/contract/*.test.mjs`.

After you change the code, start `try-codex.sh` again: Codex runs a copy, which is made anew at each start, and wants a changed plugin's hooks approved again. The login stays. When you are done, delete `$TMPDIR/sutarta-manual/codex`, as your login is in it.

(Tried on 2026-12-24 with Codex 0.179 on macOS, up to the sign-in screen.)

## Try your copy in pi

```
tests/manual/copy.sh ~/code/myapp                # make the copy, if you haven't
tests/manual/try-pi.sh --login openai-codex      # once: sign in, here with a ChatGPT plan
tests/manual/try-pi.sh myapp                     # start pi in it, with this checkout as the plugin
tests/manual/show.sh myapp                       # what sutarta kept, and what changed in AGENTS.md
```

`try-pi.sh` gives pi a folder of its own (`PI_CODING_AGENT_DIR`, in `$TMPDIR/sutarta-manual/pi`). Your `~/.pi` is neither read nor changed; skills in `~/.agents/skills` are still found. Every message uses your plan or key; `--login anthropic --api-key` takes a key, and `pi auth login --help` lists the rest. pi runs this checkout itself: after a change, start it again or type `/reload`. When you are done, delete that folder, as your login is in it.

(Tried on 2026-12-25 with pi 1.11.0 on macOS, with a script in the model's place. The login wasn't tried.)

## The code

| Where | What |
|---|---|
| `core/` | What sutarta does, whatever the agent. It names no agent, and a test checks that. |
| `adapters/<name>/` | One agent CLI: its events in, core's answers out. `claude-code/`, `codex/` and `pi/`. |
| `adapters/index.js` | The list of adapters. |
| `adapters/<name>/skills/remember/` | What the agent is told about recording a rule: `SKILL.md` at every save, the other files when it runs `sutarta help <topic>`. |
| `scripts/sutarta` | The command on the agent's `PATH`. |
| `.claude-plugin/`, `.codex-plugin/` | The plugin manifests, with the options. |

In `core/`, start with these. Every file begins with a comment that says what it is for, so `head -12 core/*.js` is the full map.

| File | What |
|---|---|
| `session.js` | One function per event of a session. The way in for every hook. |
| `cli.js` | The `sutarta` command. |
| `enforce.js`, `rules.js` | Holds, blocks, task and moment rules: when one applies, when it has ended, what is said. |
| `guards.js`, `secrets.js` | Checks on what is about to be written. |
| `shell.js`, `strict.js` | What a shell command runs. |
| `store.js` | The rules on disk. The only module that writes files (but for `node-path.cjs`). |
| `machine.js`, `together.js` | One project's rules for all the agents a person uses in it. |
| `team.js`, `transports/` | Shared spaces, in a folder or a git repo. |
| `types.js`, `host.js` | The shapes: what is stored, and what an adapter gives core. |

### The way of one message

"Just for today, leave the footer alone", in Claude Code:

1. Claude Code runs the command that `adapters/claude-code/hooks.json` names for `UserPromptSubmit`: `run.sh`, which finds Node and starts `core/entry.cjs`.
2. `adapters/claude-code/hook.js` reads the event's JSON, builds a context and calls `prompt()` in `core/session.js`.
3. `prompt()` looks for rules this message is about, notes that it may hold a new one, and returns `{ context }`: text for the agent. `hook.js` prints it as the JSON Claude Code reads.
4. Claude judges that it is a hold and runs `sutarta remember --kind hold …`. `scripts/sutarta` starts `core/cli.js`, which checks the fields and saves the rule through `store.js`.
5. When Claude ends its turn, `Stop` calls `turnEnd()`, which checks what was written during the turn. If nothing had been recorded, the remark would stay as a draft, and `prompt()` would give it to Claude once more with the next message.

### The way of one tool call

Claude is about to edit `ui/footer.html`:

1. `PreToolUse` runs `run.sh`, then `hook.js`. `tools.js` turns Claude Code's `Edit` into a call core knows: `{ kind: 'write', file, … }`.
2. `beforeTool()` finds the repo the file belongs to (`route.js`), and checks the text (`guards.js`), blocks and holds (`enforce.js`).
3. The hold covers the file, so it returns `{ deny }`: a text that says what is on hold, who said so and why. `hook.js` prints a refusal, and Claude Code doesn't run the edit.
4. For a call that ran, `PostToolUse` calls `afterTool()`; for a command that failed, `toolFailed()`.

Every event is a new process, so nothing stays in memory between two of them. What must last goes through `store.js`. To save time, `run.sh` answers some calls without starting Node, such as reading a file no hold or note is about, or a plain `ls`: a breakpoint in `hook.js` isn't reached then.

## Tests

None of these calls a model. Run them from the repo's root.

| You changed | Run | On GitHub's runners |
|---|---|---|
| Anything | the test file for it (`node --test tests/contract/holds.test.mjs`), then `pnpm typecheck` | about a minute; 10 s for the type check |
| What core does or says | `TEST_HOST=fake node --test tests/contract/*.test.mjs` | 3 minutes of tests, run side by side |
| An adapter | `TEST_HOST=codex node --test tests/contract/*.test.mjs` (or `claude-code`) and `tests/adapters/<name>/` | the same |
| Any text or behaviour in Claude Code | `node --test tests/adapters/claude-code/differential.test.mjs` | 2 minutes |
| Only docs | `node --test tests/core/tracked-files.test.mjs`; for `docs/adapters.md` also `tests/contract/drivers.test.mjs` and `without.test.mjs`, which read it | seconds |

CI runs everything, on four Node versions, with a job for each host; its longest job takes 3 to 4 minutes ([runs of 2026-12-25](https://github.com/butaminas/sutarta/actions/workflows/test.yml)). A busy laptop can take several times that; `node --test --test-concurrency=3 …` leaves room for other work.

To find the test for a message, search `tests/` for a few of its words. Most messages are tested in `tests/contract/`, and a change to one usually shows in the differential test too. The full suite, the self-test and the scenarios with real sessions, which cost tokens: [tests/README.md](tests/README.md).

**The contract tests** (`tests/contract/`) say what core promises, once, and run on every adapter and on a small made-up CLI (`fake`). A test tells what happens in a session, never how a CLI reports it:

```js
contract('a hold stops an edit', (host) => {
  const s = host.session(host.project());
  s.says('Leave package.json alone today.');
  ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave package.json alone', '--who', 'me',
    '--why', 'none', '--until', 'someone says so', '--ends', 'none', '--paths', 'package.json'));
  assert.match(s.tries(edit('package.json')).refused, /on hold/);
});
```

The header of `tests/contract/drivers.mjs` lists what `s` can do. A new promise gets its test here. Only what is special to one CLI is tested in `tests/adapters/<name>/`.

**The differential test** runs the same steps (`tests/lib/corpus.mjs`) with an earlier release (`BASELINE` in `tests/lib/differential.mjs`, normally the last one) and with your checkout, and compares what the agent is told, what is stopped and what is written. Each difference must be meant. It needs the release's tag: `git fetch --tags` if your clone has none.

If it fails and the change is meant, add an entry to `INTENDED` in `tests/lib/intended.mjs`:

```js
{
  scenario: 'the name of the case',     // after "against v…: "
  step: 'the name of the step',         // such as "shop: sutarta list"
  reason: 'Why this differs, in one sentence.',
  gone: ['a line only the release has'],
  new: ['a line only this checkout has'],
},
```

The failure prints the lines, with `v… only:` for `gone` and `this only:` for `new`: copy what follows, whole (`out: No memories …`). Above them stand the `scenario` and the `step`, as the entry needs them. Each step that differs needs an entry. An entry that no longer happens fails too. If you didn't mean the difference, you found a bug.

To run only the cases you work on:

```
node --test --test-name-pattern='a message a tool typed' tests/adapters/claude-code/differential.test.mjs
```

## Add an option

1. Add the key to `userConfig` in `.claude-plugin/plugin.json`, with a title and a default.
2. Map it to a `SUTARTA_*` variable in `coreEnv()` in `adapters/claude-code/host.js`. Core reads only that variable, from `host.env`; `core/unused.js` is a short example.
3. Codex has no settings screen: see `adapters/codex/host.js` for what it saves itself.
4. Add a row to [Options](docs/reference.md#options), and a test with the option on, off and not set.

A released key is never renamed or removed: [rules for future releases](docs/reference.md#rules-for-future-releases).

## Add a kind of rule

First see whether a field on a kind that exists would do. A new kind touches many places:

1. `core/types.js`: `Kind`, and its fields in `Meta`. `pnpm typecheck` then finds some of the places that need it, not all: search `core/` for `'moment'` to see the rest.
2. `core/cli.js`: `KEPT` says what `sutarta remember` requires; the `remember` command fills the fields.
3. `core/enforce.js` and `core/session.js`: when it comes up, and what is said.
4. `core/listing.js`, `core/why.js`: how it is shown. `core/team.js`: `KINDS` and the checks on fields that come from a shared space.
5. The skill of each agent (`SKILL.md`, or the topic file it belongs in), the [command table](docs/reference.md#the-sutarta-command), and contract tests.

**Stored data.** People have rules on disk from every earlier version, and teammates with different versions read one shared space.

- Add a field as optional, and treat a rule without it as before. That needs no migration.
- An older version ignores a field it doesn't know, and leaves out a rule of an unknown kind in a shared space. Ask what that teammate loses.
- `FORMAT` in `core/store.js` is for a change older versions must not touch: they then read that project and write nothing. Changing it, or the meaning of a field, needs an automatic migration with a test that starts from the old files. Ask in an issue first.

## Add an agent

[docs/adapters.md](docs/adapters.md) takes over here: what the CLI must be able to do, the files you write, and the contract tests that decide when it is done. Read `tests/contract/fake/` with it, the smallest adapter that passes, and `adapters/codex/`, the smaller of the two real ones. Which CLIs were looked at, and what each lacks: [roadmap](docs/roadmap.md#more-agents).

## A pull request

- One subject, from a branch of your fork. Say what changes for someone using sutarta, and why.
- A bug fix comes with a test that fails without it.
- The tests named above for your change pass, and so does `pnpm typecheck`.
- If you changed `core/`, `adapters/`, `scripts/` or a manifest: a line under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), under `### Added`, `### Changed` or `### Fixed`, in words for a user. CI fails when there is none; it can't tell whether the line is about your change.
- The docs still say what the code does. Plain words, short sentences.
- No version bump, no new dependency, no real names, paths or keys in examples.

The maintainer merges and releases: [docs/releasing.md](docs/releasing.md).
