# Other repos and shared spaces

A shared space is a folder or git repo where the person's repos keep rules together, also those they work on with Claude Code. When they ask for one, ask which folder or git repo if they haven't said, and run `sutarta shared use '<it>'`: it is refused, with the command for them to run. After that, `sutarta shared status` shows it.

- `--repos <names>|all` on `remember` and `place`: the rule is for those repos. Without it, for this repo only. If their words could mean different repos, ask. Tell the person the `Applies in:` line sutarta prints.
- `--audience me`: only for the person. `--for codex`: only for Codex.
- A fact other repos must account for ("sessions are short now") is a note: `sutarta remember --kind note --text '…' --who '…' --why '…' --about '<topics>' --files '<the files there it concerns>'`.
- How things are done there from now on ("new forms there get a hint") is a rule, not a note: `sutarta place`, or a task rule if it ends or is for one kind of task, with `--repos`. A session there knows it from the start; a note comes up only once the work touches its topic or files.
