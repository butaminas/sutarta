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

## The first group

Holds, blocks, tasks, moments, conventions and lessons: `tests/contract/`: 46 tests, each run on the Claude Code driver and on a fake host. It replaces 44 adapter tests. Before those went, the core was broken on purpose in 20 places, and the 44 old tests and the new group were run against each break:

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

## The second group

What waits for the person, secrets, and the question at the end of a turn: 37 more tests in `tests/contract/` (`approvals`, `secrets`, `save-or-skip`). The ones about approval run on a third driver as well, the fake host as a CLI that can ask. Lists that need no host (how a shell line is read, what a full list of remarks drops, what a sweep takes out) are 15 more unit tests in `core/`, in one process each.

The core was broken on purpose in 43 new places. "Old" is the eight adapter files these tests lived in, as they were at 02f3417; "unit" is `core/approval`, `core/remarks` and `core/sweep`, which know no host.

| Kind | Break | Old | New, Claude Code | New, fake host | Unit |
|---|---|---|---|---|---|
| approval | installing the commit check waits for nobody | caught | caught | caught | caught |
| approval | taking a rule out of the shared space waits for nobody | caught | caught | caught | caught |
| approval | a yes is good for ever | caught | caught | caught | – |
| approval | a yes is good for any command | caught | caught | caught | – |
| approval | a yes is good in any folder | **missed** | caught | caught | – |
| approval | a yes not used outlives the next message | caught | caught | caught | – |
| approval | the command takes any token but the right one | caught | caught | caught | – |
| approval | the question does not name the rule | caught | caught | caught | – |
| approval | a longer line is asked about as a whole | caught | caught | caught | caught |
| approval | a comment counts as part of the command | caught | caught | caught | caught |
| approval | what `$(…)` in a heredoc runs is not seen | caught | **missed** | **missed** | caught |
| approval | a block written out in the command is not recognised | caught | caught | caught | caught |
| approval | words nobody typed ask to lift a block | **missed** | caught | caught | – |
| approval | with no session it asks all the same | **missed** | **missed** | **missed** | caught |
| secret | strings the person had are brought up | caught | caught | caught | – |
| secret | the same string is told again | **missed** | caught | caught | – |
| secret | a note after every call | caught | caught | caught | – |
| secret | a string that went is never new again | caught | caught | caught | – |
| secret | a string found at the turn's end is never told | caught | caught | caught | – |
| secret | what the person writes between turns is swept | **missed** | caught | caught | – |
| secret | a turn that never ended is not swept | caught | caught | caught | – |
| secret | the sweep takes something out and says nothing | caught | caught | caught | – |
| secret | a helper is told to ask the person | caught | caught | caught | – |
| secret | a shell command writes one into an instruction file | caught | caught | caught | – |
| secret | the guard lets every random-looking string in | caught | caught | caught | – |
| secret | one in a file's name passes | caught | caught | caught | – |
| secret | a real key passes into `.env.example` | **missed** | caught | caught | – |
| secret | a likely one in code is refused for ever | caught | caught | caught | – |
| question | a skipped remark is offered to the judge | caught | caught | caught | – |
| question | a prompt set for later counts as the person's | caught | caught | caught | – |
| question | a short answer is not read with the remark | caught | caught | caught | – |
| question | a skip settles only one of the two | caught | caught | caught | – |
| question | "Not saved: …" is not heard | caught | caught | caught | – |
| question | a verdict that comes late keeps nothing | caught | caught | caught | – |
| question | a remark cut off is lost | caught | caught | caught | – |
| question | a draft is asked about at every turn's end | caught | caught | caught | – |
| question | what a tool typed counts as the person's | caught | caught | caught | – |
| question | a tool's message comes between a question and its answer | caught | caught | caught | – |
| question | a full list drops an undecided remark first | caught | **missed** | **missed** | caught |
| question | the judge's verdict is ignored | caught | caught | caught | – |
| question | a password said in words is kept in a draft | **missed** | **missed** | **missed** | caught |
| question | a password in the reason for a skip is kept | **missed** | caught | caught | caught |
| question | a remark read once with an answer comes back again | caught | caught | caught | – |
| | no break | all pass | all pass | all pass | all pass |

The old files caught 35 of the 43; the new ones catch all 43, on both hosts. Four need the unit column: with no session, a full list, and what is read in a heredoc are cheaper to set up there, and a password in a draft is also stopped by the store's own filter, so a host can't tell. (Missed by the eight files is not to say by the whole suite.)

The new group missed six at first: words nobody typed that ask to lift a block, a string told again, a secret in a file's name, a real key in `.env.example`, and the two about a password. Each got a case.

### Removed, and what covers each

87 tests net from the adapter. In `contract/` unless it says otherwise.

