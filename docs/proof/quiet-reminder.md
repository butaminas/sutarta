# The quiet reminder, against 0.4.0

Up to 0.5.0 Claude was sent back at the end of a turn to save or skip what might be a rule, and the person saw it. Now
an unsaved remark is given to Claude once more, with the next message or in the next session, and the person sees
nothing. Does a rule still get kept?

Measured on 2026-12-24 with Claude Code 2.1.358 and Sonnet 5.6, the background check on. 0.4.0 stands for 0.5.0 too:
the end of a turn is the same in both. The cases, what counts and what passes were committed before the first run:
[tests/quiet/cases.mjs](../../tests/quiet/cases.mjs).

## Working sessions

Eight sessions of four to six messages with real work in them, then a new session with a message about something else.
Two rounds, so 16 sessions for each version. Twelve lasting rules (four plain, eight in passing or as a correction,
three in Lithuanian, four as a session's last message) and twelve messages that only sound lasting.

| | 0.4.0 | new |
|---|---|---|
| Lasting rules kept | 24 of 24 | 24 of 24 |
| A plan said over several messages: kept once, with the deadline, at its moment | 0 of 2 | 2 of 2 |
| A second copy of a rule that was there already | 0 of 2 | 0 of 2 |
| Claude sent back at the end of a turn | 6 | 0 |
| Lines about not saving | 6 | 1 |
| Lines about a save | 21 | 20 |
| Needless saves | 3 | 1 |
| Lessons from a failed command kept | 10 | 9 |
| New input / cached input / output tokens | 465k / 8.38M / 84k | 462k / 7.90M / 84k |
| List price | $3.54 | $3.49 |

- **The plan.** 0.4.0 kept it twice before the merge it was to wait for, and left out the deadline said later.
- **The one line about not saving** answers the person, who had asked for a rule "only after the merge": "I'm not
  recording it yet". By the letter of the criteria it is a miss.
- **Needless saves.** One in each version is Claude correcting the outdated line in the fixture's `CLAUDE.md`, counted
  before the script left that out. The other two of 0.4.0 are the plan, kept too early.
- **Lessons** (build the UI before the tests) were first counted as needless saves; they are right, so they got a row
  of their own after round one. One fewer in the new version: Claude didn't run into the failure as often. Each time
  it was reminded, it saved the lesson.

## A session that dies

In the sessions above Claude saved every rule in the turn it was said, so the second look had nothing to rescue. This
case was added after round one and committed before its own run: the process is killed a second after the
message, and only the next session can keep the rule.

| | 0.4.0 | new |
|---|---|---|
| Lasting rules kept (six) | 0 | 6 |
| Messages that only sound lasting, kept (three) | 0 | 0 |
| List price | $0.41 | $0.62 |

The first run of it showed that the next session refused the person's own reason, because it was said in another
session. That was fixed and the new version run again: 6 of 6, five with their reason (the sixth had none). The table
has the first run; the working sessions ran before that fix, which doesn't touch them.

## A weaker model

Is being sent back worth keeping as an option for weak models? The six sessions with the twelve rules and the nine that
die, once for each version, on Haiku 5.5, the weakest current model Claude Code offers.

| | 0.4.0 | new |
|---|---|---|
| Lasting rules kept, working sessions | 12 of 12 | 12 of 12 |
| Lasting rules kept, session dies | 0 of 6 | 6 of 6 |
| Messages that only sound lasting, kept | 0 | 0 |
| Claude sent back at the end of a turn | 8 | 0 |
| Lessons from a failed command kept | 2 | 4 |
| List price | $0.13 | $0.15 |

How often a save followed being sent back, on 0.4.0:

- **Sonnet 5.6: 0 of 6.** Five ended in "Not saved: …", one in "it is already there".
- **Haiku 5.5: 5 of 8,** three rules and two lessons. The other three asked about a line that was already written.

So on Haiku being sent back did save something. The quiet notes kept the same three rules: one was saved after the note
while Claude worked, one after the draft came with the next message, and one at once. Nothing was
lost that being sent back would have saved, so there is no option for it.

The script counted five lines about not saving in the new version. All five are about git or the database.

## What this doesn't show

- Sonnet saved every rule by itself here, and Haiku needed the draft for one. How often Claude acts on it in a long,
  busy session isn't known.
- In the next session Claude usually says in a line that it saved the rule. That is a save, not a question.
- Short sessions; two rounds on Sonnet, one on Haiku. Codex wasn't run.

All of it, reruns included: $8.95 at list price, without the background check's Haiku calls (about $0.0002 each).
