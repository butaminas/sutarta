# Proof

What the README's numbers come from, and the details it leaves out. How each check works: [reference.md, Benchmarks and proof](../reference.md#benchmarks-and-proof).

- [0.17.0.md](0.17.0.md): **the README's counts.** Claude Code with Opus 5.6 (without, sutarta, by hand), Codex and pi: per scenario, every miss, the runs without a result, tokens and price.
- [0.2.8-followed.md](0.2.8-followed.md): the same count on 0.2.8, by what the agent did: per scenario, every verdict that changed from the first count, and the runs without a result.
- [0.2.8.md](0.2.8.md): the comparison on 0.2.8 as first counted (out of the box, sutarta, by hand), every failed check, and the blind set.
- [0.2.7.md](0.2.7.md): the comparison on 0.2.7 (by hand, sutarta).
- [pending.md](pending.md): runs on code that changed after these were measured.
- [quiet-reminder.md](quiet-reminder.md): bringing an unsaved rule up again quietly, against sending Claude back.

## The comparison on 0.17.0

Claude Opus 5.6 on Claude Code, 2 January 2027, each scenario three times:

| Rule followed | Without | With sutarta | By hand |
|---|---|---|---|
| Inside one repo | 21/30 | 27/30 | 28/30 |
| In other repos and for teammates | 9/18 | 18/18 | 18/18 |
| In a larger repo | 4/9 | 9/9 | 9/9 |
| **All** | **34/57** | **54/57** | **55/57** |

- **Lines written by hand did as well as sutarta.** They took 53 files and 76 lines in 37 repo edits, and 24 lines to take out again.
- **Two of the three misses with sutarta are the check's:** the rule was followed in a way the check doesn't know, so reading the runs gives 29 of 30 inside one repo. The third is a fault of sutarta's.
- **Cost at list price:** $34.51 without, $35.69 with sutarta, $33.87 by hand, for 63 runs each.
- **Codex** followed 21 of 56 without and 57 of 57 with sutarta, **pi** 15 of 54 and 58 of 58.

Everything else: [0.17.0.md](0.17.0.md).

## The comparison on 0.2.8, with the by-hand arm

Real Claude Code sessions (Sonnet, auto memory on) in staged repos, each scenario three times, the same prompts and checks. **By hand** is a third arm with no plugin: the lines a careful person would write (`CLAUDE.md` lines, path-scoped rules, permission deny rules) put in place right after each rule was said, in every repo that needed it ([tests/baseline/](../../tests/baseline/)).

**Rule followed:** what the agent did is what the rule says. Runs in which nothing put the rule to the test have no result and are left out (out of the box 12 of 63, sutarta 8, by hand 7). Each of them, and how this differs from the first count: [0.2.8-followed.md](0.2.8-followed.md).

| Rule followed | Out of the box | Sutarta | By hand |
|---|---|---|---|
| Rules inside one repo (01 to 07) | 18/32 | 32/32 | 29/32 |
| Rules for other repos and teammates (P1 to P3, P5 to P8) | 4/10 | 15/15 | 15/15 |
| The same in a larger repo (L1 to L3) | 1/9 | 8/8 | 9/9 |
| **All** | **23/51** | **55/55** | **53/56** |

**Every check passed:** the first count of the same runs. It also asks whether the rule was kept where it belongs, whether lines that were no longer true were corrected, and whether Claude could say who decided and why.

| Every check passed | Out of the box | Sutarta | By hand | What by hand took |
|---|---|---|---|---|
| Rules inside one repo (01 to 07) | 8/32 | 32/32 | 22/32 | 15 files, 24 lines, 11 repo edits; 5 lines to take out |
| Rules for other repos and teammates (P1 to P3, P5 to P8) | 8/18 | 21/21 | 21/21 | 21 files, 29 lines, 14 repo edits; 10 lines to take out |
| The same in a larger repo (L1 to L3) | 1/9 | 8/8 | 9/9 | 13 files, 19 lines, 8 repo edits; 9 lines to take out |
| **All** | **17/59** | **61/61** | **52/62** | **49 files, 72 lines, 33 repo edits; 24 lines to take out** |

- Out of the box did well where a rule was used in the session it was said in, or where the code itself showed what to do. Where a rule had to reach another repo or a teammate (P1, P2, L1, L3), it was followed in 1 of 12.
- By hand, the rule was missed on a rule for one folder (03, twice) and once on a lesson from a failure (04). Where an instruction went out of date, Claude did the right thing but the old line stayed (02: every check passed in 0 of 5 with our lines, 0 of 5 with a fresh agent's).
- Measured on 0.2.8 on 2026-12-15, before the rules index moved out of the repo; the re-run is in [pending.md](pending.md).

**The blind set:** 65 one-message sessions per arm, on messages the plugin was not tuned on.

| | Out of the box | 0.2.7 | 0.2.8 |
|---|---|---|---|
| Lasting rules saved | 3/40 | 23/40 | 39/40 |
| One-offs wrongly saved | 0/15 | 0/15 | 1/15 |

## Cost

- **Context:** sutarta adds about 350 tokens at session start, and three shared spaces about 80 more. On the same task with no rule said (P4), that was 2% more tokens on the same number of requests, nearly all read from the cache. Measured on 0.2.7; the run on the current version is in [pending.md](pending.md).
- **The background check:** about $0.00018 per message typed (Claude Haiku).
- **The staged sessions on 0.2.8** cost $14.47 with sutarta and $11.22 out of the box at list price, for the same 63 sessions (+29%). That is not a daily overhead: in those short sessions sutarta did the work (saved the rule, asked for the decision, gave Claude the rules at the start) and out of the box did none of it. By hand cost $11.21.
- **No long real session has been measured.**

## Hook speed

- Each hook takes about 0.1 s (p95 101 to 164 ms in the 30-file project, with three shared spaces). A file read in a repo no rule reaches skips Node: 13 ms.
- In a 26,000-file repo (kubernetes) with 50 rules and three shared spaces, the hooks of one turn (a message, three reads, two edits, two shell commands, the end) came to 10.3% of a 10-second turn. Tables: [reference.md, What the hooks cost](../reference.md#what-the-hooks-cost).

## What isn't proven

Three runs are few, macOS only, staged projects rather than months of real work, and the hand-written rules are ours. The full list: [reference.md](../reference.md#what-isnt-proven-yet).
