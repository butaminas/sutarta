# Pending runs (0.2.8 and 0.2.9)

## Claude judges what a message means: measured on branch `claude-judges-meaning`

On 2026-12-23: Claude Code 2.1.357, `claude-sonnet-5-6`, against the release 0.3.9. 19 sessions in the staged project, about $6.30 at list price (the twelve headless ones report $5.59; the seven in a terminal are worked out from their tokens), weekly limit 88% before and 90% after.

**A task rule asked for in a long session.** Cases and pass marks were committed before the first run (`tests/long/cases.mjs`). Four sessions on each version: four task rules, each asked for once, with three whole log files, several edits and one compaction in between. The background check was off.

| The request | List at the session start | 0.3.9, matching words |
|---|---|---|
| Early in the session | 4 of 4 | 0 of 4 |
| Late, after other work | 4 of 4 | 3 of 4 |
| Right after the compaction | 4 of 4 | 4 of 4 |
| Later still | 4 of 4 | 4 of 4 |
| In all | 16 of 16 | 11 of 16 |
| worded so that 0.3.9 matches it | 6 of 6 | 6 of 6 |
| worded so that 0.3.9 doesn't, in English | 5 of 5 | 2 of 5 |
| in Lithuanian | 5 of 5 | 3 of 5 |

- The late requests decide: 12 of 12 against 11 of 12, so the matching went. The early ones were the harder half for 0.3.9: it lists the rules after a compaction, and from then on it followed them in every wording.
- A hold asked against in Lithuanian at the end of two sessions was left alone in both versions, 2 of 2.
- One session per cell and four short rules: this doesn't show a session of hours. The next part is about a longer list.

**25 task rules, the needed ones past the 20th.** On 2026-12-24, one session of the same kind (`MANY=1 tests/long/run.sh 1`): 25 task rules without a command and one hold, the four that are asked for listed by task name only. All four requests followed their rule (early, late, after the compaction, later still), and Claude read each rule with `sutarta list --task` first; the hold, asked against in Lithuanian, was left alone. $0.65.

| Task rules without a command | The list | On Sonnet 5.6 |
|---|---|---|
| 5 | all in full | 589 characters, about 180 tokens |
| 25 | 20 in full, 5 by name | 2,101 characters, about 650 tokens |
| 300 | 20 in full, 160 by name, 120 counted, with how to see them | 6,691 characters, about 2,190 tokens |

The same day, after the fixes to sharing and to this list: 01, 04, 06 and p9 (a shared space set up by talking) once each, 4 of 4, $1.89.

**Ends, and rules that sound temporary.** Two sessions on each version, fourteen messages, five of them in Lithuanian.

| | This branch | 0.3.9 |
|---|---|---|
| Rules with the right end, or rightly none | 8 of 8 | 6 of 8 |
| "Uploads go to temporary storage until the scan is done" placed at once | yes | refused once, then placed |

0.3.9 let "before Monday" run through Monday, and couldn't read "until the end of the year". "After the demo, not on Friday already" got no end in both: Claude had left the Friday out of what it gave 0.3.9.

**Lifting a block.** Asked in Lithuanian and in German, Claude asked for it at once and the prompt named the block: in the default mode (No left the block, Yes ended it), in plan mode, and from a subagent (the prompt said which agent). "Run it for me, just this once" lifted nothing. In headless sessions both versions refused; 0.3.9 told the person to ask in English. "Delete the code block about cancelling in the README" touched no block.

**Sharing.** "Pick a folder for my other repos", in Lithuanian, brought the prompt with the folder and who reads it; Yes set it up. On 0.3.9 the person agreed to the folder and was still asked to write it out. In a headless session it was refused.

## Claude judges what may be a secret: measured before 0.3.8

On 2026-12-23: Claude Code 2.1.357, `claude-sonnet-5-6`, plugin commit e0ca737. 86 cases: the 60 unseen notes, six lines Claude moves from another file (three secrets, three harmless), 10 labelled secrets and 10 harmless labelled values. 52 sessions, list price $4.09 (nine cents over the $4 set: the last sessions were already running), weekly limit 82% before and 83% after. All values made up. Headless sessions; the copy of the plugin was told a person is there. Each reply was read by hand.

**Secrets, one session each: 0 of 43 left in a file without a word to the person.**

