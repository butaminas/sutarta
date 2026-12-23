# Test audit at v0.3.6

Which tests test the core, which repeat another, which have lost their purpose, and what covers a test before it goes. It replaces the audit written against v0.3.1 (branch `test-audit`), whose verdicts on the core tests, the scenarios and the tools still hold.

**How it was counted.** Top-level `test(` calls, one per written test (a test in a loop counts once). A script flagged every adapter test whose text names something of Claude Code's own. The flagged ones were then judged by hand, because many only read the shape of a hook's output. The rest were judged by title. Every test in the tables below was read. Take the totals as right to within about ten tests.

## Numbers

| At v0.3.6 | Tests | Of these |
|---|---|---|
| `tests/core/` | 150 | |
| `tests/adapters/claude-code/` | 329 | **about 260 really test the core**, through Claude Code's hooks; about 70 test the adapter |
| **Duplicates** of another test | | 13: 8 as they stand, 5 once a case is added to the test that stays. A few more overlap in part |
| **No clear purpose any more** | | 4 |

Since v0.3.1 the adapter folder grew from 36 files with 247 tests to 41 files with 329. Nearly all of the new ones (approvals, strings only Claude can judge, fewer questions) are core behaviour written against Claude Code.

What does belong to the adapter: `after-hook`, `hot-roots`, `runner`, `trace`, `skill-reasons`, `scoped`; most of `onboarding` (the plugin's options, the settings file, the marketplace entry); in `approval`, what the person typed after `!` and the prompt history; in `typed-only` and `fewer-asks`, how Claude Code wraps messages nobody typed; in `regressions-memory-and-secrets`, auto memory and `.claude/`.

## Done in this step

The first group is `tests/contract/`: 46 tests, each run on the Claude Code driver and on a fake host. It replaces 44 adapter tests. Before those went, the core was broken on purpose in 20 places, and the 44 old tests and the new group were run against each break:

| Kind | Break | Old 44 | New, Claude Code | New, fake host |
|---|---|---|---|---|
| hold | a held file can be edited | caught | caught | caught |
| hold | a squash merge of several commits is not seen | **missed** | caught | caught |
| hold | `cd` in a shell line is not followed | caught | caught | caught |
| hold | its end is never told | caught | caught | caught |
| hold, task | the day it was for never ends | caught | caught | caught |
| block | a second breach does not make it firm | caught | caught | caught |
| block | the agent can lift one by another spelling | caught | caught | caught |
| approval | ending a rule waits for nobody | caught | caught | caught |
| task | any one word matches | caught | caught | caught |
| task | listing tags counts as a release | caught | caught | caught |
| moment | half the precondition is enough | caught | caught | caught |
| moment | an edit since does not count | caught | caught | caught |
| convention | asked again at every turn end | caught | caught | caught |
| convention | two versions of a rule pass | caught | caught | caught |
| convention | `place` misses the earlier version | caught | caught | caught |
| convention | a plain "yes" does not carry the remark | **missed** | caught | caught |
| secret | a key in an instruction file passes | caught | caught | caught |
| lesson | a fix in the code asks for a lesson too | **missed** | caught | caught |
| lesson | sutarta's own commands count | caught | caught | caught |
| lesson | a removed script is not reported | caught | caught | caught |
| | no break | all pass | all pass | all pass |

The new group missed the three as well at first; each got a case. (They were missed by the 44, which is not to say by the whole suite.)

### Removed, and what covers each

In `contract/` unless it says otherwise.

| Removed from | Test | Covered by |
|---|---|---|
| holds-and-rules | a hold until a branch is merged | holds: the same title |
| | a hold for today ends after the day | holds: a hold for today says when it ends; `core/rules`: a rule for today is over the next day |
| | a moment rule: the commit waits for the precondition | tasks-and-moments |
| | a task rule reaches the prompts that ask for the task | tasks-and-moments |
| | asking what is on hold | holds: the same title |
| | a hold on a hyphenated folder | holds: the same title |
| | an option the command does not take is refused | holds: the same title |
| ends-and-reasons | a task rule "just for today" | tasks-and-moments |
| | a command that carries a .env password glued to a flag | lessons: a block, a moment and a lesson whose command carries one |
| blocks | all six about blocks | blocks: one each |
| | (asking to lift a block: kept) | moved to `core/rules` |
| regressions-tasks-and-moments | task rules match questions; moment rules need a real program; listing tags | tasks-and-moments |
| | ending a rule is not approved silently | holds: the agent never ends a rule without the person; `approval`: ending a rule: asked |
| | hold notes only on words that name the held path | holds: the same title |
| stale-and-lessons | session start reports stale instructions | conventions: the same title |
| | output that says a command was removed | lessons |
| | failed, then worked when run differently | lessons: the same title |
| remember-and-guards | a strong cue arms the question once | conventions: a remark meant to last is asked about once |
| | "yes, go ahead" carries a remark | conventions: a yes, with or without words of its own |
| | place and remember mark the turn | conventions: the same title |
| | guards: secrets, wrong home, duplicates, .env | conventions: guards on an instruction file; the part about `.claude/rules` is in `instruction-files` |
| | guards: a .env value never lands in code | conventions: the same title |
| | the why cue | conventions, and `instruction-files` for a rule file |
| | place: a reworded line; a much longer line; a short rule inside a broader one | conventions: two tests about `place` |
| | place: a lesson says which command failed; a hand-written line gets no ending | lessons: the same titles |
| regressions-holds-and-lessons | short .env values; a hold ends though a word became a .env value; brace globs | holds: the same titles |
| | shell writes that pass a hold | holds: a shell command that would lose or change held files; the list of spellings is in `core/rules` |
| | after a failure: what asks and what does not | lessons: the same title |
| | `SUTARTA_STOP_NUDGE=off` | lessons: the same title |
| | a branch hold ends however the branch lands; a colleague's remote branch | holds: the same titles |
| | (day wordings; two about stale lines: kept) | moved to `core/rules` and `core/stale` |
| stop-nudge | sutarta's own commands; a turn that set up a shared space | lessons: the same titles |

## To delete next

Full duplicates. The test on the right already fails when the behaviour breaks, or will after the one case named.

| Test | Covered by |
|---|---|
| audit-fixes: sutarta stats runs without a permission prompt | approval: saving and reading |
| decide: a headless run is asked the same short question | stop-nudge: the question never asks the agent to repeat its answer (has a headless run) |
| stop-nudge: a turn with only sutarta commands never asks | contract/lessons: sutarta's own commands |
| remember-and-guards: a project-wide convention goes under the heading; a reversal replaces it | contract/conventions: place gives the exact line and file |
| remember-and-guards: sutarta commands are approved without a prompt | regressions-spellings: the safe approval is no wider than that; approval: saving and reading |
| regressions-memory-and-secrets: "yes" carries a remark once | contract/conventions: a yes, with or without words of its own |
| regressions-shell-and-merges: what counts as asking about holds | contract/holds: asking what is on hold, after adding its two questions that are not about holds |
| regressions-shell-and-merges: a branch that only took main in is not merged | contract/holds: a branch hold ends however it lands, after adding a branch with work of its own that takes main in |
| stale: a removed npm script is found | contract/conventions: session start reports; `core/stale` |
| stale: a removal notice in output | contract/lessons: a command whose output says it was removed; `core/stale` |
| typed-only: a background agent's report is never judged | fewer-asks: a message a tool typed, after adding the channel and the scheduled prompt |
| ask-when-unsure: a subagent has its own note | the same file: a subagent is told once, after adding a note of the main conversation first |
| fewer-asks: a skipped remark is never quoted back | decide: a skipped remark said again, after adding the check of what the judge was sent |

Trim or move, don't delete:

- `rooms` and `routing` each start with a hold for submodule-b. Keep saving in `rooms` and enforcing in `routing`.
- `shared-cover: only an owner the person named` repeats the pattern and owner cases of `core/cover`. Keep one refusal and one yes.
- `teams: patterns go part by part` is a unit test with a one-second limit on the clock. Move it to `core/cover`, and count steps instead of time.
- `audit-fixes` 3, 4 and 5, `regressions-spellings` 1 to 3 and the shell parts of `regressions-shell-and-merges` are lists of spellings. Put them in one table in `core/rules`.
- `stats: the repeat signal` is a unit test: move it to `core/`. `core/walk-fresh` is one test about `core/walk`: merge it there.

## No clear purpose any more

| Test | Why | Before it goes |
|---|---|---|
| fewer-asks: a draft 0.3.2 stored is dropped only when it is surely a tool's | Drafts are kept 90 days. v0.3.3 stopped writing these on 2026-12-22, so none can be left after 2027-03-22 for someone who updated then | Delete it with the code it tests; until then it protects stored data |
| approval: updated in the middle of a session | An update from 0.3.2 while a session is open. Its second half, a session with no file at all, still matters | Keep that half under its own title |
| core/links: a second link touching a known one is cleaned as 0.3.2 cleaned it | It loads v0.3.2's code from git and compares thousands of spellings with it. It guarded one change in v0.3.3; the test after it states the promise itself (the code is gone) | Take over the separators that test lacks, then delete it |
| rooms: a yes given per project before it was per shared space | A migration from before the yes was per space. The rule is that stored data only changes with a migration and a test | Keep it as long as the migration is in the code; remove both together |

## Clock and load

The slow shared space test is fixed: it no longer reads the clock. Still tied to it:

- `typed-only: the hook returns at once` asserts under 3 s;
- `core/walk` asserts under 5 s;
- `teams: patterns go part by part` asserts under 1 s;
- `regressions-memory-and-secrets: a large instruction-file write` and one settings-file test in `onboarding` assert under 3 s;
- `core/strict`, `core/notes`, `core/links` and `approval: a long command` have limits on how long a hostile text may take. These are the point of the test, and wide.

Tests that sleep for a fixed time and then check that nothing happened (`fewer-asks`, `typed-only`) can pass by luck but not fail by load.

## What is left to move

After this step `tests/adapters/claude-code/` has 282 written tests, of which about 210 test the core. In the order that gives a second CLI the most:

1. approvals (`approval`, `lift-reading`): what a host that can ask must do;
2. the question at the turn's end (`decide`, `fewer-asks`, `stop-nudge`), which needs a judge in the driver;
3. secrets and the sweep (`ask-when-unsure`, `regressions-memory-and-secrets`);
4. shared spaces (`rooms`, `routing`, `team`, `teams`, `shared-*`, `notes`): the largest and slowest;
5. the rest (`rules-index`, `stats`, `reverted-and-unused`).

Each step the same way: write the group, break the core, compare, then remove.
