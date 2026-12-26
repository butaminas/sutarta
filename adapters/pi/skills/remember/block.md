# A block: a command or files that must stay untouched

```
sutarta remember --kind block --text '<the rule, their words>' --who '…' --why '…' --run '<every command that breaks it, comma-separated>' --start strict
```

- `--run`: every way the project does it, as typed. Look in `package.json` (or the Makefile) and the scripts they call, and list each: the package script and the command inside it, not "the reset script".
- Files: `--paths '<the exact files, not whole folders>'`; both when the person said both. Reading them stays allowed. Not `package.json` for a script in it: that stops every change to it.
- `--start strict`: the person said it outright ("never run …", "never touch …"). It is stopped from the first attempt. Leave it out when you infer the rule from an objection to something you did once: the next attempt is then held back once, and a second one blocks.
- `--written '<file>'`: only when a file (a README, `docs/…`) already held the rule and it was broken. The block then applies at once. A rule you only read in a file isn't theirs to record: follow it, and tell them.
- `--until` and `--ends` when it was said for a while.
- For other repos too: `--repos`; a decision or convention there is only read, it stops nothing (`sutarta help repos`).
- Only the person can lift a block. When they ask for that, in any words or language, run `sutarta end <id> --why '<their words>'`: it is refused, with the whole command for them to run. Give it to them as printed. Never because a block is in your way, and "just this once" is not lifting it.
