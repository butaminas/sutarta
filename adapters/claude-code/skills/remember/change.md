# Replace, never add

- **A line in `CLAUDE.md` or another rule file** on the same topic: change that line. One rule, one line, one place. The person reverses it: the old line goes, don't keep both and don't mark the old one. A line with no `— <who>, <date>` ending was written by a person: never add one to it, and change its words only when the new rule changes them.
- **A rule sutarta keeps** (a hold, task, moment, block or note): the same `sutarta remember …` with `--replaces <id>` and, in `--text`, the whole rule as it holds now. The old one ends in the same step; never `sutarta end` first. Several that say one thing become one with `--replaces <id>,<id>`. If the new rule would do less than the old one (cover less, end sooner), or a task rule or note says something else, the person gets a prompt that shows both.
- **It is repeated as it stands:** change nothing.
- **It ends:** `sutarta end <id> --why '…'` when the person lifts a hold or drops a rule (`sutarta list` shows the ids; one of another repo ends from here too). Run it on its own, written out plainly: they get a prompt to approve it. If they decline, the rule stays; don't try another way.
- Don't copy a rule to a second place (another file, your own memory, a code comment).
