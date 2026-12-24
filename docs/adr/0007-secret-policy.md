# 7. The secret policy

**Status:** accepted (0.2.x; judge part 0.2.8); what is automatic in files and rules replaced on 2026-12-23, below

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

**Amended 2026-12-22: the agent judges what only looks random.** A string that only looks random was removed too, and
ids and links went with it. Rules for telling ids from keys by their surroundings were tried and measured on 60 notes
they weren't written for: about half of the ordinary ones still raised a question. The text doesn't hold the answer,
but the agent often does, as it knows where the string came from. So in the person's own files the string stays and
the agent is told once, after the write, to decide, and to ask the person only when it could be a key. What is
certain is still removed, and so is a random string that its line, label, heading or table calls a secret.
The person's answer is not remembered: reading it marked harmless ids as secrets for good. The cost is that the agent
can misjudge a key of an unknown kind, which then stays without a question. sutarta's own store is as strict as
before, because a shared rule reaches other people.

**Replaced 2026-12-23: code acts on what it can know, the agent judges the rest.** The part above that went by the words
around a value (its line, label, heading, table, or the form of a link) kept refusing ordinary work: an artifact link in a
plan, `X-Api-Key: your-api-key-here`, `username:password`. Each fix added another list, and the lists never ended, because
the text doesn't hold the answer. So all of it is gone.

- **Automatic, in every file and rule:** exact `.env` values, keys in their full published format, private key blocks, and
  the password in a URL unless it is plainly a placeholder or the address a local one. Refused or removed; the message
  names the kind and the line, never the value.
- **The agent's to judge, in the person's files:** everything else that may be a secret, a value next to "password" or "API
  key" included. Never refused or removed. One note after the write, with the file and line.
- **sutarta's own rules:** the first is refused. For the second, the command is given back once with the part it is about;
  the same command goes through. For a shared space it also says that others will read it.
- **What no agent sees first** (remarks kept on their own, the text for the background judge, logs, session records): as
  strict as before. Nobody loses anything there but a few characters.

The price: the agent can be wrong. A password written in words was always removed before; now it stays when the agent
misjudges it or isn't pointed at it, and the person may not hear of it. We take that, because a tool that breaks
harmless text gets turned off, and then nothing is checked.

## Consequences
- A rule that is mostly a secret can't be recorded; the person is told the value isn't kept.
- Detection is local and pattern-based: it can miss an unusual secret, which is why nothing that is
  still suspicious is sent.
- A key that is public by design but has a published format (a Google browser key) is stopped like any other.
