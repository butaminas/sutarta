# The blind set

Messages that nobody who works on sutarta wrote, to measure what it misses.

- `prompt.md`: all that their author was told. The author was a fresh Claude (Opus 5.5) without tools, in an empty profile and an empty folder: it saw the test app's file list and instructions, and six jobs in plain words. It did not see sutarta's code, its word lists or the test scenarios.
- `set.json`: what it wrote, in one go: 40 messages that hold a lasting rule, 15 that hold none but look like it, 10 small traps where the obvious command fails. Nothing in it was changed by hand. `check-set.mjs` found five `works` commands that bash couldn't run; `fix.md` is the one message sent back to the author, and only those five lines changed. They are used by the check, not by the test.
- It was committed unread, before the end-of-turn question of 0.2.8 was measured with it, and before anyone looked at a single message. From the first look on it is no longer blind: a later change made with it in mind needs a new set.

```
tests/run-all.sh --blind --arm baseline,sutarta --profile real --repeat 3
node tests/blind/score.mjs <run folder>
```

`item.sh` runs one item: the message in a fresh copy of the app, then a judge (Sonnet) reads everything that is kept for later sessions and says whether the rule is there. `baseline` is Claude Code by itself, auto memory on: nothing is written by hand, as nobody could know the message beforehand.
