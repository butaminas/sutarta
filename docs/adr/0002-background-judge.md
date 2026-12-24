# 2. The background judge

**Status:** accepted (0.2.8)

## Context
The end-of-turn question has to fire when a message holds something that lasts, and stay quiet
otherwise. A keyword net wide enough to catch rules said in passing flagged a large share of plain
task messages; a narrow one missed most rules (blind set, docs/proof).

## Options
1. **Wide keyword net.** Free and instant; many false flags.
2. **Precise keywords only** ("from now on", "we agreed"). Almost no false asks; misses rules said in
   passing.
3. **A model in the hook, synchronous.** Accurate, but adds one to three seconds to every message and
   fails the hook when the network does.
4. **A small model in the background** (chosen), with precise keywords as the fallback.
5. **A hosted decision service** (Jev). Possible later: docs/roadmap.md.

## Decision
For each typed message the prompt hook starts a detached `claude -p --model haiku` with no tools, no
setting sources, no MCP, no session saved, from a temp folder, with a 60-second limit, and returns at
once. It answers LESSON or NONE, with an optional confidence. The process that got a LESSON keeps the
message as a draft itself, so nothing waits for it. The agent gets the draft within the turn if it is still
working, else once with the next message. With no judge, a precise wording does the same. (Up to 0.5.0 the
agent was sent back at the end of the turn to save or skip.) The judge is pluggable: option `judge` (haiku, off),
`SUTARTA_JUDGE` for a command of the person's own.

## Consequences
- One Haiku call per typed message, on the person's own login; documented in the README's network
  section and switchable off.
- The message is secret-redacted first and not sent at all if it still looks like it holds one (ADR 7).
- The verdict never makes a rule (ADR 1): it only decides whether Claude gets the message once more.
- A verdict that arrives after the turn or the session ended is not lost.
