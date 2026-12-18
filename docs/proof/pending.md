# Pending runs (0.2.8 and 0.2.9)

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

## Later: the comparison on Opus and Fable

Not scheduled. The same out-of-the-box vs sutarta comparison (every scenario three times, both arms), on Opus 5.5, and on Fable 5.2 if the cost allows. Optionally the blind set too.

| | Command | Sessions | List price, estimated | Share of the weekly limit, estimated |
|---|---|---|---|---|
| Opus 5.5, both arms | `tests/run-all.sh --arm stock,sutarta --model opus --profile real --repeat 3 --max-week 80` | about 130 | about $50 | about 15% |
| Fable 5.2, both arms | the same with `--model fable` | about 130 | about $100 | about 30% |
| Blind set, both arms, per model | `tests/run-all.sh --blind --arm stock,sutarta --model <m> --profile real` | 130 | Opus about $20, Fable about $40 | Opus about 6%, Fable about 12% |

How the estimates are made, so they can be checked:

- **Dollars:** the 0.2.8 Sonnet runs cost $25.69 for both arms ($11.22 out of the box, $14.47 sutarta) and $9.69 for the blind set (65 × $0.059 + 65 × $0.091). List prices per million tokens: Sonnet 5.5 $2 in / $10 out, Opus 5.5 $4 / $20, Fable 5.2 $8 / $40, the same tokenizer. So Opus is about 2× and Fable about 4×, if each model uses about as many tokens as Sonnet did. A model that makes more requests per session costs more; that isn't known until it runs.
- **Weekly share:** on 2026-12-15 the weekly reading went from 56% (07:48 UTC) to 64% (10:50 UTC) while both Sonnet arms ran, the session driving them included: about 0.3 points per list-price dollar. That assumes the limit counts Opus and Fable by list price as it does Sonnet; check the plan, and take a reading before and after the first few runs.
- `--arm` and `--model` are flags `tests/run-all.sh` takes; neither model has been run through the harness yet, so start with one scenario.

## Not measured at all yet

- **A long real session.** Every cost number is from short staged sessions. What sutarta adds across the turns of a long session (beyond the context at the start) has no measurement; [README.md](README.md) here says so, and the main README claims nothing about it. A run would need a scenario with many turns in both arms; none exists yet.

## Not run in this release

- **An audit of the index move.** The code audit of 0.2.8 (7ab78c7) predates it. The final review covers it.

## Screenshots

- **Removed: `rules-index.png`.** It showed `.claude/sutarta/INDEX.md` in the repo, which no longer exists. It is not replaced: the index is now a file in the data folder, not something to review in the repo. `tests/shots/shots.sh` no longer records it.
- **Removed in 0.2.9: `sutarta-stats.png`.** Its rows are no longer what `sutarta stats` prints (repeats and sessions first, saved and skipped together), and stats are now off until turned on. `tests/shots/shots.sh` now turns them on in the session before (by asking Claude), so re-recording it needs only the reset.
- **Kept, checked against 0.2.8 as it is now:** `edit-hold`, `rule-in-claude-md`, `save-or-skip`, `backend-to-frontend`, `sutarta-check`, `blocked-reset`, `first-session`, `sutarta-why`. None of them shows the index or its notice, and the text in them is what the current code prints or what Claude said given the same hooks. Re-record them after the reset only if run 1 shows a change in behaviour.

## Runs for the hackathon-feedback branch (not run)

Five changes from the judges' findings, each with unit tests and a new scenario that is written but has not been run. All Sonnet, `--profile real`, one scenario at a time. Prices use the list prices of the runs above: about $0.21 a session for the sutarta arm ($15 for run 1's 69 sessions, $14.47 in [0.2.8.md](0.2.8.md)) and about $0.16 for the by-hand and out-of-the-box arms ($11.21 and $11.22). Judge calls at the end of a run are not counted.

Each scenario: once on the code before the fix (it must fail), then three runs after it, sutarta arm; the by-hand arm three times as the comparison.

| Scenario | Change | Sessions a run | Runs | Sessions | List price |
|---|---|---|---|---|---|
| `03c-condition-false` | `--files` on moment and task rules | 4 | 1 + 3 sutarta, 3 by hand | 28 | about $5.30 |
| `02d-hold-until-tag` | a hold ends with a git tag | 4 | 1 + 3 sutarta, 3 by hand | 28 | about $5.30 |
| `02e-script-renamed` | the renamed script is named in the stale note | 2 | 1 + 3 sutarta, 3 by hand | 14 | about $2.70 |
| `01b-why-unrecorded` | **pending a baseline check**: stock Claude may already read `git log` for a why question. Run `--arm baseline` and `--arm stock` once first; if both pass, drop the history line and keep the scenario as a guard | 1 | 1 baseline + 1 stock first, then 1 + 3 sutarta, 3 by hand, 3 stock | 12 | about $2.10 |
| the end-of-turn question (shorter, no repeat, quiet on a task brief) and the changed `--until` parsing | no scenario of its own: run 1 above again on this branch | 69 | 1 | 69 | about $15 |

Total: about 151 sessions, about $30. `tests/selftest.sh` has no oracle for the four new scenarios yet.
