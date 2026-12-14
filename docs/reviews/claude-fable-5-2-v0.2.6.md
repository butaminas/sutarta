- Date: 2026-12-14
- Model: claude-fable-5-2 (Claude Code 2.1.346, `claude -p`, one run)
- Plugin version: 0.2.6
- Commit: 35c016d958bb7936e97f7a08e60ddac9faeac535
- Session: 9d52d9a3-2d64-4e52-953f-03fb951a78f3
- Setup: a fresh clone with the latest test and benchmark runs, an empty profile (no added plugins, no memory), read tools and `node --test` only. The question: [prompt.md](prompt.md).

## Is it worth adding?

Only if you work across several repos or with teammates: the things it adds beyond `CLAUDE.md`, auto memory and permission deny rules are enforced holds that end by themselves (e.g. when a branch merges), command blocks that survive respelling, and rules that follow you into other repos. For a single repo and one person, not really.

The engineering looks careful (the 285 unit tests I ran all pass, and the docs are frank about limits), but the behavioural proof is thin. It is mostly single runs on Sonnet on one machine, and the comparison baseline had Claude Code's own auto memory switched off. I'd treat it as a trial, not a proven win.

## What would have to change for your answer to be yes?

Mostly the evidence, not the code:

- **A fair baseline.** Run every scenario against stock Claude Code with auto memory on, a hand-written `CLAUDE.md` and permission deny rules. Today only P1 and P5 were run with the plugin off, and auto memory was disabled throughout, so I can't tell how much of the gap the built-ins already close.
- **Pass rates instead of single passes.** Only P2 and P5 ran three times on the final code; the docs themselves say one pass has hidden holes before. I'd want every scenario repeated enough to give a rate, and the `P4_RUNS=3` token comparison actually run (single runs ranged from +0.4% to -17.2%).
- **Realistic conditions.** That means a large repo, a full user profile with other plugins and skills loaded, a shared space over a real network remote, and more than one model and OS. All numbers so far come from a 30-file project, Sonnet, macOS and `file://` remotes.
- **Being on the current version.** The proof is for 0.2.3, while the repo is at 0.2.6 with five bug fixes since.

If those held up, I'd say yes for multi-repo or team work. For one person in one repo, it would take a showing that the self-ending holds and command blocks beat a deny rule plus a `CLAUDE.md` line often enough to justify a hook on every edit and shell command. I suspect that case is narrow.
