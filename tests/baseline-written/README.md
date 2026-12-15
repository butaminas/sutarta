# A baseline we didn't write

`tests/baseline/` is what we think a careful person writes by hand. This folder is the same thing written
by someone else: a fresh Claude Sonnet in an empty profile, with no tools, that was given only
[prompt.md](prompt.md) (how Claude Code's instruction files and deny rules work, from its documentation)
and [situations.md](situations.md) (the project and each moment the person says something, in plain
words). It never saw sutarta, the scenarios or their checks. Its answer is [answer.md](answer.md),
verbatim; the files under `<scenario>/<step>/project/` are that answer put in place, each step holding
everything written up to it, as in `tests/baseline/`. Nothing was edited by hand.

It covers the three single-repo scenarios where sutarta leads: 02 and 02b (an instruction that goes out
of date) and 03 (a folder rule, which Claude also has to follow when it changes files through the shell).

    tests/run-all.sh --arm written,baseline,sutarta --only 02,02b,03 --profile real --repeat 5
