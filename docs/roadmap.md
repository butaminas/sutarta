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

## Known: a pending convention is announced once per session, not once per repo

A convention 0.3.0 left pending, reached by a call into another repo, is noted in the session by its
id alone (`core/session.js:1072-1076` at commit `e33b936`). Two repos, or two spaces, with the same
id are told once between them. The behaviour is 0.3.0's and was left as it was.

## Known: two spaces with one id show and enforce one rule (`shared_delivery` off)

As in 0.3.0, a list keeps one rule per id (`core/store.js:498,511` at commit `25cca88`, `sameAs`): a
hold in a second space with the id of one in the first is neither listed nor enforced. Commands that
name the id ask which. On, rules are told apart by what they say.

## Open: whether a kept rule is already written in the files (`shared_delivery` on)

Found in review at commit `25cca88`, `core/shared-rules.js:45,90`: a kept convention
counts as written when one instruction file has its words and that one file is read for all of the
rule's paths (line 45), every path covered by the file's own scope (line 90). Not fixed for 0.3.1:
reproduce it with a failing test first.

## Future: take long-ended rules out of shared spaces

Ended rules stay in a shared space for ever. A first attempt (a setting `ended_days`, default 90, at
least 14, 0 never; a git space records the removal, a folder moves the file to `removed/`) was cut
from 0.3.1 before release: the review found the cases below, and nothing could be 90 days ended yet.
Start from them, with a failing test for each. File and line numbers are those of commit `a4fd80d`.

- **A file is lost for good.** An expired memory that git doesn't track, because an ignore rule
  matches `*.md`, is permanently deleted when staging fails (`core/transports/git.js:259-261`,
  `core/ended.js:61-66`): the result of `git add` was not looked at before the file was removed.
- **A removed block comes back.** When one teammate modified a block while another cleaned it up, the
  merge takes the modified side and the block is in force again (`core/transports/git.js:124-131,158`:
  a missing side ranks below every file).
- **A split rule stays in force.** With parts in spaces A, B and C and C not readable on this machine,
  A and B are removed and C stays active with nothing left to tell it that the rule ended
  (`core/ended.js:47-53`).
- **A setting of the wrong type is accepted.** `ended_days: [1]` is read as 1
  (`adapters/claude-code/host.js:53`, `core/ended.js:20`): only a real positive number may turn
  removal on.

