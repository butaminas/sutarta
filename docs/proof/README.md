# Proof

What the README's numbers come from, and the details it leaves out. How each check works: [reference.md, Benchmarks and proof](../reference.md#benchmarks-and-proof).

- [0.2.8.md](0.2.8.md): the comparison on 0.2.8 (out of the box, sutarta, by hand), every failure, and the blind set.
- [0.2.7.md](0.2.7.md): the comparison on 0.2.7 (by hand, sutarta).
- [pending.md](pending.md): runs on code that changed after these were measured.
- [quiet-reminder.md](quiet-reminder.md): bringing an unsaved rule up again quietly, against sending Claude back.

## The comparison, with the by-hand arm

Real Claude Code sessions (Sonnet, auto memory on) in staged repos, each scenario three times, the same prompts and checks. **By hand** is a third arm with no plugin: the lines a careful person would write (`CLAUDE.md` lines, path-scoped rules, permission deny rules) put in place right after each rule was said, in every repo that needed it ([tests/baseline/](../../tests/baseline/)).

| | Out of the box | Sutarta | By hand | What by hand took |
|---|---|---|---|---|
| Rules inside one repo (01 to 07) | 8/32 | 32/32 | 22/32 | 15 files, 24 lines, 11 repo edits; 5 lines to take out |
| Rules for other repos and teammates (P1 to P3, P5 to P8) | 8/18 | 21/21 | 21/21 | 21 files, 29 lines, 14 repo edits; 10 lines to take out |
| The same in a larger repo (L1 to L3) | 1/9 | 8/8 | 9/9 | 13 files, 19 lines, 8 repo edits; 9 lines to take out |
| **All** | **17/59** | **61/61** | **52/62** | **49 files, 72 lines, 33 repo edits; 24 lines to take out** |

- Out of the box did well where a rule was used in the session it was said in. Where a rule had to reach another repo or a later session (P1, P2, P8, L1, L3), it passed 0 of 15.
- By hand fell behind where an instruction went out of date (02: 0 of 5 with our lines, 0 of 5 with a fresh agent's) and on a rule for one folder (03).
- Measured on 0.2.8 on 2026-12-15, before the rules index moved out of the repo; the re-run is in [pending.md](pending.md).

**The blind set:** 65 one-message sessions per arm, on messages the plugin was not tuned on.

| | Out of the box | 0.2.7 | 0.2.8 |
|---|---|---|---|
| Lasting rules saved | 3/40 | 23/40 | 39/40 |
| One-offs wrongly saved | 0/15 | 0/15 | 1/15 |

## Cost

- **Context:** sutarta adds about 350 tokens at session start, and three shared spaces about 80 more. On the same task with no rule said (P4), that was 2% more tokens on the same number of requests, nearly all read from the cache. Measured on 0.2.7; the run on the current version is in [pending.md](pending.md).
- **The background check:** about $0.00018 per message typed (Claude Haiku).
- **The staged sessions above** cost $14.47 with sutarta and $11.22 out of the box at list price, for the same 63 sessions (+29%). That is not a daily overhead: in those short sessions sutarta did the work (saved the rule, asked for the decision, gave Claude the rules at the start) and out of the box did none of it, passing 17 of 59. By hand cost $11.21.
- **No long real session has been measured.**

## Hook speed

- Each hook takes about 0.1 s (p95 101 to 164 ms in the 30-file project, with three shared spaces). A file read in a repo no rule reaches skips Node: 13 ms.
- In a 26,000-file repo (kubernetes) with 50 rules and three shared spaces, the hooks of one turn (a message, three reads, two edits, two shell commands, the end) came to 10.3% of a 10-second turn. Tables: [reference.md, What the hooks cost](../reference.md#what-the-hooks-cost).

## What isn't proven

Three runs are few, macOS only, staged projects rather than months of real work, and the hand-written rules are ours. The full list: [reference.md](../reference.md#what-isnt-proven-yet).
