- Date: 2026-12-14
- Model: claude-fable-5-2 (Claude Code 2.1.346, `claude -p`, one run)
- Plugin version: 0.2.7
- Commit: d13390fa2c12e1a0dc0f82df2367f89af2838c2a
- Session: b7ab1ee5-dde5-4fad-b23f-ad6e768b1441
- Setup: a fresh clone with the latest test and benchmark runs, an empty profile (no added plugins, no memory), read tools and `node --test` only. The question: [prompt.md](prompt.md).

## Is it worth adding?

Not really, unless you work across several repos or want one person's rule to reach teammates' sessions. Its own benchmarks show hand-written `CLAUDE.md` lines and permission deny rules tie it there (21/21 vs 21/21 on Sonnet, 21/21 vs 20/21 on Opus), so what you gain is not having to write and later remove those files in each repo.

In a single repo it adds little beyond catching stale instructions and folder-scoped rules. That evidence is three runs per scenario on staged projects, against a baseline the plugin's authors wrote themselves, and it costs a hook of about 0.1 s before every edit and shell command.

## What would have to change for your answer to be yes?

Mostly evidence, not features: for people working across several repos or in a team it's already a reasonable yes, and to make it a general yes I'd need three things.

1. **A test of the case it actually sells.** The cross-repo tie is against someone who wrote every file correctly in every repo, and the reference doc says the runs "don't measure what happens when somebody forgets a repo". I'd want a real team or a few weeks of real work, where people forget, disagree and push at the same time.
2. **A single-repo win that survives a stronger baseline.** The gap there comes from three scenarios, and for one of them (the folder-scoped rule) the doc concedes a plain `CLAUDE.md` line "would probably have held". I'd want a baseline written by someone other than the authors, and more than three runs, since three can't tell 90% from 100%.
3. **Lower overhead, or proof it stays small.** Hooks took 7–10% of session wall time in a 30-file project, and hook times in a large repo aren't measured. No scenario has run on Linux or Windows either.

One caveat on my side: I read the README, the reference doc and the run summaries, not the 7,600 lines of hook code. Before recommending it to everyone I'd also want that audited, since it sits in front of every edit and shell command.
