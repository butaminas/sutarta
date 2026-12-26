# A lesson from a failed command

Record it only if the next session would hit the same failure because of how this project works. A fix that sits in the code or a script (`npm test` sets it, the guard prints it) is not a record: the next session runs the command itself and hits the failure. Not a typing mistake, a one-off, or a failure you removed by changing the code so it no longer happens.

```
sutarta place --kind lesson --failed '<the command that failed>' --text '<the step, and the command it comes before>' --why '<the cause the failure showed>' --where all
```

- `--text` has no condition the next session can't check: "Run `make deps` before `make test`", not "… on a fresh checkout". Otherwise it runs the command first to find out.
- `--why`: nobody said a lesson, so its reason is the cause the failure showed (what the command printed, or what the code does), never a guess. `none` only if it showed no cause. No value from the output.
- `--who` instead of `--failed` only when the person told you the rule.
- Make the edit it prints, exactly as printed.
