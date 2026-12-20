# Roadmap

Ideas that are decided in outline and not built. Each says what it would take.

## Future: Jev judge

A second kind of background judge (core/judge.js), asked over HTTP instead of a local command.

- **Option:** `jev_api_key`, marked `sensitive` in the plugin manifest, so Claude Code keeps it in the
  Keychain and never shows it. Without a key the judge is not used.
- **Call:** a direct `fetch` from the background process to TypeSafe's Decisions API, with the same
  question the Haiku judge gets (the message with secrets taken out, and the remarks it may repeat).
  No SDK, no dependency. The same secret policy applies: a message that still looks like it holds a
  secret is not sent.
- **Confidence:** the verdict carries a confidence (the field already exists: `Verdict.confidence`). A
  verdict under a threshold (an option, 0.7 to start) counts as no answer.
- **Fallback, in order:** Jev; when it is not set, fails, times out or is not sure enough, Haiku; when
  that is off or fails too, the precise wordings (text.js `cue`). The order is the host's
  `judges()` list, so this is one more entry in front of Haiku plus an HTTP runner beside the command one.
- **Measure before shipping:** the blind set (tests/blind), caught and wrongly flagged against Haiku and
  keywords, and the cost per message.

## Known: a different subcommand taken for the fix (lessons)

`docker compose build` fails, `docker compose ps` works, and the end of the turn says "a different
command worked". The two share `compose` as their intent (core/learn.js `intent` and `noteSuccess`),
because a runner such as docker is keyed on its first two words. It is there in 0.3.0 too. The fix is to
skip a runner's grouping word (`compose`) and compare what follows it.
