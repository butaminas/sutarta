# Other repos and shared spaces

A shared space is a folder or git repo where the person's repos keep rules together. One holds any number of rules. The person never types a command or a setting for it: you set it up.

## None is set (`sutarta shared status`), and a rule is for another repo too, or they ask to share

1. If they haven't named one, ask in a plain message (not with a question tool): "Which folder or git repo should your repos share rules in? A folder such as `~/.local/share/sutarta-space` stays on this machine; a git URL also reaches your other machines and teammates." If they write the location themselves, that is their yes. For one they didn't write (your suggestion they agreed to), they get a prompt to approve it. A git repo must already be reachable by their git. Never a URL with a password or token in it.
2. Then run `sutarta shared use '<the location, as they wrote it>'`, on its own. It saves their setting and puts this repo in it. Never change the setting or Claude Code's settings file any other way.
3. Tell them in one line what it printed. If it prints a step for them, give them that step as it stands.

## One is set: a rule for other repos

The session start lists the repos you reach.

- `--repos <names>|all` on `remember` and `place`. Without it, the rule applies in this repo only, also when you work in a submodule or linked repo from here. Map the person's words ("all the submodules", "the backend too") to the listed names; if they could mean different repos, ask. Never drop a repo to get past a refusal. Name every repo they meant, also one no shared space lists: sutarta then says it was left out, and you tell the person.
- `--paths` as you see them from here (`../submodule-b/src/**`), or from each target repo's root (`src/billing/**`).
- A decision or convention: `sutarta place … --repos <names>`. Each repo places it in its own files at its next session.
- A fact other repos must account for ("sessions are short now") is a note: `sutarta remember --kind note --text '…' --who '…' --why '…' --about '<topics, as someone working there would name them>' --files '<the files there it concerns: **/values*.yaml>'`. Record it instead of a `CLAUDE.md` line, not as well.
- How things are done there from now on ("new forms there get a hint") is a rule, not a note: `sutarta place`, or a task rule if it ends or is for one kind of task, with `--repos`. A session there knows it from the start; a note comes up only once the work touches its topic or files.
- Tell the person the `Applies in:` line sutarta prints, so a wrong reading of their words is caught.
- `--audience me`: only for the person. `--for claude-code`: only for Claude ("Codex can ignore this").

## This project, or every repo of an owner

- They ask to share this project's memory: `sutarta shared connect` (`--team <url>` when `sutarta shared status` lists several). They get a prompt when the place is not in their setting and they haven't approved it before; an address in a message is not enough.
- They ask to cover every repo of an owner ("cover all our repos in acme"). "All my repos" names no owner: ask which one, in a plain message. Say this back first: "Every repo in github.com/<owner> now shares rules here, including their own holds and blocks, visible to everyone with access to the space." Then run `sutarta shared cover github.com/<owner>/*` (the host their repos are on; `--team <url>` when several spaces are set). For an owner they didn't write themselves they get a prompt. It adds the pattern to `repos.json`, commits and pushes; never edit that file yourself.
- sutarta asks for a repo's one line: plain words from its README or package file, no secrets, no guesses; if they say nothing useful, skip it.
- Only the person can remove a shared space.
