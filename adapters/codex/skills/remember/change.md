# Replace, never add

- **A line in `AGENTS.md` or another rule file** on the same topic: change that line. One rule, one line, one place. The person reverses it: the old line goes, don't keep both and don't mark the old one. A line with no `— <who>, <date>` ending was written by a person: never add one to it, and change its words only when the new rule changes them.
- **A rule sutarta keeps** (a hold, task, moment, block or note): the same `sutarta remember …` with `--replaces <id>` and, in `--text`, the whole rule as it holds now. The old one ends in the same step; never `sutarta end` first. Several that say one thing become one with `--replaces <id>,<id>`. If the new rule would do less than the old one (cover less, end sooner), or a task rule or note says something else, sutarta refuses and prints the command for the person.
- **It is repeated as it stands:** change nothing.
- **It ends:** ending a rule is the person's. `sutarta end <id> --why '…'` (`sutarta list` shows the ids; one of another repo ends from here too) prints the whole command for their own terminal: give it to them as printed, and leave it at that.
- Don't copy a rule to a second place (another file, your own memory, a code comment).
