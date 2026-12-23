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

## 0.3.2: where the work is

0.3.1 changed only the wording of the end-of-turn question. Nothing below is released.

- **Branch `release-0.3.1`** is where 0.3.2 starts. It includes `release-0.3.1-small` and adds, among
  other things, the `shared_delivery` setting (off by default), holds that end on a git tag, rules limited
  to the files a change touches (`--files`), wider secret filtering, and rule identity by space and file.
  Its own docs/roadmap.md lists its open findings: a pending convention is announced once per session, not
  once per repo; with `shared_delivery` off, two spaces with one id show and enforce one rule; with it on,
  the check whether a kept rule is already written in the files needs a failing test and a fix.
- **Branch `release-0.3.1-small`** is the smaller set: approval prompts for sensitive changes, fixes to the
  end-of-turn asks and records, more places secrets are read from, and rule id handling. All of it is also
  in `release-0.3.1`.

Both branches also carry versions of what is listed under the two headings below. The findings there
were made on the 0.3.1 builds; check each on the branch before it ships.

## Known: stats turned off during a background check

In 0.3.0 and 0.3.1: turning usage stats off while the background check is still answering can bring
the stats file back. `release-0.3.1` has the fix.

## 0.3.2: fewer and better end-of-turn asks

Built for 0.3.1, then taken out: release review found each could lose an ask, or words, that 0.3.0 kept.
The code is at commit b565d6d. Each comes back only with its finding as a case in tests/lib/corpus.mjs.

- **Muting** a remark skipped twice, or skipped as already recorded. Found: a two-space indentation rule
  muted the identical four-space one, because whitespace was collapsed before hashing.
- **Complaint filter** for `--why` ("I've asked for this already"). Found: `HTTP 409: Repeated request`
  was cut to `HTTP 409`.
- **Two-skip quieting.** Found: an interrupted draft with clear rule wording ("Always sign release tags")
  was never asked.
- **Quiet turns:** no ask after a task brief that changed nothing, and a line in the judge's prompt about
  instructions for the work at hand. Found: "Always use read-only mode for production queries" went
  unasked when the judge gave no answer.
- **Per-trigger counts** in `sutarta stats`. Found, with them in: a placed line left unwritten and then
  skipped was counted as both saved and skipped.
- **Intent matching** for "a different command worked". Found: `pytest`, then `uv run pytest`, asked no
  lesson. Still in 0.3.0 and 0.3.1: `docker compose build` fails, `ps` works, and a lesson is asked about.

### Ask heuristics: open findings

File and line numbers are those of b565d6d.

1. `core/remarks.js:39`: with the `.env` values `billing` and `shipping`, muting "Never deploy billing on
   Fridays" also mutes "Never deploy shipping on Fridays", because the mute hash is taken of the redacted
   text.
2. `core/heard.js:25,44`: an escalation rule with `--why 'The user asked twice'` loses its reason to the
   complaint filter, although that is the reason for the rule.
3. `core/session.js:1123-1127`: after two skips, when an interrupted "Prices must be in cents." is
   repeated and the judge answers LESSON, the draft is marked as asked although no question was put.
4. `core/remarks.js:61-66`: the reply "Not saved: I could not verify whether it was already recorded"
   mutes "Always sign release tags." on the first skip.
5. `core/session.js:1090,1147`: after `place`, with the line left unwritten and the reply "The file is
   read-only.", the report counts the ask as saved.
6. `core/learn.js:77-78`: a failed `pytest` (exit 1) followed by a successful
   `uv run --python 3.12 pytest` asks about no lesson.

## 0.3.2: also taken out of 0.3.1

The code is at commit 36b045a. Each comes back only with its findings as cases in the tests.

- **Restart notice** when the plugin's version changed during a session (`/reload-plugins`). Found: with a
  `.env` value equal to the version, the notice repeated, because the stored version was redacted.
- **"Saved" after the question** counting only a saved rule, with "handled without a new rule" beside it.
  Found: with `DB_PASSWORD=saved`, the new session key made the session write fail and an ask was lost.
- **No lesson after a failed read-only probe.** Found: a redirect written against its word
  (`realpath src>build/path.txt`) was read as a probe, and so was a project's own `./tools/realpath`; both
  lost a lesson.
- **Redaction of the plugin's own state** limited to free text, so that a `.env` value cannot break a
  session record. Found: with `DB_PASSWORD=billing`, JSON keys in the session record kept the value; a
  hold in one shared space not yet accepted suppressed a note with the same id in another; a shared
  space's name was stored unredacted.

