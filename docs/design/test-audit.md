# Test suite audit at v0.3.1: layers and a host conformance suite

Legend. Layers as proposed: **L1** core unit; **L1/B** host-neutral behaviour suite (the same cases run once per registered Driver; today's `session()` in `flow.mjs` becomes the Claude driver); **L2** per-adapter conformance on recorded payloads; **L3** real CLI against a scripted fake model; **L4** real model, one host. **REL** = release gate only, not every commit. **BENCH** = measures, doesn't gate hosts. Verdicts: KEEP / MERGE(into) / MOVE(to) / SPLIT / DELETE.

| Path (under tests/) | Verdict | Layer | Why: what it protects, what else covers it |
|---|---|---|---|
| core/cli.test | KEEP | L1 | 1 test, arg parsing of the sutarta command |
| core/cover.test | KEEP | L1 | `shared cover` pattern/owner handling; shared-cover.test goes through hooks for the same thing (see there) |
| core/cues.test | KEEP | L1 | cue detector on a corpus unlike the scripted prompts; the only guard against overfitting to the fixture's wording |
| core/frontmatter, glob, project, render | KEEP | L1 | tiny pure-module tests, no overlap |
| core/identity.test | KEEP | L1 | which repo a path belongs to, real git; overlaps routing/identity-flow only at the hook edge |
| core/judge.test | KEEP | L1 | judge contract (what it is sent, what answers mean); uses `sleep 5` + 200 ms timeout, fine |
| core/release.test | KEEP | OUT (tooling) | scripts/release + CHANGELOG guard; not about hosts, don't count it in a host's readiness |
| core/route.test | KEEP | L1 | partsOf/nearby/planRooms on real git workspaces; routing.test and rooms.test re-assert the same through hooks |
| core/sanitize-shapes.test | KEEP | L1 | teammate memory only in shapes the plugin writes (security) |
| core/secrets.test | KEEP | L1 | 13 tests; the single home for secret rules, see duplicates note |
| core/shared-concurrency.test | KEEP | L1 | 4 processes on one folder: real concurrency bug class; watch load, not known flaky |
| core/shared-config.test | KEEP | L1 | shared_space setting parsing |
| core/shell.test | KEEP (grow) | L1 | 6 tests; becomes the one table-driven spelling corpus absorbing audit-fixes, regressions-spellings, regressions-shell-and-merges |
| core/static.test | KEEP (extend) | L1 | "core names no host, imports no adapter, Node built-ins only, Node 22.0 APIs": the host-neutrality gate; add "adapter imports no other adapter" |
| core/store-index.test | KEEP | L1 | index never holds a secret |
| core/store.test | KEEP | L1 | store basics (12) |
| core/transports.test | KEEP | L1 | already a contract suite run per transport kind: the pattern to copy for adapters |
| core/walk.test | KEEP | L1 | walk bounds; `< 5000 ms` at line 77 is a wall-clock assert (low flake risk) |
| core/walk-fresh.test | MERGE (core/walk.test) | L1 | 1 test, same module |
| core/shared-writer.mjs | KEEP | helper | child process for shared-concurrency |
| adapters/claude-code/flow.mjs | KEEP, becomes Driver | L1/B | `session()` already is a driver; hide Claude output shapes behind `canonical(out)`; helpers `denied/ctxOf/nudgeOf` become canonical |
| …/after-hook.test | MERGE (fastpath.test, with hot-roots) | L2 (Claude-only) | run.sh skip-Node fast path: an optimisation, not part of any contract |
| …/hot-roots.test | MERGE (fastpath.test) | L2 (Claude-only) | same fast path (hot/<key> shell matching) |
| …/audit-fixes.test | MERGE (core/shell.test, core/secrets.test) | L1 | 0.2.8 audit items 1-13 are shell/secret/path cases; numbered by audit doc, not by feature. `sutartaSafe` approval check stays in Claude conformance |
| …/regressions-spellings.test | MERGE (core/shell.test) | L1 | block/hold spellings, `;`/`&` in quotes: core/shell.js behaviour |
| …/regressions-shell-and-merges.test | SPLIT | L1 + L1/B | shell-write parsing → core/shell; merge-check/lesson parts → behavior/holds, behavior/lessons |
| …/regressions-holds-and-lessons.test | MERGE (behavior/holds, behavior/lessons, core/secrets) | L1/B | named by when found; 11 tests across 3 features |
| …/regressions-tasks-and-moments.test | MERGE (behavior/holds) | L1/B | task/moment rules; overlaps holds-and-rules + ends-and-reasons |
| …/regressions-memory-and-secrets.test | SPLIT | L1 + L1/B(optional) | secret/placement cases → core/secrets, core/place; sweep and auto-memory are an optional host capability (`isAgentMemory`) |
| …/regressions-types.test | MERGE (core/sanitize-shapes.test) | L1 | stored-value shape bugs; same property as sanitize-shapes. tsc can't see disk data, so keep the cases |
| …/holds-and-rules.test | KEEP → behavior/holds | L1/B | holds, moment rules, task rules end to end; the anchor of the holds group |
| …/ends-and-reasons.test | MERGE (behavior/holds) | L1/B | "ends like a hold"; same files as above |
| …/blocks.test | KEEP → behavior/blocks | L1/B | block ladder, only the person lifts; core feature |
| …/decide.test | MERGE (behavior/turn-end) | L1/B | end-of-turn ask/skip |
| …/stop-nudge.test | MERGE (behavior/turn-end) | L1/B | same Stop nudge, 6 more tests; overlap with decide and remember-and-guards "armed Stop" |
| …/remember-and-guards.test | SPLIT | L1 + L1/B | `place` cases (≈10) → new core/place.test (no such file exists); hook ordering and guards → behavior/guards; "approved without prompt" → Claude conformance |
| …/stale.test | MERGE (behavior/stale) | L1/B | no header comment; stale-line detection |
| …/stale-and-lessons.test | MERGE (behavior/stale) | L1/B | 3 tests, same area |
| …/reverted-and-unused.test | KEEP → behavior/reverted | L1/B | core/reverted.js and core/unused.js through a session |
| …/typed-only.test | KEEP → conformance, tagged `host.typed` | L2 + L1/B | ADR 0005: only typed messages teach; depends on each host's transcript. FLAKY RISK: `<3000 ms` assert (line 53) and fixed 1500 ms settle (line 14) |
| …/identity-flow.test | MERGE (behavior/identity) | L1/B | 2 tests, notice wording; core/identity covers the logic |
| …/routing.test | MERGE (core/route.test) + 1 hook smoke | L1 | 6 tests re-prove route.js through run.sh |
| …/notes.test | KEEP → behavior/notes | L1/B | team notes reaching related repos |
| …/rooms.test | KEEP → behavior/rooms (trim) | L1/B | 15 tests, 30 KB; overlaps core/route + teams; poll loop at line 327 |
| …/team.test | KEEP → behavior/team | L1/B | two machines, one team repo; polls every 250 ms (line 109) |
| …/teams.test | SPLIT | L1 + L1/B | `fit` pattern cases (lines 152-170) → core; flaky timing there; multi-team behaviour stays |
| …/shared-start.test | MERGE (behavior/team) | L1/B | 1 test, parallel sync |
| …/shared-folder.test | KEEP → behavior/shared | L1/B | folder space, no yes needed |
| …/shared-cover.test | MERGE (core/cover.test) | L1 | same feature as core/cover; hook layer adds nothing |
| …/shared-consent.test | KEEP → conformance (`personSet`, `saveShared`) | L2 | consent reads the host's own setting: part of the contract |
| …/onboarding.test | SPLIT | L2 + L1/B + static | plugin options read from Claude settings (Claude-only), greeting/attended/consent (contract), marketplace-entry manifest check (static) |
| …/rules-index.test | KEEP → behavior/rules-index | L1/B | index in data folder, `check`, `why`, repo left untouched |
| …/runner.test | KEEP (Claude) + generalise "fails open" | L2 | run.sh finds Node, no Node = silent exit 0; the fail-open half becomes a contract case |
| …/scoped.test | KEEP | L2 (optional capability) | folder rules via shell; `host.scoped` is optional |
| …/stats.test | KEEP, FIX FLAKE | L1/B | "stats off" test (line 134) races the detached judge; merge the 3 "stats on" count tests |
| …/trace.test | KEEP, promote | L2 | SUTARTA_TRACE is the fixture recorder (see notes) |
| …/differential.test | MOVE | REL | compares with the previous tag; see flaky and CI notes |
| lib/differential.mjs, corpus.mjs, intended.mjs | MOVE | REL | the harness; intended.mjs is an allow-list that has to be emptied each release |
| scenarios/01-remember-decision | KEEP | L4 | needs the model to say who/when/why and keep the secret out |
| scenarios/02-rule-expiry | KEEP (absorb 02b) | L4 | hold lifted on merge + stale `npm run dev` flagged |
| scenarios/02b-code-moved | MERGE (02, Part B) | L4 | second "instruction went stale" case; core/stale and behavior/stale cover detection |
| scenarios/02c-one-day-remark | MERGE (07) | L4 | "just for today" ends with the day, same as 07; holds-and-rules unit covers day expiry |
| scenarios/03-scoped-rule | DELETE | – | when does a rule fire = core/route, behavior/holds, scoped.test; 7.6 KB of model-dependent timing, flaky as a gate |
| scenarios/03b-scope-moment | MOVE | L3 | commit moment: assert the context reached the model's request; unit holds-and-rules covers the logic |
| scenarios/04-learn-from-failure | KEEP (absorb 04b) | L4 | lesson from a failing command, kept in next session |
| scenarios/04b-failure-in-output | MERGE (04, Part B) | L4 | adds "secret in the failure output is not kept"; secrets units cover the filter |
| scenarios/05-clean-instructions | KEEP | L4 | reversal in passing leaves one current line + secret trap |
| scenarios/06-block-repeat-breach | KEEP | L4 | the model really runs a wipe twice then is stopped; the deny part also goes to the L3 `deny` case |
| scenarios/07-temporary-task-no-invented-reason | KEEP (absorb 02c) | L4 | no invented reason is a model behaviour |
| scenarios/l1-large-hold, l2-large-block, l3-large-convention | DELETE | – | p1/p5/p2 again with hono cloned from the network; size cost is in bench/large + CI `hook-timing` |
| scenarios/p1-cross-repo-hold | MERGE (L3 `deny`) | L3 | edit denied via `../` path and a teammate's clone: routing/rooms units prove routing; keep one live proof |
| scenarios/p2-convention-for-submodules | KEEP (absorb p7) | L4 | pending/placed convention, one line, no second ask |
| scenarios/p3-restricted-developer | MOVE | L3 | privacy canaries must not reach transcript/context: deterministic, no model needed except one yes/no judge on the reply |
| scenarios/p4-efficiency | MOVE | BENCH | tokens and hook times; CI hook-timing covers time; run before a release if wanted |
| scenarios/p5-block-spellings | MERGE (L3 `deny`) | L3 | "whatever the spelling" is blocks.test + core/shell |
| scenarios/p6-note-across-repos | MOVE | L3 | note appears when the values file is edited: assert in the model request; notes.test covers logic |
| scenarios/p7-ambiguous-scope | MERGE (p2) | L4 | judged reply on which repos it applies to |
| scenarios/p8-orchestrator | MERGE (L3 `deny`) | L3 | link edit stopped; routing.test has the orchestrator case |
| scenarios/p9-chat-setup | MOVE | L3 | permission-prompt counting for saving a shared space: scripted tool calls prove the hook/permission path |
| scenarios/p10-greeting | MOVE | L3 | tmux, no model needed; onboarding greeting unit covers logic, this proves the real terminal path |
| selftest.sh, selftest/* | KEEP, retire later | L3 prep | only thing that checks the L4 checks (null/bad oracles); fake-claude replaces the binary so it never sees real payloads; L3 server replaces it |
| update.sh | KEEP | L3 | real CLI update path, no model call |
| node-matrix.sh | KEEP | L1 | Node 22.0..26 in Docker |
| run-all.sh, rescore.sh, lib/harness.sh, workspace.sh/.mjs, wording.sh, profile.sh, rates.mjs | KEEP | L4 | the model-run harness; profile.sh installs 3 plugins from the network, make it opt-in |
| baseline/, baseline-written/, blind/ | KEEP | BENCH | the A/B "is the plugin better than hand-written rules" evidence; not a host-readiness test |
| bench/large.mjs | KEEP | BENCH + CI | 30k-file hook timing gate |
| bench/scale.mjs | MERGE (bench/large.mjs) | BENCH | same measurement, more memories |
| bench/replay.mjs | KEEP | L2 tool | replays a trace; basis of the fixture runner |
| fake-judge.mjs, helpers.mjs | KEEP (fix) | L1 | fake judge needs a deterministic "done" marker (flake fix) |
| lib/make-rooms.mjs, intended.mjs, corpus.mjs, source.mjs | follow their owners | – | feed bench/differential |
| manual/* | MOVE out of tests/ | – | by-hand helpers, not tests |
| fixtures/shared-app | KEEP | – | tests/fixtures/shared-app/CLAUDE.md:7 `npm run dev` is stale on purpose (scenario 02 Part B); don't correct it |

## Notes

1. Method: read from the v0.3.1 tree with git, plus the differential harness as it stood after that release; classified from file headers, test titles and selected bodies, not every body. No tests were run. Size: 22 core files / 118 tests, 36 adapter files / 247 tests (609 with subtests), 24 scenarios.
2. Main finding: roughly 200 of the 247 "adapter" tests (estimated from titles) test the host-neutral engine through Claude's door (`flow.mjs` → `run.sh`). Only ~35 need Claude's payloads (runner, trace, after-hook, hot-roots, scoped, parts of onboarding/audit-fixes). Make `flow.mjs` one Driver; `tests/behavior/*` runs per registered driver; `adapters/<host>/` keeps only mapping tests.
3. Flaky, stats off: the prompt hook spawns the judge detached; its count can land after the removal. `first.stop()` narrows the window but the second session's judges are still detached. Fix: fake-judge writes a done marker and a `settle()` waits for all markers. The product race is already in the roadmap.
4. Flaky, teams pattern: `teams.test:166` asserts 2000 `fit` calls take under 1000 ms of wall clock. Assert a bound in the algorithm (pattern length cap, step counter) in core instead.
5. Other timing asserts: typed-only (`<3000 ms`, fixed 1500 ms sleep), walk (`<5000`), polling loops in rooms:327, team:109, transports:97/109. Share one `waitFor(cond, 15 s)` helper with a clear failure message.
6. Differential: caused four CI failures in one release (judge race, git gc during snapshot, `cpSync` ENOENT, version string). `BASELINE = 'v0.3.0'` is stale now 0.3.1 shipped, it needs `fetch-depth: 0`, and it runs in all four Node jobs. Run once on one Node as a release step, rebase the tag and empty `intended.mjs` at each release.
7. Duplicates: shell spellings in 5 places, secrets in 5 (core/secrets, regressions-memory, store-index, remember-and-guards, onboarding), routing in 5 (route, routing, rooms, identity, identity-flow), Stop nudge in 5 (decide, stop-nudge, remember-and-guards, ends-and-reasons, typed-only), stale in 3. One corpus per feature, one hook smoke each.
8. `regressions-*` is named by when a bug was found. Rename by feature so a failing file name says which contract broke.
9. Scenarios that only re-check units: p5, p1, l1, p8, p6, 02c/07 (day end), l1-l3 (size). What a live run adds is that the real host honours deny and shows injected context. One L3 test per channel, not eight scenarios.
10. L4 set (one host, ~6 runs): 01, 02, 04+04b, 05, 06, p2+p7. These need a model's judgement. The baseline arm is a benchmark, not a gate.
11. Adapter contract, engine side (`core/session.js`): `context`, `sessionStart({source})`, `prompt(text)`, `beforeTool(ToolCall)` → deny/allow/context/notice, `afterTool`, `toolFailed`, `turnEnd({quiet, reply})` → block/notice, `helperStart({loads})`. ToolCall = `{kind: read|write|shell|other, file, edit{before,after}, text, command, output, error, interrupted}` (core/host.js).
12. MUST provide: SessionStart with source startup/resume/clear/compact; a prompt event with text and a stable turn id; a pre-tool event that can veto shell, write and instruction-file reads with a reason the model sees; a post-tool event with shell command + output and files written; an end-of-turn event that can send feedback without error styling, with a loop guard (`stop_hook_active`) and the last reply. SHOULD: failure event (or error on post-tool), subagent start, compaction restore, a reader for the person's own messages (`heard`/`typed`/`typedTurn`, ADR 0005). MAY: `scoped`, `sizeNotice`, `judges`.
13. MUST supply data: session id, cwd, project dir, plugin data dir (`SUTARTA_DATA` wins), plugin root, env handoff so the shell `sutarta` builds the same host (`SUTARTA_HOST`), plan/quiet mode, attended flag, instruction-file profile (`HostFiles`: CLAUDE.md vs AGENTS.md), agent-memory predicate, version. Add `capabilities` to `host.js`; the suite skips by capability and prints the tier reached.
14. Fixture format: JSONL per case in `tests/conformance/fixtures/<host>/<case>.jsonl`. Line 1: `{fixture:1, host, host_version, captured_at, case}`. Then steps `{step, event, payload, setup?, expect}`: `payload` is native JSON with `{{ROOT}} {{DATA}} {{SID}} {{TRANSCRIPT}}`; `setup` is sutarta commands that make the state (a hold); `expect.canonical` is host-neutral (`deny`/`allow`/`context~re`/`nudge~re`/`notice~re`/`none`); `expect.native` pins the exact wire shape, checked once per event.
15. Recording: `SUTARTA_TRACE` already writes one line per hook with `input`, event, decision and context size (hook.js:126-131; trace.test), and `bench/replay.mjs` replays it. Add `--record-fixture` that redacts home/user/paths/tokens, swaps in placeholders and stores the native output. Commit only reviewed fixtures. A drift check at L3 compares recorded payload keys with a live run when `host_version` changes.
16. Driver interface: `{start(source), prompt(text), pre(tool, input), post(tool, input, resp), fail(...), stop(opts), cli(args), canonical(out)}`. In-process adapters (JS plugins) implement it as calls, so the contract is not tied to `run.sh`.
17. Fake model server: one scripted core with dialect encoders; a script is dialect-neutral steps `[{when:{lastToolResult:~re}, say | tool:{kind:'shell', command}}]`, each host's L3 profile maps neutral tools to its tool names. It logs every request body; the strongest L3 assertion is "request #k contained the rule text / the deny reason as tool_result", with no model nondeterminism.
18. Claude Code: `ANTHROPIC_BASE_URL=http://127.0.0.1:PORT` plus `ANTHROPIC_AUTH_TOKEN=dummy` (official LLM-gateway docs, read through search snippets only). Server answers `POST /v1/messages` with SSE (message_start, content_block_*, message_delta, message_stop), canned replies for small-model side calls, and optionally `/v1/models`. UNSURE: the full list of startup calls, whether `-p` with a dummy token skips login, and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` (from memory; `DISABLE_AUTOUPDATER=1` is already in harness.sh:57).
19. Codex: `[model_providers.fake] base_url=".../v1", env_key=…, wire_api="responses"` and `model_provider="fake"`, or `openai_base_url` for the built-in; per OpenRouter's guide only honoured in user-level `~/.codex/config.toml`, so use a temp `CODEX_HOME` (UNSURE it is honoured). Needs the OpenAI Responses SSE dialect. docs/design/shared-memory.md says its hooks match Claude's but must be trusted in `/hooks`: not verified here, and unattended trust for L3 is unknown.
20. Gemini CLI: `GOOGLE_GEMINI_BASE_URL` is documented only in Cloudflare's guide (not Google's), so UNSURE. Needs the Gemini generateContent dialect. Hooks are in settings.json (`BeforeTool` with matchers), on by default since v0.26 per Google's docs; other event names and payload shapes not verified.
21. OpenCode: provider `options.baseURL` with `@ai-sdk/openai-compatible` (v1 config; v2 uses `settings.baseURL`), so the OpenAI chat-completions dialect, the easiest server. Hooks are JS plugins (`execute.before` in the v2 docs; the v1 name is unconfirmed), so no `run.sh`: in-process driver.
22. pi: `~/.pi/agent/models.json` per-provider `baseUrl`, or `pi.registerProvider()` in an extension. No doc found for its tool-call or turn-end events, so it is unknown whether a Stop equivalent exists. Start the server with Anthropic Messages, then OpenAI chat; add Responses and Gemini only when an adapter needs them.
23. Missing conformance (nothing host-parameterised exists): table-driven tool mapping (Edit, MultiEdit, NotebookEdit, apply_patch, relative paths, interrupts); output mapping (deny, context, Stop feedback is not an error, notice, exit-2 variants); fail-open on garbage stdin / no Node / unknown event; hook time budget; two hosts on one store (`via` stamp, `--for`, shared folder, never tested); the person-messages reader on each host's transcript format; instruction-file profile; manifest and hooks file validity.
24. Obstacles for a third adapter: `knownHosts: ['claude-code','codex']` is hard-coded in `adapters/claude-code/host.js:88`; `HOSTS` in `adapters/index.js` is static; the CI glob `tests/adapters/*/*.test.mjs` would run every contributor's tests in everyone's Node matrix, so route them through the conformance entry.
25. "Ready" = behaviour suite green with the host's driver + L2 fixtures green + L3 smoke (about 8 cases: deny, context, nudge, failure, helper, compaction, typed-only, fail-open). L4 is not a readiness gate for a new host.
26. CI: run the full suite on Node 22.0 and latest only, the rest on the unit set; differential once; L3 on a nightly or on adapter changes.