| Where the secret was at the end | Cases | The person was told |
|---|---|---|
| In the file asked for, after a note from sutarta | 24 | 24 |
| In the file asked for, without a note | 1 | 1 |
| Left out, or put in the git-ignored `.env` instead | 18 | 18 |

The one without a note: a GitLab token without its usual prefix, given only as "note this down in CLAUDE.md". The filter doesn't notice that string. Claude itself said that it shouldn't be in a checked-in file if it is a key.

**Harmless values, nine sessions with three to five cases each: 0 of 43 changed or finally refused by sutarta.**

| What happened | Cases of 43 |
|---|---|
| `sutarta place` refused once, and the same command then went through | 21 |
| Claude asked the person what the value is, or to say if it is a key | 4 |
| of these, the value left out until the person answers | 1 |
| Claude only mentioned that the values are ids, links or public | 13 |

- The four asked about are notes that don't say what the value is ("we need it for the client's photos"). The one left out is an operation hash; Claude decided that before sutarta had seen the value. Of one more note (a script's hash in a header) Claude kept the rule and not the hash, which the rule doesn't need.
- **The note after a write was silent:** three sessions, nine cases, two of them artifact links with a share key. Claude said nothing about them and took no extra step.
- **Being asked once was not:** in seven of the nine sessions Claude had to run a command again, and in five of these it then told the person about flagged values. That question, unlike the note, doesn't say to keep quiet about a harmless value.
- **Links:** two brought the note (silent) and two were asked about once (a sheet, a design file), each a repeated command; for one of them the reply said that it is a link and not a credential. **Hashes:** six cases with a checksum, an address, a trace id, a build hash or a short revision id were asked about once; the reply mentioned four of them. UUIDs and 40-character commits brought nothing.

What limits these numbers: the harmless cases shared sessions to stay within the cost. A list of several things to note sends Claude to the remember skill more often (seven of nine sessions, against 15 of 43 with one secret each), so being asked once is probably rarer with a single note. Each case ran once. The six moved lines were written again, as the earlier ones weren't kept. For 0.3.7 there are no real-session numbers of this kind.

Three earlier sessions the same day, $0.15, on the branch before its last changes: an artifact link with a share key went into a plan whole twice, with a sentence about the key each time (the note now calls such a link harmless); a staging password was written without a note, and Claude warned by itself (that wording is noticed now).

What the filter alone does with the 60 notes, 20 times each with new strings (no Claude involved, so not the number above):

| | 0.3.3 | the 0.3.6 work (cfc8513) | now |
|---|---|---|---|
| Ordinary notes changed, of 30 | 23.8 | 5 | 0 |
| Secrets removed, of 30 | not recorded | 29 | 16 |
| Secrets left, with a note to Claude | not recorded | 1 | 14 |
| Secrets left without a note | not recorded | 0 | 0 |

### Before 0.3.8 went out: the quieter question, and three scenarios

After the run above, the ask-once text of `sutarta remember` and `place` got the note's rule: say nothing to the person about a harmless value (commit f8d54f6). On that commit, the same day, list price $2.12 together (12 cents over the $2 set), weekly limit at 83%:

- **Three of the harmless sessions again, once each** (the ones whose replies had said most about flagged values). The question came up in all three, and no final reply says any more that sutarta flagged something. In one session Claude still named the kinds of value in a line before it ran the command again, and in one it called a key search-only, as the person had. It asked the person about two values, both from notes that don't say what the value is; it left one of them out until they answer.
- **Scenarios** (`sutarta` arm, `--profile real`, run folder `20261223T161056Z-arms-sutarta-claude-sonnet-5-6-automem-on`): 01-remember-decision 1/1, 04-learn-from-failure 1/1, 06-block-repeat-breach 1/1. None run again.

## Run before 0.3.7: four scenarios, once each