| Removed from | Test | Covered by |
|---|---|---|
| approval | the list; a long command; a heredoc | `core/approval`: the same titles |
| | ending a rule; two asked for at once; an approval not used | approvals: ending a rule waits for the person; two asked about at once |
| | the other commands on the list; the commit check names the repo; saving and reading | approvals: every other command that takes something away; saving and reading need nobody |
| | written so that the hook cannot vouch for it; the command to run alone; a longer line is split | approvals: in a longer line it is refused; what the hook could not see; spellings of the command's name in `core/approval` |
| | a dollar sign; a comment; a backslash; $, a backtick or a new line | approvals: the approved command is the one that was asked about; `core/approval`: what a line runs |
| | the prompt names the rule; a block nobody asked to lift; the person's own terminal; a rule for that moment | approvals: the same promises, one test each |
| | updated in the middle of a session | approvals: a session that kept nothing yet can still ask. (What 0.3.2 left behind had lost its purpose.) |
| lift-reading | all four | `core/approval`, the same lists. The two variables of Claude Code's are in `approval` |
| ask-when-unsure | a guess goes through; a guess in a shell write | secrets: a string that only looks random stays; the part about `.claude/` stays |
| | certain matches; a string under a secret name | secrets: what is certain is refused every time; the shapes that span lines in `core/sweep` |
| | one note a turn (both); told once; an interrupted turn; first seen when the turn ends | secrets: several strings make one note; a string no call was seen to write |
| | lines the person had; went from the files; no answer marks a string; one string is one | secrets: the person's own lines; is new when it is written again; `core/sweep` |
| | a subagent has its own note; a subagent is told once | secrets: a helper has a note of its own |
| | the store is as strict as ever; a guess cleaned from a kept rule; ending a rule leaves a link | secrets: kept rules never hold even a guess |
| regressions-memory-and-secrets | ordinary names from .env; one Write that trips several checks | secrets: code; one write that trips several checks |
| | the person's own lines; a turn that never reached Stop; no baseline; a symlinked file | secrets: one test each, two in one |
| | "yes" carries a remark once | conventions: a yes, with or without words of its own |
| | question-shaped prompts | moved to `core/cues` |
| decide | all eight | save-or-skip; the option is in `stop-nudge` |
| fewer-asks | what a tool typed, alone or in a mixed message; only the forms named exactly | save-or-skip: a message a tool typed; Claude Code's own wrappers in `typed-only` |
| | skipped remarks: said again, a shorter form, quoted, shown to the judge | save-or-skip: a skipped remark said again |
| | cut off, drafts, the lint question | save-or-skip: a remark never decided is a draft |
| | answers: that agree, say where to save, have words of their own, could be either (13 tests) | save-or-skip: three tests about an answer, and the line written after "yes, save it" |
| | still judged when a tool types; an answer that comes while the turn end waits | save-or-skip: a verdict that comes late |
| | a full list; a draft 0.3.2 stored | moved to `core/remarks` |
| | words beside a tool element; an answer not typed by the person | moved to `typed-only`: both are read from what Claude Code writes |
| stop-nudge | only sutarta commands; never repeats; one short line | lessons: sutarta's own commands; save-or-skip: once recorded there is nothing to ask |
| typed-only | a background agent's report; a message that holds a secret | `typed-only`: a message in one of those wrappers; save-or-skip: a prompt set for later, a message that holds a secret |
| audit-fixes | sutarta stats runs without a prompt | approvals: saving and reading need nobody |
| remember-and-guards | a project-wide convention goes under the heading | conventions: place gives the exact line and file |
| | sutarta commands are approved without a prompt | `regressions-spellings`: the safe approval is no wider than that |
| regressions-shell-and-merges | what counts as asking about holds; a branch that only took main in | holds: asking what is on hold; a branch hold ends however it lands. Both got the cases they lacked |
| stale | a removed npm script; a removal notice in output | conventions: session start reports; lessons: a command whose output says it was removed; `core/stale` |
| rooms | a yes given per project before it was per shared space | moved to `core/store`, without the clone in the background. It goes with the migration |
| core/links | a second link touching a known one is cleaned as 0.3.2 cleaned it | core/links: the code is gone, with the separators it lacked |

With these the 13 duplicates and the 4 tests without a purpose are gone. Two of the four had to keep a small test for as long as the code that reads old data is there: the draft 0.3.2 stored (none can be left after 2027-03-22) and the yes given per project.

## Trim or move

- `rooms` and `routing` each start with a hold for submodule-b. Keep saving in `rooms` and enforcing in `routing`.
- `shared-cover: only an owner the person named` repeats the pattern and owner cases of `core/cover`. Keep one refusal and one yes.
- `teams: patterns go part by part` is a unit test with a one-second limit on the clock. Move it to `core/cover`, and count steps instead of time.
- `audit-fixes` 3, 4 and 5, `regressions-spellings` 1 to 3 and the shell parts of `regressions-shell-and-merges` are lists of spellings. Put them in one table in `core/rules`.
- `stats: the repeat signal` is a unit test: move it to `core/`. `core/walk-fresh` is one test about `core/walk`: merge it there.

## Clock and load

The slow shared space test is fixed: it no longer reads the clock. Still tied to it:

- `typed-only: the hook returns at once` asserts under 3 s;
- `core/walk` asserts under 5 s;
- `teams: patterns go part by part` asserts under 1 s;
- `regressions-memory-and-secrets: a large instruction-file write` and one settings-file test in `onboarding` assert under 3 s;
- `core/strict`, `core/notes`, `core/links` and `approval: a long command` have limits on how long a hostile text may take. These are the point of the test, and wide.

Tests that slept for a fixed time and then checked that nothing had happened now send one more message, which must be in the log: what came before it would be there too.

## What is left to move

`tests/adapters/claude-code/` has 195 written tests, of which about 120 test the core:

1. shared spaces (`rooms`, `routing`, `team`, `teams`, `shared-*`, `notes`): the largest and slowest;
2. the rest (`rules-index`, `stats`, `reverted-and-unused`, `regressions-shell-and-merges`).

Each step the same way: write the group, break the core, compare, then remove.
