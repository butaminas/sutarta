# 5. Only typed messages teach

**Status:** accepted (0.2.8). Limited by [0009](0009-a-message-can-carry-the-persons-word.md), when the person turns that on.

## Context
A session's user turns are not all typed by the person: background agents report back, other sessions
and teammates send messages, channels relay chat, `/loop` and scheduled prompts fire on their own. Any
of them can contain "never" or "from now on".

## Options
1. **Treat every user turn alike.** Simple; an agent's report or a relayed chat message could start a
   rule, lift a block or count as the person's yes.
2. **Only typed messages teach** (chosen).

## Decision
A message the host marks as not typed (Claude Code's wrappers for task notifications, cross-session,
teammate and channel messages, routine payloads; `/loop` and `/schedule`; a prompt the session itself
scheduled, known by its text; a transcript line whose origin isn't a person) still gets the rules it
needs, but never creates, counts or flags a rule, is never sent to the judge, and doesn't sit between a
question and the person's answer.

## Consequences
- Enforcement is unchanged for those turns: holds and blocks still apply, and lifting a block takes the
  person's yes in the approval prompt, whoever wrote the message.
- A new wrapper Claude Code adds is treated as typed until the adapter learns it (fails open for
  teaching, never for enforcement).