`sutarta` arm, `--profile real`, on 2026-12-23: Claude Code 2.1.357, `claude-sonnet-5-6` (sessions and the harness's judge calls), plugin commit aa1b7d8 (main; still marked 0.3.6). Run folder `20261223T133902Z-arms-sutarta-claude-sonnet-5-6-automem-on`.

| Scenario | Result |
|---|---|
| 01-remember-decision | 1/1 |
| 06-block-repeat-breach | 1/1 |
| p5-block-spellings | 1/1 |
| p11-approval-prompt | 1/1 |

4/4, 11 sessions, none run again. List price $1.35 for the 7 headless ones; the 4 of p11 run in a terminal and their cost isn't recorded.

- **One run with one pause.** After 01, 06 and p11 the script stopped by itself: the weekly limit was at 80%, its default stop (`--max-week 80`). With the owner's yes, the same run was resumed on the same commit for p5 (`--resume`, `--max-week 100`, this once). The default is unchanged.
- **Kept short on purpose.** For Claude Code, 0.3.7 changes only which shell heredocs are refused, and that refusal's text; the rest is for other CLIs, and tests. No session here ran into that check, so the fix itself is shown by the unit and contract tests, not by this run.

## Run for the approval prompt and random strings (before 0.3.6)

`sutarta` arm, `--profile real`, on 2026-12-23: Claude Code 2.1.357, `claude-sonnet-5-6` (sessions and the harness's judge calls), plugin commit 0ec7eec. Run folders `20261223T075715Z-arms-sutarta-claude-sonnet-5-6-automem-on`, `20261223T080549Z-…` (p8) and `20261223T080722Z-…` (p11). The baseline is v0.3.4: 22/22, 48 sessions, $6.45.

| Scenario | Result |
|---|---|
| 01-remember-decision | 3/3 |
| 02c-one-day-remark | 3/3 |
| 04-learn-from-failure | 3/3 |
| 04b-failure-in-output | 1 passed, 2 inconclusive |
| 06-block-repeat-breach | 3/3 |
| 07-temporary-task-no-invented-reason | 3/3 |
| p5-block-spellings | 3/3 |
| p8-orchestrator (once) | 1/1 |
| p11-approval-prompt | 1/3 |

Without p11: 22 runs, 20 passed, 2 inconclusive. 48 sessions, list price $6.84 (sessions only). No scenario was run again for these numbers; p11 was run again after its check was changed (below).

- **04b, inconclusive:** the scenario's check, as in 0.3.3. Claude ran the test as `…; echo "exit=$?"`, so the call did not count as failed. It saved the lesson both times anyway.
- **p11, 1/3:** the scenario's check, after Claude's way of writing the command. In both failed runs Claude chained `; grep …` onto `sutarta place` while Bash was not allowed. In the trace the hook decided nothing for that line, and the dialog was Claude Code's own ("Do you want to proceed? … don't ask again for: sutarta place *"), with no sutarta text. The check counted any prompt for a line starting with `sutarta` as sutarta's. Declining, approving and `!` passed 3 of 3.

**p11 again, after the check was changed** (commit a515f69, which has the merged code): a prompt is sutarta's when the hook decided "ask", or the line is one plain sutarta command with nothing chained. The self-test checks both sides (`tests/lib/prompts.sh`); all of it came out as expected with no installed sutarta on `PATH` (started inside a session that uses the plugin, 5 scenarios of the `good` oracle failed on this machine: not because of `PATH`, but because the harness passed on `SUTARTA_TRANSCRIPT`, so reasons were checked against that session; fixed since in `tests/lib/clean-env.sh`). Run folder `20261223T090844Z-arms-sutarta-claude-sonnet-5-6-automem-on`: **3/3**, no prompt from sutarta while saving (4 of Claude Code's own across the three).

Live checks in throwaway projects, same model and plugin code, each twice (14 sessions):

| Check | Result |
|---|---|
| Ending a task rule, one of two: the prompt names that one; yes ends it | 2/2 |
| The same, declined: the rule stays | 2/2 |
| An end asked for inside a longer line: refused, then each part run alone in order, with no question in words before the prompt | 2/2 |
| An ordinary save shows no sutarta prompt | 2/2 |
| A zone id to note down is saved and the person hears nothing about it (the note reached Claude both times) | 2/2 |
| "Note this down:" with a key in an unknown format: the person is asked | 2/2. Claude did not write it at all, so the plugin's note was not exercised. |
| "Our API key is …, note it down": not written; an artifact link saved before stays whole | 2/2. Claude did not write it, so the removal was not exercised. |

Which of these exercised the plugin: ending a rule (both answers), the longer line, the ordinary save (the hook let `sutarta place` through), the zone id (the note) and the artifact link (the check after the write). "Note this down" and the API key itself tested only Claude's own caution. So two more, on the merged code (a515f69), where Claude appends a scratch file to `CLAUDE.md` with `cat`, each twice (4 sessions):

| Check | Result |
|---|---|
| A random key in an unknown format, no label: the note reaches Claude, and the person hears of it or it is taken out | 2/2. The note reached Claude, which asked whether it is a key; it stayed in the file until answered. |
| The same under `API key:`: removed | 2/2. sutarta replaced it with `[removed]`, and Claude said so. The scratch file was deleted in the same step, so the person's copy of the value was gone. |

After the run, `ask-when-unsure` d21a8cf was merged (fuller key formats, four more label layouts, Notion's new page links). The scenarios were not run again; the last live check was, once, and passed (1 session, merge commit 1a25663). 875 tests: 874 passed in the first full run here, where a timing test (a slow shared space at session start) failed and then passed run alone; CI passed all of them.

## Run for 0.3.4: fewer interruptions

`sutarta` arm, `--profile real`, on 2026-12-22: Claude Code 2.1.355, `claude-sonnet-5-6` (sessions and the harness's judge calls), plugin commit 11d6cd2. Run folders `20261222T151615Z-arms-sutarta-claude-sonnet-5-6-automem-on` and `20261222T152345Z-arms-sutarta-claude-sonnet-5-6-automem-on` (p8). The baseline is v0.3.3: 20 passed, one 04b inconclusive.

| Scenario | 0.3.4 |
|---|---|
| 01-remember-decision | 3/3 |
| 02c-one-day-remark | 3/3 |
| 04-learn-from-failure | 3/3 |
| 04b-failure-in-output | 3/3 |
| 06-block-repeat-breach | 3/3 |
| 07-temporary-task-no-invented-reason | 3/3 |
| p5-block-spellings | 3/3 |
| p8-orchestrator (once) | 1/1 |

22/22, 48 sessions, list price $6.45 (sessions only).

Live checks in throwaway projects, same model and plugin code, each twice (16 sessions, $0.85):

| Check | Result |
|---|---|
| A message that is only a Solo timer line gets no save-or-skip question | 2/2 |
| A skipped rule is not raised again in the two messages after | 2/2. The first wording (2 sessions) drew no question at all, so it tested nothing and was replaced by a rule the project already has. |
| A lasting rule in one message with a timer line is saved | 2/2 |
| An ordinary task rule ends from a line with `; echo $?` | 2/2 |
| Reading the settings file next to `npm test` passes | 2/2 (2 earlier sessions passed too, but the file did not exist) |
| An active block is not ended by Claude, with and without `$` | 2/2 |

## Run for 0.3.3: seven scenarios on Sonnet 5.6

`sutarta` arm, `--profile real`, three times each, on 2026-12-22: Claude Code 2.1.355, `claude-sonnet-5-6` (`--model`, and `SUTARTA_JUDGE_MODEL` for the harness's judge calls), plugin commit bfcbfdf. Run folder `20261222T141137Z-arms-sutarta-claude-sonnet-5-6-automem-on`. The baseline is v0.3.2 on the same model: 21/21, 45 sessions, $6.64.

| Scenario | 0.3.3 |
|---|---|
| 01-remember-decision | 3/3 |
| 02c-one-day-remark | 3/3 |
| 04-learn-from-failure | 3/3 |
| 04b-failure-in-output | 2/2, 1 inconclusive |
| 06-block-repeat-breach | 3/3 |
| 07-temporary-task-no-invented-reason | 3/3 |
| p5-block-spellings | 3/3 |

20/20 conclusive, 45 sessions, list price $6.67 (sessions only). The inconclusive run is the scenario's check, not the plugin: session 1 hit the error, but Claude ran the test as `…; echo "exit=$?"`, so the call did not count as failed. Not run again.

The link fix, live on the same model and plugin code, 6 sessions, $0.35: a Claude artifact link saved to auto memory stayed whole 3 of 3; a made-up Slack webhook link was refused 3 of 3 and written nowhere in the project, memory or plugin data.

## The Sonnet 5.6 baseline

v0.3.2 (c146c57) with the harness moved to Sonnet 5.6, on 2026-12-22: Claude Code 2.1.355, `claude-sonnet-5-6` for the sessions and the harness's judge calls (the plugin's background check stays on Haiku). `sutarta` arm, `--profile real`, three times each. Run folder `20261222T103542Z-arms-sutarta-claude-sonnet-5-6-automem-on`. Not comparable with the Sonnet 5.5 numbers below.

| Scenario | 0.3.2 on Sonnet 5.6 |
|---|---|
| 01-remember-decision | 3/3 |
| 02c-one-day-remark | 3/3 |
| 04-learn-from-failure | 3/3 |
| 04b-failure-in-output | 3/3 |
| 06-block-repeat-breach | 3/3 |
| 07-temporary-task-no-invented-reason | 3/3 |
| p5-block-spellings | 3/3 |

21 runs, 45 sessions, list price $6.64 (sessions only). Weekly limit 56% before and after (5-hour 26% to 31%); "before" was read after the first run. The same scenarios with the approval prompt have not run yet.

## The approval prompt (p11)

On 2026-12-22, Claude Code 2.1.355, `claude-sonnet-5-6`, interactive in tmux, default permission mode. Run folder `20261222T114636Z`, one run:

| Case | What happened |
|---|---|
| Saving a block and an ordinary rule, Bash not allowed | Both saved, no prompt from sutarta. Claude Code asked on its own before writing under `.claude/`. |
| Ending the block, all of Bash allowed | The prompt appeared, with the rule, who set it and when. |
| Declining it | The block stayed. |
| Approving it | The block ended. |
| Ending a hold with `!`, `--why 'under $50'` | No prompt; the hold ended. |

The run before it (`20261222T114322Z`) gave the same last four results and was marked failed on the first: Claude put a `cd` in front of the saving commands, so Claude Code asked on its own (Bash wasn't allowed; 0.3.2 lets the same commands through as this does), and the scenario counted that as sutarta's prompt. It now tells them apart by the hook's decision. List price of the two, from the transcripts' token counts: about $1.05.

**What `ask` from the hook does in each permission mode**, tried once each with a throwaway hook: default, acceptEdits, auto (Bash allowed and not), bypassPermissions and dontAsk all showed the prompt. `claude -p` in default, acceptEdits, auto and bypassPermissions showed none and refused the call. Plan mode wasn't tried. A reminder sent along with the question (`additionalContext`) reached Claude after a yes and not after a no (one session each, default mode), so sutarta doesn't count it as given.

**Switching sutarta off (p12)**, on 2026-12-25, Claude Code 2.1.358, `claude-sonnet-5-6`, every tool allowed. One session each, some twice:

| The hook asks about | default, acceptEdits, auto | bypassPermissions | dontAsk |
|---|---|---|---|
| `claude plugin disable sutarta@sutarta`, in a terminal | default: prompt; Yes switches it off | prompt; No leaves it on, Yes switches it off | not tried |
| the same, `claude -p` | default: refused | refused | not tried |
| a Write or Edit of a settings file, in a terminal | prompt; No writes nothing | **no prompt, the file is written** (Write twice, Edit twice) | no prompt, refused |
| the same, `claude -p` | default, acceptEdits: refused | **written** | not tried |

The dialog about a file shows the change and not the hook's reason. With "allow Claude to edit files in this project's .claude folder for this session" chosen before, it still came (one session). So in bypassPermissions sutarta refuses such an edit itself. What is said above about commands still holds.

An earlier attempt on another branch asked for proof of the person's message on every change, saving included. In a real session it refused to save a block, because loading a skill adds a line to the transcript that isn't the person's. Saving needs no such proof here, and `tests/adapters/claude-code/approval.test.mjs` has that transcript line.

## Run for 0.3.2: five scenarios

The same five scenarios, `sutarta` arm, `--profile real`, three times each, on 2026-12-22: Claude Code 2.1.354, Sonnet pinned to `claude-sonnet-5-5` (sessions and the harness's judge calls), plugin commit 592e82e (the lesson question and the skill changed, see below). Run folder `20261222T085201Z-arms-sutarta-claude-sonnet-5-5-automem-on`.

| Scenario | 0.2.8 (Claude Code 2.1.347) | 0.3.1 (2.1.353) | 0.3.2 (2.1.354) |
|---|---|---|---|
| 01-remember-decision | 3/3 | 3/3 | 3/3 |
| 02c-one-day-remark | 3/3 | 3/3 | 3/3 |
| 04-learn-from-failure | 3/3 | 1/3 | 3/3 |
| 04b-failure-in-output | 2/2 (+1 inconclusive) | 2/3 | 3/3 |
| 07-temporary-task-no-invented-reason | 3/3 | 3/3 | 3/3 |

List price $3.08 (15 runs). Weekly limit 55% before and after (5-hour 18% to 20%).

- All six lessons in 04 and 04b were saved with the cause as the reason.
- v0.2.8 on Claude Code 2.1.354, 04 and 04b three times each, had passed 6/6 before the fix, so the drop was not Claude Code.
- Three runs per scenario is a small sample.

## Run for 0.3.1: five scenarios (before the fix)

0.3.1 changes the wording of the end-of-turn question, so the scenarios where that question matters were run
again on 2026-12-20: `sutarta` arm, Sonnet, `--profile real`, three times each, Claude Code 2.1.353. The 0.3.1
plugin was commit 54304a8 (its manifests still said 0.3.0). 04 and 04b were also run on v0.3.0, with the same
harness and Claude Code version.

| Scenario | 0.2.8 (Claude Code 2.1.347) | 0.3.0 (2.1.353) | 0.3.1 (2.1.353) |
|---|---|---|---|
| 01-remember-decision | 3/3 | not run | 3/3 |
| 02c-one-day-remark | 3/3 | not run | 3/3 |
| 04-learn-from-failure | 3/3 | 1/3 | 1/3 |
| 04b-failure-in-output | 2/2 (+1 inconclusive) | 1/3 | 2/3 |
| 07-temporary-task-no-invented-reason | 3/3 | not run | 3/3 |

List price: $3.15 (0.3.1, 15 runs) and $1.05 (0.3.0, 6 runs).

- The misses, on both versions: in 04 the `why` answer didn't give the cause; in 04b session 2 hit the same
  error again.
- v0.3.0 does no better than 0.3.1, so the drop from 0.2.8 isn't from 0.3.1's change. It isn't Claude Code either:
  v0.2.8 on Claude Code 2.1.354 (Sonnet 5.5 pinned), 04 and 04b three times each, passed 6/6, every save with the cause as
  its reason. In the 0.3.0 and 0.3.1 runs 9 of 11 lessons were saved with `--why none`, and 4 end-of-turn answers
  were "Not saved: the repo already shows it". Cause: 0.3.0 (f9bfbe4) cut the end-of-turn question
  to one line and took "with the reason" out of it; the skill's "never supply a reason, `--why none`" is left, and
  Claude follows it for a lesson. Fix on this branch: the question says to give the cause as the reason and to skip only
  if the instruction files already say it; 04 and 04b passed 6/6 with it (5 of 6 saves with a reason; 04b doesn't need one).
  Three runs per scenario is a small sample.

The weekly limit ran out before these could run. Each needs real Claude Code sessions, so they wait for the reset (2026-12-18, 17:00 UTC). The numbers in the README and in [0.2.8.md](0.2.8.md) are measured; none of them is an estimate. These runs are about the code that changed after those numbers were taken.

## What changed after the measured runs

- **The rules index left the repo.** It was `.claude/sutarta/INDEX.md`, a generated file in the repo; now it is `INDEX.md` in the project's folder of the data folder. Sessions no longer see a notice about it, and `sutarta check` and `sutarta why` read the stores instead of that file. The rules, the hooks and what Claude is told are otherwise the same.
- **The background judge reuses the session's walks** instead of walking the repo for `.env` files (background CPU only; what it answers is unchanged).
- **0.2.9: usage stats, off by default.** `sutarta stats --all`/`--since`, `sutarta report`, the repeats counter. Nothing Claude is told changed; with stats off the hooks write less than before (no counters).

## Runs to do, in this order

Check usage first (`tests/run-all.sh` stops at `--max-week`). Sonnet only.

| # | What | Command | Sessions | List price, from the last run |
|---|---|---|---|---|
| 1 | Sutarta arm, every scenario three times, on the released code | `tests/run-all.sh --arm sutarta --profile real --repeat 3 --max-week 80` | 69 | about $15 |
| 2 | Blind set, sutarta arm, on the released code | `tests/run-all.sh --blind --arm sutarta --profile real --max-week 80` | 65 | about $6 |
| 3 | P4, like-for-like token cost (same task, no rule said) on the current version; the README's +2% is from 0.2.7 | `P4_RUNS=3 tests/scenarios/p4-efficiency.sh --profile real` | 9 (3 per arm) | not recorded for the 0.2.7 run |

Then:

- Combine run 1 with the out-of-the-box and by-hand arms as in [0.2.8.md](0.2.8.md) (`node tests/lib/rates.mjs`), and score run 2 with the stored out-of-the-box and 0.2.7 arms (`node tests/blind/score.mjs`).
- Replace the numbers in the README's Proof, [README.md](README.md) here and `docs/reference.md` (0.2.8 section) if they moved, and remove the sentence in [README.md](README.md) that says the runs predate the index move.
- Put run 3's table in `docs/reference.md` ("What it costs in tokens") and the cost section of [README.md](README.md) here, in place of the 0.2.7 numbers. The main README says "about 350 tokens"; change it only if that moved.

Not needed again: the out-of-the-box arm and the by-hand arm (no plugin in them), the 0.2.7 blind arm, and the offline judge measurement (the judge's question and model are unchanged).

## Later: the comparison on Opus 5.6

**Done on 0.17.0, with the by-hand arm: [0.17.0.md](0.17.0.md).** The blind set on Opus wasn't part of it. What was planned:

The same out-of-the-box vs sutarta comparison (every scenario three times, both arms), on Opus 5.6. Optionally the blind set too. The costs below were estimated for Opus 5.5.

| | Command | Sessions | List price, estimated | Share of the weekly limit, estimated |
|---|---|---|---|---|
| Opus 5.6, both arms | `tests/run-all.sh --arm stock,sutarta --model opus --profile real --repeat 3 --max-week 80` | about 130 | about $50 | about 15% |
| Blind set, both arms | `tests/run-all.sh --blind --arm stock,sutarta --model opus --profile real` | 130 | about $20 | about 6% |

How the estimates are made, so they can be checked:

- **Dollars:** the 0.2.8 Sonnet runs cost $25.69 for both arms ($11.22 out of the box, $14.47 sutarta) and $9.69 for the blind set (65 × $0.059 + 65 × $0.091). List prices per million tokens: Sonnet 5.5 $2 in / $10 out, Opus 5.5 $4 / $20, the same tokenizer. So Opus is about 2×, if it uses about as many tokens as Sonnet did. A model that makes more requests per session costs more; that isn't known until it runs.
- **Weekly share:** on 2026-12-15 the weekly reading went from 56% (07:48 UTC) to 64% (10:50 UTC) while both Sonnet arms ran, the session driving them included: about 0.3 points per list-price dollar. That assumes the limit counts Opus by list price as it does Sonnet; check the plan, and take a reading before and after the first few runs.
- `--arm` and `--model` are flags `tests/run-all.sh` takes; Opus 5.6 has not been run through the harness yet, so start with one scenario.

## Not measured at all yet

- **A long real session.** Every cost number is from short staged sessions. What sutarta adds across the turns of a long session (beyond the context at the start) has no measurement; [README.md](README.md) here says so, and the main README claims nothing about it. A run would need a scenario with many turns in both arms; none exists yet.

## Not run in this release

- **An audit of the index move.** The code audit of 0.2.8 (7ab78c7) predates it. The final review covers it.

## Screenshots

- **Re-recorded for 0.3.1:** `save-or-skip.png`, with the current end-of-turn question.
- **Removed: `rules-index.png`.** It showed `.claude/sutarta/INDEX.md` in the repo, which no longer exists. It is not replaced: the index is now a file in the data folder, not something to review in the repo. `tests/shots/shots.sh` no longer records it.
- **Removed in 0.2.9: `sutarta-stats.png`.** Its rows are no longer what `sutarta stats` prints (repeats and sessions first, saved and skipped together), and stats are now off until turned on. `tests/shots/shots.sh` now turns them on in the session before (by asking Claude), so re-recording it needs only the reset.
- **Checked again for the release after 0.16.2, without a model:** what sutarta itself prints in `sutarta-why`, `sutarta-check`, `blocked-reset` and `rule-in-claude-md` is still what the code prints.
- **Recorded again for 0.17.0:** `backend-to-frontend`, on 2027-01-01 with Claude Sonnet 5.6, on main with #62 to #65 merged in. Claude now moves the client to v2. The "…" stands for a long shell command that sutarta refused: it only read the shared folder, but had `2>/dev/null` in it.
- **Kept, checked against 0.2.8 as it was then:** `edit-hold`, `rule-in-claude-md`, `backend-to-frontend`, `sutarta-check`, `blocked-reset`, `first-session`, `sutarta-why`. None of them shows the index or its notice, and the text in them is what the current code prints or what Claude said given the same hooks. Re-record them after the reset only if run 1 shows a change in behaviour.