## Approval prompts: not covered yet

The prompt covers the `sutarta` commands in `core/approval.js`. Two other ways to take a protection away
don't ask:

- **Deleting sutarta's files directly** with `find`, a glob or a script. The check on the data folder and
  shared spaces reads the paths a command names, not what it reaches.
- **Disabling or uninstalling the plugin** (`claude plugin disable`, `claude plugin uninstall`). Uninstalling
  deletes the data folder too.

One command is refused although it runs nothing: a shell that only checks syntax, given text that names one
of these commands. The check goes by the shell's name, not by its options.

A command of this kind that is commented out inside `bash -c '…'` is refused as well, although it wouldn't run.

## Known: a skip reason can go when the list is full

With a full list of remembered remarks, repeating a skipped one can drop its old reason.

## Known: two answers the save-or-skip question misreads

- After an interrupted remark, a next message such as "OK, end the billing hold first" followed by a
  successful `sutarta end` drops the unsaved remark, so it isn't asked about. Nothing saved is lost.
- "Yes, save it in `CLAUDE.md`." with backticks isn't recognised as an answer that brings the remark back
  when the background check is off.

## Known: three ways past the shell checks

All three are in 0.3.2 too. The checks read a command line without running it, and stop someone going
around them by accident, not on purpose.

- **An alias used on the next line.** A command that defines a short name for `sutarta` on one line and
  uses it on the next is not recognised as running `sutarta`, so the check that keeps blocks for the
  person to lift doesn't see it.
- **`env -S`.** A program started through `env` with its whole command line in one quoted argument is
  read as that one argument, so the check on Claude Code's settings file doesn't see what it runs.
- **A zsh block with a clean-up part.** zsh can attach a second block that always runs after the first.
  Next to a plain read of Claude Code's settings file, a change to that file inside such a block is taken
  for part of the read and let through.

Each needs a failing case in the guard tests first, then the reading of the line in core/shell.js or
core/strict.js widened to it.

## Known: slow patterns on very long unbroken text
All 597 patterns in `core/` and `adapters/` were tried with repeated pieces (0.3.5). None takes exponential time any
more. Some take time that grows with the square of the length. It shows only on text no one writes by hand:

- `core/secrets.js`, the name before `=` or `:`: 400 KB of `a-a-a…` or `a.a.a…` without a space takes over a minute
  (40 KB: about a second). A limit on the name's length would change what is found, so it needs its own comparison.
- `core/learn.js`, the exit code line in a command's output: about a second for 20,000 empty lines in a row.
- 0.2 to 0.5 seconds for 20,000 repeats of one character or pair: patterns that trim the end of a text (`\s+$`,
  `[.!?]+$`, `\/+$`), look for a backtick pair (`core/lines.js`, `core/guards.js`), a folder's name (`core/lines.js`),
  or a write to an instruction file (`adapters/claude-code/knowledge.js`).

## Known: a removed key can leave no copy

When Claude moves a labelled key out of a scratch file and sutarta removes it at the destination, the scratch file
may already be gone, so no copy is left. The removal message should tell Claude to say so before it deletes the
source. 0.3.5 does the same.

## Known: a second note about random strings

Claude is meant to get one note a turn about random-looking strings. When the host gives no turn id, two such
strings in one turn can bring two notes.

## Known: secrets whose label is not read
A random string that a label calls a secret is removed at once. In these the label is there but isn't read, so the
string stays and Claude is told to judge it:

- **A list of names and values where the value comes first:** `- value: …` with `name: API_TOKEN` on the line below it.
- **A Kubernetes secret:** the values under `data:` in a file with `kind: Secret`.
- **A heading that comes later:** the string is written first and a heading such as "API keys" is put above it in a
  later edit. Only added lines are checked.
- **`curl -u admin:…`:** a password after a user's name in an option that doesn't say it is one.
- **"PAT …":** the short name for a personal access token.
- **`user/pass: bob …`:** a user's name between the label and the password, when the label's word is an ordinary one.
- **`DB_PASS …`:** a name ending in such a word, with no sign between it and the value.
- **`_auth` options:** an option whose name starts with an underscore.
- **A session cookie** in the header of a `curl` command.
- **A heading "Auth":** ordinary words count in a label, not in a heading.
- **A list introduced without a colon:** "Our API keys" on the line above a list.
- **Long tables:** a column's name isn't found for a row more than 200 lines below it.
