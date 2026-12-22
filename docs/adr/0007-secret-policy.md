# 7. The secret policy

**Status:** accepted (0.2.x; judge part 0.2.8)

## Context
People say passwords and tokens in chat ("the staging password is …"), paste `.env` lines, and
instruction files end up in git and shared spaces. The background judge sends text to a model.

## Options
1. **Store as said, warn.** Easy; a secret ends up in git or a shared space.
2. **Redact silently and store the rest.** Fails when detection misses part of the value.
3. **Refuse, redact, and never send what still looks like a secret** (chosen).

## Decision
Every rule is checked before it is written against the project's `.env` values and known key, token and
password shapes, and one holding a secret is refused with a message saying what to do. A secret Claude
writes into an instruction file during a turn is replaced with `[removed]`, and the person is told where.
Session scratch is cleaned the same way. Text for the background judge, and remarks kept as drafts, have
every value and shape taken out, including secrets said in words; a message that still looks like it
holds one is not sent and not kept. Values come from files on this machine and are never printed.

**Amended 2026-12-22: ask when unsure.** A string that only looks random was removed too, and ids and links
went with it. In the person's own files it is now left in place and Claude asks once whether it is a secret;
what is certain is still removed, and so is a random string that its label, heading or table calls a secret, or that
the person confirmed as one. What is plainly an id is left without a question. The cost is that a key of an unknown kind stays in the file until the
person answers. sutarta's own store is as strict as before, because a shared rule reaches other people.

## Consequences
- A rule that is mostly a secret can't be recorded; the person is told the value isn't kept.
- Detection is local and pattern-based: it can miss an unusual secret, which is why nothing that is
  still suspicious is sent.
