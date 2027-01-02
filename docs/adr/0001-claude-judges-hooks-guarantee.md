# 1. Claude judges, hooks guarantee

**Status:** accepted (0.2.x). Limited by [0009](0009-a-message-can-carry-the-persons-word.md), when the person turns that on.

## Context
Whether a sentence is a rule, which kind (a convention, a hold with an end, a block), where it goes and
what it covers is a judgement about language and about the project. Hooks are deterministic scripts
that run on every event and can't ask a follow-up question.

## Options
1. **Hooks decide.** Regexes or a classifier in the hook turn a message into a rule. Fast and testable,
   but wrong in both directions: "never" in a question becomes a rule, a rule said in passing is missed,
   and a wrong rule then blocks work with nobody having agreed to it.
2. **Claude decides, unaided.** Rely on CLAUDE.md instructions alone. Claude often finishes the task and
   forgets to record; nothing enforces what was recorded.
3. **Claude decides, hooks guarantee** (chosen). Claude decides what a rule is, its kind and wording,
   through the `sutarta` command. Hooks only make sure Claude sees again, once and quietly, what it was told and
   didn't record, and enforce what was already recorded (a hold refuses an edit, a block stops a
   command).

## Decision
Option 3. A hook never creates, widens or lifts a rule. Signals a hook computes (precise wordings, the
background judge's verdict, a failed command got round) only decide *whether Claude is told*. Blocks
are lifted only on the person's yes: Claude judges whether they asked for it, in whatever language, and
the approval prompt decides. Where no person can be asked, the refusal stays.

## Consequences
- A wrong signal costs one short "Not saved: …" line, never a wrong rule.
- Every rule carries who said it, when and why, because Claude wrote it with those fields.
- Enforcement is exact for what is checkable (paths, commands) and absent for the rest, by design.
