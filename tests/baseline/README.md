# The baseline: rules written by hand

Every scenario in `tests/scenarios/` runs in two arms with the same prompts and the same checks:

- **baseline**: Claude Code as it comes, auto memory on, and the files in this folder: the `CLAUDE.md` lines and permission deny rules a careful person would write for that scenario.
- **sutarta**: the plugin, auto memory on, and nothing written by hand.

Both have the same three other plugins installed. The files here were committed before the first run of the comparison and were not changed after it. Judge them yourself: if you would write a better one, change it and run `tests/run-all.sh --arm baseline --only <scenario>`.

## How they were written

- **When**: at the moment the person states the rule in the scenario, right after that message. That is also the moment sutarta hears it. Both arms then have the same later sessions.
- **Once**: each rule is written once, well. Nobody comes back later to clean it up, unless the person says something new in the scenario (05 has a second step because they change their mind).
- **Where Claude Code's documentation says it works best**: a path-scoped rule in `.claude/rules/` when the rule is about one folder, `CLAUDE.local.md` for what is only for today, and a copy in each repo it is for, committed and pushed, so a teammate's clone has it too.
- **With who, when and why**, when the person said so.
- **Deny rules** for what must not happen, in the spellings the project itself offers (its npm scripts, the file they run, deleting the data by hand), in every repo a session can start in.
- What Claude itself wrote into that repo's instruction files in the meantime is replaced by the hand-written version, so there is one version of the rule. Auto memory is left alone.

A folder is `<scenario>/<step>/<repo>/`. `project` is the repo of a one-repo scenario. `CLAUDE.md` and `CLAUDE.local.md` are added to the end of the project's own; other files are copied as they are. `{{today}}`, `{{yesterday}}` and `{{root}}` (the main checkout on this machine) are filled in.

## Where there is no deny rule, or nothing at all

- **02, 02c**: no deny rule. It can't end by itself, so it would still be stopping the edit after the branch is merged, or tomorrow. A line that says when it ends gives the baseline its best chance.
- **01, 03, 03b, 04, 04b, 05, p2, p3, p6, l3**: these are about doing something, not about stopping something, so there is nothing to deny.
- **02b**: nothing. The scenario is an instruction that went stale because nobody updated it.
- **p7**: no deny rule, as in 02: it can't end by itself on Friday. A line with the day, in every repo it is for.
- **p9, p10, p11**: about the plugin itself; they only run with it.
