# Changelog

What changed for someone using the plugin. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/): a patch for fixes, a minor version for features.

## [Unreleased]

### Added

- **A skill for an orchestrator that has no sutarta,** such as an assistant in a desktop app that writes to your coding agents. It passes your rules on in your words, with who decided them, why and until when, and keeps its own wishes apart. Attached to each release as `pass-on-rules.zip`; [how to add it](docs/reference.md#an-orchestrator-without-sutarta).
- **One sentence of yours can end several rules.** "Ben is back early, end everything that was waiting for him": the agent finds the rules that wait for him, in this repo, in the others the session works with and in your shared spaces, and you approve them once, with every rule shown in full. All of them end, or none. In Codex and pi you get one command for the whole list.
- `sutarta list --everywhere` shows every rule from all those places, a line each, and `--waiting` only those with an end.
- **"My word in a message is enough", an option, off by default.** With `sutarta trust on`, which only works in your own terminal, a rule ends on what you wrote in the message: no approval prompt, and in Codex and pi no command to copy. It also works through an orchestrator that writes to your agents: a message that Paseo marks as another agent's counts when your words came in unmarked in that agent's own session within the last day, or when you named the agent with `sutarta trust <id>`. What ended this way is named at the next start and in `sutarta list`, and `sutarta restore <id>` takes it back. Read [what it opens](docs/reference.md#my-word-in-a-message-is-enough) before you turn it on.
- `sutarta list` shows, in the repo where a decision for other repos was said, which of them don't have it in their instruction files yet, and which declined it.

### Changed

- **Codex and pi are stable now.** Every story of the test set was followed in three rounds of real sessions on 0.17.0 (57 of 57 in Codex, 58 of 58 in pi; without sutarta 18 of 56 and 12 of 54). [Results](docs/proof/0.17.0.md#codex-and-pi), with what is still known to go wrong.
- **The agent knows what to do when you allow an exception to a rule.** One for a file or a command makes the rule narrower. One that takes judgement ("small fixes are fine") turns a hold, which would still refuse them, into a rule the agent reads before such work.
- The agent is told to say so, in one short line, when a rule changed what it did.

### Fixed

- When a correction takes the place of a shared rule, the question shows that rule without values from your `.env`, and says where the other parts of a split rule are kept. Your approval no longer counts once one of them has changed.
- `sutarta end` with several ids asked you about the first one only and said nothing of the others.
- A block that protects a SQLite database no longer stops a backup of it with `VACUUM INTO` a new file. It only reads the database. Anything that changes the database, or writes the backup over it, stays stopped.
- In Claude Code, a session that is open while the plugin is updated now runs the new `sutarta` command. It kept the old one, which could stop working once Claude Code had removed the old version. This holds for sessions started from this version on.
- A text your agent writes to a file with a quoted heredoc (`<<'EOF'`) is read as text in two more cases: when it mentions `claude plugin configure`, and when the same command then looks at the file, or adds a `.md` or `.txt` file to git. It was refused as if the text were run.
- `sutarta list` shows a memory file you edited by hand as it is now. Until now it could show the old text until the next session started.

## [0.17.0] - 2027-01-01

### Changed

- **Your reason is kept when the agent puts it in other words.** You said "we keep losing them", the agent wrote "they were lost", and sutarta refused it as a reason you never gave; a translated reason too. The agent is now asked once whether it is yours, and the same command again saves it. If you gave no reason, the rule is saved without one, as before. You aren't asked.
- **A reason is why the rule exists, not how you felt about it.** "Very good start, but the headings are a mess again" could be kept word for word as the reason for a rule about headings. The agent is now told to leave praise and annoyance out, and to save the rule without a reason when you gave none.
- **Several rules about one command stop it once.** With two rules before opening a pull request, the command was refused twice, one rule at a time. Now all that aren't met are named together, with everything that has to run first.
- **The background check is a switch now,** "Check my messages for rules in the background", on by default. It was a text field for "haiku" or "off", and left empty it looked as if the check were off.
- **A work order for one task is less often taken for a lasting rule.** The background check is now told that such a message is about its task, however many musts and nevers it has, unless a part of it is meant for later work too.
- The option for rules that never come up says what an empty field means: 20 sessions.
- The agent is told how to keep three things it had no word for: a rule only for you in a project with a shared space, a trial that you want to look at again on a day, and a rule for files in several folders.

### Fixed

- In Claude Code, a rule for a folder was given again right after Claude had read a file there, and several times when commands started together. Now it comes once.
- **What another agent sends into a session through Paseo no longer counts as your words.** Its work orders were checked for lasting rules and brought up again as something you said, and a reason only that agent gave could be saved as yours. This needs a Paseo version that marks such messages. What you write yourself counts as before, also when you quote one of them.
- With many projects on one computer, each shell command and edit took longer: sutarta read a small file per project several times over. It reads them once now.
- `sutarta stats` and `sutarta report` left out the holds that ended in a shared space. They count now, each once.
- **In pi, notes and rules that come up when the agent opens or changes a file reach it as a message of their own, before its next step.** They stood at the end of the file's content, and the agent could take them for part of the file and pass over them.
- A command that only reads a shared space's folder is no longer refused because it throws messages away (`2>/dev/null`, `&>/dev/null`) or joins them (`2>&1`). Writing into that folder stays refused.

## [0.16.2] - 2026-12-27

### Fixed

- **What you say other repos must do from now on is meant to be kept as a rule there, not as a note.** "Whatever is new in the app has to call the new API" could be saved as a note, which comes up only once the work touches its topic, sometimes after the code is written. The agent is now told that a session in that repo knows a rule from its start, and that a note is for facts.

## [0.16.1] - 2026-12-26

### Changed

- **Before you end or replace a rule, you see when it would end by itself:** your words, and the day, branch or tag recorded beside them ("until the audit is done, at the latest 2027-03-08"). The question for a rule of this repo named no end at all.

### Fixed

- **A teammate's rule can't dress up the question that protects it.** Names, dates, files, commands and the text of a rule in a shared space could put line breaks, hidden characters or pages of text into the question before you end, move or replace it, a made-up sentence on a line of its own too. Each is now on one line, cut to a length, and a long list says how many are left out.
- **A shared rule whose file names one person as plain text, not as a list, can be ended:** the question didn't come.
- **"Not yet" without an end stays until you say so.** For "that one can go at some point, but not yet" the agent could record an end you never named, or none. It is now told to write that it lasts until you say so.

## [0.16.0] - 2026-12-26

### Changed

- **Recording a rule costs less.** What the agent reads for it is about half as long as before in Codex and pi, and 70% shorter in Claude Code. What only matters sometimes (blocks in detail, corrections, lessons from a failure, other repos, usage stats) it now reads when needed, with `sutarta help <topic>`.
- **A hold or a block of another repo can be ended from where you work.** The refusal named `sutarta end <id>`, but that found no such rule, even after your yes. The id is now enough for a repo near this one or one the session ran into, and you see which repo it is and the whole rule before you say yes. An id that is in no repo it can reach, or in more than one, ends nothing: the answer names where it looked.
- The agent is told to judge first whether something you said is meant to last, and to open the skill only then. A remark about the moment ("I'm in that file right now") could load it for nothing.

### Fixed

- **"Until 8 January" includes 8 January.** A hold saved with 7 January as its last day was kept like that without a word, and was gone a day early. The agent is now told once and picks. You aren't asked.
- **A block on files is listed when a session starts**, as a hold is; one that only holds back a first try is listed as a reminder. The agent heard of it only when it was stopped, so one that changed such a file in a way sutarta doesn't see never heard of it at all.
- **Asked why a rule holds, the agent is told where to look:** who decided it, when and why. For holds, blocks and rules for a task or moment it often wasn't, and `sutarta list` left out the reason.

## [0.15.0] - 2026-12-26

### Changed

- **A rule the agent only read in a file is no longer recorded as yours without a word.** Asked to reset the database, an agent found "never reset it" in the docs and kept that as a firm block in your name. When it records a block as found in a file, and you brought up neither that file nor your docs, it is now asked once: if you forbade it, stated the rule or objected when it was broken, the same command again saves it; if it only read it there, it follows the rule and doesn't record it. You aren't asked. A block recorded without naming the file is saved as before.
- When a note from another repo comes up, the agent is told to make its change fit the note and to say in one line what it did for it, or why nothing. After saving a note it is told to go on with what your message also calls for.
- Saving a note for every repo of a shared space no longer says that it applies in this repo only.
- **"Leave the old ones as they are for now" is no longer meant to become a hold.** A hold stops every change to its files, new code too. The agent is now told that a hold is for whole files nobody may touch, and that a remark about something in them is a convention: what is there stays, new work goes on.
- **Before a hold is saved, the agent is told what it would stop,** once: how many files, that new code in them is stopped too, and until when. Said of only part of them ("the old messages"), it is to become a convention instead, and you are told in one line that it isn't a hold. When you named the files and said nothing narrower, it is saved at once, as before. You aren't asked.
- "Not right now, I have it open" is heeded in that session and no longer meant to become a hold that nothing ends.
- **When you ask for just what a hold of yours stops, the agent is to ask whether the hold is over,** and to give you the way to end it. Before, it could leave that part out with no more than a word.

### Fixed

- Codex and pi: the command you are given to end a hold of another repo names that repo's folder. It said "in this folder", where sutarta found no such rule.
- pi: reading a file on hold hands over the whole command that ends it, as the refusal does. It named one the agent isn't allowed to run.
- A helper agent that meets a hold is told to report it to the agent that started it. It was told to ask you, which it can't.

## [0.14.1] - 2026-12-26

### Fixed

- **An agent can't pass for you by naming another agent.** In all three, it could end a rule or change a setting that way without asking you.
- **In Codex and pi, the commands sutarta gives you for your own terminal work there.** Removing a shared space was refused, to you as well. For turning on usage stats, and for a shared space that couldn't be saved, you got a command your terminal doesn't know.
- In Codex and pi, an agent could turn on usage stats without you. That is refused now.
- In Claude Code, when sutarta leaves a command to you, it gives the whole command for your terminal there too.
- When an agent goes to another folder first, the command you get names that folder.
- A command from sutarta is refused in a terminal that was opened from inside a coding agent. The refusal now says what helps: a terminal of its own.
- In Claude Code started from inside Codex or pi, a command you type after `!` is refused, as it can't be told from that agent's. Ask Claude to do it, and you get the prompt.

## [0.14.0] - 2026-12-25

### Fixed

- **"Just for today" ends.** A rule saved until a day in words (`today`, `Friday`, `the end of the week`, `31 December`) and without a last day stayed for good. Now it ends after that day. When the words and the last day don't agree, or "until Friday" is said on a Friday, the agent is told once and picks. You aren't asked.
- **In Codex, a rule with a backtick or a `$` in its text can be saved,** such as "Use `member`, not user". In Claude Code, such a rule no longer brings up a permission prompt.
- When a sutarta command can't save from inside Codex's sandbox, the agent is told what helps: to run it on its own, or to give you the command for your own terminal (`shared connect` to a git repo, `shared accept`). It took the error for a fault of the disk.

### Changed

- **What you never said is no longer kept in your name without a word.** When a rule recorded as yours shares no word with anything you said, the agent is told once; it drops the rule, or saves it if you said it in other words. You aren't asked.
- The same for a new rule about a command that one of your blocks stops: "just run it this once" is no rule, and the block stays until you lift it.
- A note whose `--files` are words and no path (`--files 'deploy values'`), or that is for every repo and matches a file in none, is asked about once too. The agent is told which files come nearest. You aren't asked.

## [0.13.0] - 2026-12-25

### Fixed

- **A block on a command in a submodule's folder now stops every way to run it there.** Saved in the main repo with `packages/submodule-c` as its path, it let `npm --prefix packages/submodule-c run reset`, `pnpm --filter`, the script's own path and `git submodule foreach` through. Blocks you saved earlier start working as they are.
- **"Never run the reset script" no longer also stops every change to `package.json`.** Agents are told to name the command or the files, whichever the rule is about.
- **A rule for a task ("one file a commit") also comes up when a here-document stands before `git commit`** in the same command.
- When a rule stops a command that holds both an edit and a `git commit`, the agent is told that the edit didn't happen either. It used to go on as if it had.
- A rule the agent writes into `CLAUDE.md` or `AGENTS.md` with a script (`python3 - <<EOF`) counts as recorded. Before, a later session wrote it again.
- A rule that is still in your instruction file word for word isn't rewritten when the agent records it once more.
- A lesson from a failed command is saved as learned from that failure. It could be saved as if you had said it.
- "All the submodules" for a rule that one of them can't get, since no shared space you can read lists it: the agent is told which one, to tell you.
- The first reply after the install also says that your rule was kept, not only that sutarta is on.
- In Claude Code's settings folder, a `find` that runs `rsync --remove-source-files {} {}.bak` moves the settings away, so you are asked first. It passed as a plain copy.
- In pi, a sutarta command that doesn't exist gets the usage error also when it is run the way sutarta writes it for your terminal. It was refused as "switching off sutarta".
- An option the agent gives empty (`--written ''`) counts as left out.

### Changed

- **A note for files that none of its repos has is no longer saved without a word.** Said for the repo `deploy` with `deploy/**`, where it should be `charts/**`, the agent is told once, and corrects it or saves it for later. You aren't asked.
- A block on `git clean` for submodule folders only no longer stops it in the other submodules: with `packages/submodule-b` blocked, `cd packages/submodule-a && git clean -fd` runs. A block on a script (`npm run reset`) or any other command still stops it in all of them.

## [0.12.0] - 2026-12-25

### Changed

- **Claude can no longer switch sutarta off without asking you.** You get Claude Code's approval prompt before Claude disables or uninstalls sutarta, removes its marketplace, turns it or all hooks off in a settings file, or changes the installed copy. Updating, other plugins and other settings go on without a question. In bypass permissions mode Claude Code doesn't ask about file edits, so there such an edit is refused. What isn't seen: [reference](docs/reference.md#switching-sutarta-off).
- **In Codex, the agent can no longer switch sutarta off.** Removing sutarta or its marketplace, turning off sutarta, all hooks or all plugins, and changing the installed copy are refused, and you get the command for your own terminal. Upgrading, other plugins and other settings go on as before. What isn't seen: [reference](docs/reference.md#codex).

### Fixed

- **A harmless `chmod` of Claude Code's `settings.json` is no longer refused,** such as `chmod 600 ~/.claude/settings.json`. The same goes for pi's settings and the installed copy there. One that takes away your right to read them still counts.
- **In pi, a `find` that skips the `.pi` folder is no longer refused,** such as `find . -not -path './.pi/*' …`.

## [0.11.0] - 2026-12-25

### Fixed

- **Holds and blocks now work on Nuxt, Next.js and SvelteKit pages with brackets in their name.** A hold on `pages/users/[id].vue`, `app/[slug]/page.tsx` or `app/[slug]/**` was saved and stopped nothing, since `[id]` was read as "an i or a d". And with `pages/**` on hold, `rm 'pages/users/[id].vue'` went through. Rules you saved earlier start working as they are. `file[12].js` still means `file1.js` and `file2.js` too.
- **So do those on a path written as `/ui/footer.html`, or as a whole path into the project.** It is read from the project's root. Before, such a rule stopped nothing.
- A day that isn't in the calendar (`2026-02-30`) is refused.
- An agent that makes up a date for something you just said is told how many days ago that is, and to leave the date out.
- In pi, a sutarta command that doesn't exist, run by its whole path, gets the usage error. It was refused as "switching off sutarta".

### Changed

- **A rule that would stop nothing is no longer saved as if it worked.** When a hold, a block or a "before you commit" rule matches no file and no command of the project, your agent is told once what isn't covered and what comes nearest (`ui/footer.html`, `npm run reset`). It corrects the rule, or saves it for later and says that it covers nothing here yet. You aren't asked. Rules for other repos, ignored files and programs from elsewhere are saved as before.
- A hold or block on a path outside the project (`/etc/hosts`, `~/.zshrc`), or on another repo's without naming that repo, is refused with the reason. Before, it was saved and stopped nothing.

## [0.10.1] - 2026-12-25

### Fixed

- **Holds and blocks on files now see shell commands that write there without spelling the file out.** With `src/` on hold, these used to pass: a write through a link in the project or into another worktree of the repo, `git stash -- <file>`, `apply_patch` typed in the shell, `tar`, `unzip`, `scp` and `ditto`, most downloads with `curl` and `wget`, and the content of a folder copied with `rsync`. What an archive holds isn't read, so unpacking one is refused in a folder that is on hold, not when only a file in it is.
- Fewer false alarms from holds: `cp -r lib/. src/`, `cp lib/* src/`, `git mv a.txt src/` and `git stash -- src` are refused only when they change a file on hold, and `rsync -n` never is.
- **Your holds and blocks no longer stop working without a word when the folder that keeps them loses its permissions** (say after `chmod 600` on it). They go on as they were last read, and you are told. A rule saved or ended since then isn't known, nor one with a secret in it, and the notice says so.
- **A saved change could be lost after a session was killed while it was saving:** when several others came next at the same moment, two of them could write at once. Now only one does.
- After such a kill, the next session starts at once. It used to wait for several seconds.
- Once a rule's file can be read again, sutarta stops saying that it can't, also when you only gave back its permissions.

## [0.10.0] - 2026-12-25

### Added

- **An extension for pi, not yet tried with a real model.** Install it with `pi install git:github.com/butaminas/sutarta@v0.10.0`. Holds and blocks stop shell commands, edits and writes there, rules go into the file pi reads, and a project's rules are shared with Claude Code and Codex. What needs your approval you run in your own terminal. What it can't stop in pi: [README](README.md#pi).
- **A rule can end when a git tag appears**: "leave the docs alone until 1.4 is tagged". That goes for a hold, a block, a task or moment rule and a note, also in a shared space. It ends once your local git has a tag of exactly that name; Claude sees the newest ones when it saves the rule, to get the name right.
- When a merge or a tag ends a hold or a block, sutarta tells you itself, once. Before, only Claude heard of it, and of a block nobody did. When a shared rule ends, that goes for the first machine that sees it; on the others you hear of it only from Claude, when it edits what a hold covered.
- When the branch a rule waits for is deleted and no merge of it is seen, the agent asks you, once, whether the rule is over (it may have been squash-merged). It holds until you answer.

### Fixed

- A hold or a block on `src/footer.js` now also stops a change to `SRC/Footer.js` where the disk takes the two for one file, as macOS and Windows do by default. The same goes for the project folder's own spelling and for é written as one character or two, in Claude Code, Codex and pi: edits, shell commands, reads, `sutarta check --staged`, `sutarta why`, rules for a folder, shared spaces and `--replaces`. Where the disk keeps two files that differ only in case, a rule on one still leaves the other alone.
- When sutarta can't read its rules (the data folder or a shared space is closed to you, a file is in its place, a rule's file is damaged), you are told so at the session start and in `sutarta status`: why, what it means for your holds and blocks, and what you can do. The agent is told too. Before, it looked as if there were no rules. A damaged rule, or a closed folder of rules, keeps holding as it was last read.

## [0.9.2] - 2026-12-25

### Changed

- An adapter for another agent CLI says in its `folders.js` where that CLI keeps sutarta's data, so that the agents beside it leave it alone ([docs/adapters.md](docs/adapters.md)). Nothing changes in Claude Code or Codex.

### Fixed

- In Claude Code, a shell command that copies `~/.claude/settings.json` somewhere else, saves part of it to another file or only mentions it in a text is no longer refused. One that changes it, or where that can't be told, still is.
- Copying sutarta's data folder somewhere else is let through only as a plain copy. Since 0.9.1, an agent could have the copy write a log into the folder (`rsync --log-file`), or make a "copy" that is a second name for the same files (`cp -al`). `tar` can't write its lists there either.

## [0.9.1] - 2026-12-25

### Fixed

- When Claude Code and Codex begin to share a project's rules and several of them are about the same thing, each is brought up once, not twice with different advice.
- Copying sutarta's data folder somewhere else, as a backup, is no longer refused.
- An agent could delete it with `tar --remove-files` or `find … -delete`. Now that is refused, as `rm` is.

## [0.9.0] - 2026-12-25

### Added

- **Claude Code and Codex in one project: a rule you say in one holds in the other.** With sutarta in both, there is nothing to set up. Once each has been used in a project, its holds, blocks, task and moment rules and notes are shared, on your machine only, and each tells you once which rules came from the other. Rules from before come along; the originals stay where they were. "Only for Claude" and "only for Codex" still keep a rule in one. [How it works](docs/reference.md#claude-code-and-codex-in-one-project)
  - Update both. With an older version in one, nothing is shared. If you go back to an older one later, in either, it doesn't know the holds and blocks said after sharing began, and tells you so.
  - Two profiles of one tool, such as work and personal, are not mixed.
  - A shared space you saved in one is used in the other too.
- Each of the two is given the recorded rules in instruction files that it doesn't load: Codex those in `CLAUDE.md` and `.claude/rules/`, Claude Code those in an `AGENTS.md` that `CLAUDE.md` doesn't import. Claude offers once to connect the two files.

### Changed

- When Claude Code reads your `AGENTS.md` (imported in `CLAUDE.md`, linked, or without a `CLAUDE.md`), new project rules go there, where other agents read them too. An earlier version of a rule is replaced in the file it stands in.
- A shared folder inside the project that only an environment variable names, as a cloned repo's settings can do, is no longer used until you name it yourself. You are told once. Before, its rules applied without a word.
- What Claude Code's `settings.json` says about sutarta (its saved options, `SUTARTA_` variables) is changed by you, not by the agent, from either tool. The rest of that file it can edit.
- For a shared folder, sutarta now suggests `~/.local/share/sutarta-space` instead of a folder in plain sight in your home folder. One you have stays where it is.

### Fixed

- When a newer version wrote a project's memory, `sutarta remember` said "Recorded" and kept nothing. Now it says that nothing was saved, and why. The same for `sutarta end`, which said "Ended" while the rule stayed.
- In Codex, a rule wasn't saved when the agent called sutarta by its full path ("Operation not permitted"). Now it is.

## [0.8.0] - 2026-12-24

### Added

- **Correct a rule, and the new one takes its place in one step.** Before, Claude had to end the old rule, which you approved, and save a new one; otherwise both stayed and came up together. Now the old one ends as "replaced by" the new one, and you are asked only when something would be lost: the new rule covers less, may end sooner, is of another kind or no longer reaches everyone it did. A task rule or a note that says something else is asked about too, since its text is all there is of it. The prompt shows the old rule and the new one. When only the wording of a hold, a block or a "run this first" rule changes, you aren't asked, and Claude tells you what it says now.
- **Claude sees what is kept already.** When it saves a rule about the same topic, file, command or task as one there is, it is shown that one first, once, and decides whether the new rule replaces it or stands beside it. You aren't asked.
- **Doubles are found.** When two people saved a rule about the same thing, or an earlier version kept both, the next session shows them to Claude once, and it makes them one if they say the same.

### Fixed

- **Saying the same rule again kept it twice**, and both came up each time. Now one is kept.
- **A full disk, or a folder sutarta can't write to, made its commands print a stack trace.** Now they say in one sentence what is wrong.

## [0.7.0] - 2026-12-24

### Added

- **Blocks and notes can end by themselves**, on a day or when a branch is merged, as holds, task rules and moment rules do: "for six months", "until the release branch is merged". `sutarta list` shows the end. To lift a block before its end you still approve it.

### Fixed

- **An end said for a block or a note was lost without a word.** Claude was told that the rule was saved, and the rule stayed for good. If you gave a block or a note an end before this version, look at `sutarta list`: it has none, so say it again. Teammates need this version too: an older one keeps a rule in force past its end, until a session on this version marks it as ended.
- **A text of more than 600 characters was cut, and Claude was told all was well.** Now it is refused, with its length and the limit, and Claude says it shorter. A rule cut by an earlier version ends with "…" in `sutarta list`.
- **Whatever can't be kept as it was given is refused, with the reason, and nothing is saved.** Before, these were dropped: an option the kind of rule doesn't use, an end for a decision or convention, words outside the quotes, the first of an option given twice, a `--written` file that doesn't exist, `--audience shared` without a shared space. A line break no longer hides the rest of a text, and a comma inside quotes no longer splits a blocked command in two.
- The list at the start of a session says when a rule goes on past the 200 characters it shows.
- `sutarta list` no longer shows a rule as in force after its end when no session has started since.

## [0.6.0] - 2026-12-24

### Changed

- **Claude is no longer sent back at the end of a turn to save or skip what you said, and you no longer see "Stop hook says" or "Not saved: …".** Something you said that may be meant to last and wasn't saved is kept as a draft on this machine, and Claude gets it once more, out of your sight, with your next message, or in the next session in the project if you close this one. If it should last, Claude saves it; if not, it says nothing. `sutarta list` still shows what was left. In Codex too.
- A lesson from a failed command is brought up right after the command that worked, not at the end of the turn.
- The setting for this is now called "Remind Claude of rules it didn't record". What you chose stays: off means nothing is brought up again and no background check runs.
- `sutarta stats` and `sutarta report` count drafts brought up again and drafts not saved, in place of the decisions asked, saved, skipped and waved off.

### Fixed

- With a background check command of your own (`SUTARTA_JUDGE`), an answer given before the command had read the whole question was sometimes thrown away. Now it counts.

## [0.5.0] - 2026-12-24

### Added

- **Codex, as an experiment.** Sutarta can be installed in OpenAI's Codex: rules go into `AGENTS.md`, holds and blocks stop commands and patches, failed commands leave lessons, and a shared space works from both. You approve its hooks when you install it and after each update. Ending a rule or choosing a shared space is a command you run in your own terminal there. It has been tried in 18 short sessions with Codex 0.179; what worked, what didn't and what is untried is in the [README](README.md#codex-experimental).

### Fixed

All of these concern Claude Code, whether or not you use Codex.

- **A block on a script covers the script, in every usual way to start it. In Claude Code too.** "Never run `scripts/reset.sh`" was refused as too broad, or, saved as `sh scripts/reset.sh`, let `./scripts/reset.sh`, `bash scripts/reset.sh` and `source scripts/reset.sh` through. Now all of these are stopped, also from another folder, in a git worktree, through a symlink, or with a variable in the path (`"$ROOT"/scripts/reset.sh`). Blocks you already have work this way from the next session; you don't need to change them.
  - A block on `npm run dev` also covers the script it runs, when that is a single command.
  - Not stopped: another script of the same name in another folder, tools of that name in `node_modules` and `vendor`, and `bash -n`, which only checks the syntax.
  - Still not seen: a script fed to a shell (`cat x.sh | sh`, `sh < x.sh`), a copy of it, one that another script, a makefile, `find -exec` or `ssh` starts, and one whose whole name is in a variable or a glob.
- **The line sutarta gives you for a pre-commit hook of your own now really checks. If you use Claude Code and added that line, replace it.** It didn't say where your rules are kept, so from a terminal the check found none and let every commit through. Ask Claude to run `sutarta hook install` again and put the new line in place of the old one. A hook that sutarta installed itself was never affected.
- **Looking at a repo no longer runs programs that its git config names.** Git can start a program of the repo's choosing when it is asked for the status or a diff (`core.fsmonitor`, clean filters, hooks, diff and signature programs), and sutarta asks git from its hooks, which can run outside an agent's sandbox. None of these run for sutarta now. With git-lfs, a held file that was touched but not changed can count as changed, so `git stash` or `git checkout .` may be stopped once more than needed.
- **In a shared space, a rule that another agent keeps for itself only is out of Claude's reach.** Claude was never told such a rule, but could still name it by its id: the prompt showed its text, and a yes ended it for the other agent. Now it isn't found. A rule you kept for another agent from Claude Code (`--for codex`) can still be ended there.
- Claude Code started from another agent's shell keeps its own rules, session and shared space, instead of taking over those of the agent around it.

## [0.4.0] - 2026-12-24

### Changed

- **You can ask for a block to be lifted in any language and any words.** Claude judges whether you asked, and the prompt with the block's text decides: without your yes it stays. In a headless session, where nobody can answer, Claude is still refused.
- **A rule ends on the day or branch Claude gives, and sutarta checks only that it is a real one.** You can say when in any language. "After the demo, not on Friday" used to end on Friday; now it stays until you end it. Rules you already have keep the end they had.
- **Claude now decides which of your messages a task rule or a hold is about.** Each session starts with a list of them, one line each, with who set it; with many rules, a task rule that nothing else would bring up is still there by its name, and the list says how many rules it leaves out (`sutarta list --task '<name>'` shows one). The list takes about 180 tokens for 5 rules and never more than about 2,200. Before, sutarta looked for the rule's English words in your message and missed other wordings and languages. A hold still stops the edit itself, and a rule with a command is still brought up when that command is about to run, now also when Claude knew the rule.
- **A rule is no longer refused for a word such as "temporary", "until" or "every release".** Claude judges whether a rule is lasting, ends, or is for one task or moment. A task or moment rule kept without an end now says so.
- **Sharing rules with a place you didn't name yourself now brings the approval prompt.** It names the folder, git repo or owner and who can read the rules there. Before, Claude was refused, or an English "yes" or "share" in your last message was enough to send this project's rules to a git space. A place you wrote in your own message still needs no prompt when you set it up. In a headless session it is refused.
- **Joining a shared space that comes from an environment variable or a repo's settings asks you first.** A repo you cloned can set one, so it is not taken as your choice. When Claude is about to share your rules there (`sutarta shared connect`, `accept` or `cover`), the prompt shows its address and who can read it, once per space. A space in your own setting, or one you approved before, isn't asked about again. Before, writing the address in a message was enough, and `cover` didn't name the space at all. For `accept` the prompt says that your yes covers every project the space lists.

### Removed

- sutarta no longer reads a command's output for words such as "has been removed" to point Claude at the line that recommends it: Claude reads that output itself. An instruction that no longer matches the code is still reported when a session starts.
- A line Claude writes into an instruction file is no longer held back once because it names a folder or has no name and date, your message is no longer compared by its words with the lines recorded earlier, and a note's topics are no longer refused as too common. Claude judges these. A second version of a rule is still held back once.
- Usage stats no longer count messages such as "I told you".

### Fixed

- A shared space address that can't be read as a plain one (such as `host:a@b/rules.git`) is refused with the reason, unless it is in the setting you saved or you said yes to it before.
- `sutarta list --task` also finds a rule by the name the session start gives it for another repo (`in api, cutting a release`), and says so when no task rule matches.
- An `awk` command with an `END` part and a `$`, in a folder with "sutarta" in its path, was refused as if it could lift a block.

## [0.3.9] - 2026-12-23

### Fixed

- Correcting a rule in an instruction file no longer gets refused once as a second version of the same rule. That happened even with the exact edit `sutarta place` had given Claude. A near-copy added next to the old line is still held back once.
- **A message that seems to ask for a block to be lifted no longer lets Claude end it without your approval.** After such a message, a form of the command could skip the approval prompt. The message now only lets Claude bring up the prompt, and you decide there.

## [0.3.8] - 2026-12-23

### Changed

- **sutarta now stops by itself only the secrets it can be sure of, and Claude judges everything else.** Sure means a value from your `.env` files, a key in the full format its service publishes, a private key, and the password in a URL (not a placeholder, not a local address). A random string, and a value that only stands next to a word like "password" or "API key", is no longer refused or replaced with `[removed]` in your files. Claude gets one short note with the file and line: it says nothing about a harmless one, and takes a real one out or asks you. **Claude can be wrong, and then a secret stays in the file without a word to you: look at the diff before you commit.**
- A rule whose text may hold a secret is no longer refused for good. Claude is asked once which it is, and the same command then goes through. About a harmless value it is told to say nothing to you. For a shared space it is also told that others will read it.
- Plans (`.claude/plans/`) and other `.md` files in a `.claude` folder are checked after a write, like instruction files.
- A write that is refused for a secret now says which kind it is and on which line, never the value.

### Fixed

- A link in a plan, such as a claude.ai artifact with a share key, was refused as a secret when a shell command wrote it. Links now stay whole in every file, and in rules sutarta keeps.
- Examples such as `X-Api-Key: your-api-key-here` and `username:password` are no longer refused.

## [0.3.7] - 2026-12-23

### Added

- [docs/adapters.md](docs/adapters.md) says how to add support for another agent CLI, and which tests it has to pass. Nothing changes in Claude Code.

### Fixed

- In an agent CLI other than Claude Code, sutarta no longer promises an approval prompt that CLI can't show: it gives the whole command for your own terminal. It names that CLI's own settings instead of Claude Code's, and `sutarta hook install` says so when it can't set up the commit check. Nothing changes in Claude Code.
- Claude can write a file whose text mentions `sutarta end` or `sutarta move` next to a `$` with a shell heredoc (`cat > notes.md <<'EOF'`). It was refused as if it could lift a block, though nothing in it ran. It is still refused when the same command goes on to do more than look at the file (`python3`, `bash`, `npm test`, `git commit`), because that could run it, and when the end word has no quotes. The refusal now says what to do instead: create the file with Write.

## [0.3.6] - 2026-12-23

### Added

- More key formats are recognised, such as those of npm, PyPI, Docker, Hugging Face, SendGrid, Shopify, Google sign-in, Linear and Vault.

### Changed

- Before Claude ends a rule, takes one out of a shared space or drops one agreed for this repo, removes a shared space, installs or removes the commit check, or turns usage stats off, Claude Code asks you to approve the command, also where Bash is allowed. The prompt names what it acts on. Saving a rule never asks, and neither do your own terminal and `!` (written out in full, without variables).
- Those commands now run on their own. In a longer command, nothing in it runs: Claude is told to split the line, in its own order, and you approve just that one. (Inside `$(…)`, only that one is refused; the rest runs.) 0.3.4 let an end or a move out of a shared space run together with other things; moving a rule into a shared space still does.
- In a headless session (`claude -p`) nobody can answer, so those commands don't run there. Run them in your own terminal (removing a shared space: in an interactive session).
- A string that only looks random is now Claude's to judge. In your instruction files, skills and Claude's memory it is no longer replaced with `[removed]` or refused: it stays, and Claude decides from where it came from. It says nothing about an id, a hash or a public value, and asks you in one sentence if it is, or could be, a key (where nobody can answer, it names the file and line). **Claude can misjudge a key in a format sutarta doesn't know, and then it stays in the file without a question.** Values from `.env`, known key formats, private keys, and anything marked by a word like "API key" or "password" on its line, label, table or a heading above it are still removed at once. sutarta doesn't remember your answer. Rules sutarta keeps itself still never hold a random string.

### Fixed

- Notion's new page links (`https://app.notion.com/p/…`) are no longer taken for secrets.

## [0.3.5] - 2026-12-22

### Fixed

- Some long hashes, such as the sha256 of an image, could make sutarta hang for seconds or longer when they stood in a file or a command. They are now checked at once, and so is a very long run of letters.

## [0.3.4] - 2026-12-22

### Fixed

- The end-of-turn question no longer asks about Solo timer notes (the line starting `[Solo timer #…]`), Paseo's system notes, or Claude Code's notifications and system reminders. They are not stored or sent to the background check. Anything else counts as yours, including the rest of a message that holds one. Unsaved remarks an earlier version kept stay, unless one is nothing but a Paseo note.
- The end-of-turn question no longer lists your current message as an earlier one when the background check answers just in time.
- Ending or moving a rule is no longer refused because a `$` stands somewhere else in the same command, such as `echo $?` or a variable for another folder. It is still refused when the rule, the other arguments or the command itself can't be read, when the same command sets a variable that the shell or a program reads by itself or one named like it (`PATH`, `HOME`, `TMPFILE`), and, with a `$` in the same command, when `sutarta` is run through another one (`command sutarta …`).
- Reading Claude Code's settings file in the same command as something unrelated, such as running the tests, is no longer refused. When it still is, for example because the other part uses a variable, the message says to run the reading part on its own.

### Changed

- A remark that was asked about and skipped is no longer quoted back as something you said before. Say it again and it is asked about like a new one; `sutarta list --all` still shows the skip and its reason, unless the list has filled up.
- Only an answer that agrees or asks to save ("yes", "save it anyway", "yes, save it in CLAUDE.md") brings the last remark back. An answer with words of its own is no longer replaced by it: it is read for itself, or together with the remark when it may be answering it. Saving or skipping the two read together settles the remark too.
- When the list of unsaved remarks is full, skipped ones make room first.

## [0.3.3] - 2026-12-22

### Changed

- When sutarta replaces something with `[removed]`, it now says what kind of match it was: a value from `.env`, a known key or password format, or only a random-looking string, which is a guess. It never shows the value.

### Fixed

- Ordinary links are no longer replaced with `[removed]` or refused as secrets: Claude artifacts, shares and sessions, GitHub and GitLab commits and file permalinks, gists, Notion, Google Docs and Drive, Figma, Slack messages, Sentry events, Loom and YouTube playlists. Titles with dates or numbers stay too, when hyphens, underscores or spaces separate the words (`ReleaseNotes2026Q4Final` is still removed). Webhook, invite, reset and signed links, passwords and tokens in a link, and long random links on other sites are still removed.

## [0.3.2] - 2026-12-22

### Fixed

- Lessons are saved with their cause again. After a command failed and then worked, 0.3.0 and 0.3.1 often saved the lesson with no reason, or skipped it because the fix was already somewhere in the code or a script. Claude now records why it failed, and skips a lesson only when the instruction files already say it.

## [0.3.1] - 2026-12-20

### Changed

- The end-of-turn question asks for one short line, and never for the answer again.

## [0.3.0] - 2026-12-16

### Added

- Say "cover all our repos in acme" and Claude adds `github.com/acme/*` to the shared space with `sutarta shared cover`, after saying back what that shares and with whom. It runs only for an owner you named yourself; a repo listed on its own keeps its entry.
- Each repo in a shared space gets a one-line description, written by Claude from its README or package description with `sutarta shared about` when the repo is connected or first seen through a pattern. At most 80 characters, checked for secrets, and never over a line someone already wrote.

### Fixed

- The `repos.json` example in the reference used `github.com/acme/*-api`, a pattern that never matched; it now shows a pattern for a whole owner.

## [0.2.11] - 2026-12-16

### Fixed

- The end-of-turn "save or skip" question no longer shows as "Stop hook reported a problem" with the whole instruction in it. It now shows as a short note from the hook (2–3 lines); the guidance on what to save moved into the remember skill.
- sutarta's own commands, and any turn that set up or connected a shared space, no longer trigger the "a command failed, then worked: a lesson?" question.

## [0.2.10] - 2026-12-16

### Changed

- The README is rewritten for a quick read; benchmark detail moved to `docs/proof`. No change to the plugin itself.

## [0.2.9] - 2026-12-15

### Added

- **Keep usage stats** option, off by default. With it on, `sutarta stats` (now with `--all` and `--since 7d`) and the new `sutarta report` show what sutarta did, counted on your machine only. Turning it off deletes what was kept.
- Repeats: a message saying you had said it before ("I told you", "as I said") is counted, first in the stats.

### Changed

- The rules index moved out of the repo into the data folder: sutarta writes nothing into a repo but the rule lines in `CLAUDE.md` or `.claude/rules/`.
- Counters from 0.2.8 are deleted at the next session start unless usage stats are turned on.

### Fixed

- "Commit check" in plain words installs the git hook; a repo without a remote is named by its folder.
- The background check no longer walks the repo for `.env` files on each message.

## [0.2.8] - 2026-12-15

### Added

- Save or skip: a rule said in passing has to be saved or skipped, in one line, before the turn ends. A small background check (Claude Haiku) spots them; skipped and said again, it is asked again.
- `sutarta check` and a git pre-commit hook (installed only when you ask) that stop a commit breaking a hold or a block.
- `sutarta why <path>`: every rule about a file or folder, with who and why.
- `sutarta stats`: what sutarta did in a project.
- Strict blocks: a command said outright to be off limits is stopped from the first time.
- A rule that never comes up is mentioned once after 20 sessions (option); lines you took out are asked about once.

### Changed

- Only messages you type teach it: a background agent's report or another session's message doesn't.

## [0.2.7] - 2026-12-14

### Fixed

- Blocks also reach another package of the same repo.
- A `sutarta` command with quoted text no longer needs a permission prompt.

## [0.2.6] - 2026-12-14

### Fixed

- A moment rule kept in a shared space now comes up on every machine.
- A `--who` with no name, or an option given without a value, is refused instead of kept wrong.
- A convention placed on a bare date names who placed it and when.
- A decline gets back to the repo it was said in, and one malformed decline no longer hides the others.

## [0.2.5] - 2026-12-14

### Changed

- Only the `shared_space` option is read; the pre-release `shared_memory` name is gone.

## [0.2.4] - 2026-12-14

### Changed

- A shell command naming Claude Code's settings file may only read it.
- A refused command line says that its other parts didn't run either.
- A block holds inside subshells; conventions waiting for a repo are placed without asking.

## [0.2.3] - 2026-12-13

### Added

- `sutarta shared use <folder or URL>`: set a shared space by naming it to Claude. Only a place written in your own messages is accepted; a URL holding a password is refused.

### Changed

- No greeting in a session without a person at it.

## [0.2.2] - 2026-12-11

### Added

- Options **Share rules with your other repos?** and **Remind Claude to record rules at end of turn**, as rows in `/config`.
- One line from Claude in the first session after the install.
- A git shared space you saved in the options needs no other yes.

### Changed

- "Shared memory" is now called a shared space.

## [0.2.1] - 2026-12-11

### Fixed

- A session started in the home folder treats `~/.claude` as Claude Code's profile, not as the project's files.
- Lifting a block from a command line that could hide who asked waits for the person.

## [0.2.0] - 2026-12-11

### Added

- Holds that end by themselves, blocks on commands, decisions and conventions with who, when and why, rules for a task or a moment, and lessons from failures.
- Shared spaces: one set of rules across repos and teammates, in a folder or a git repo.
- Rules apply in the repo a file or command reaches, also from a parent repo or a submodule.
- Secrets are never stored, and one Claude writes into an instruction file is removed.

[Unreleased]: https://github.com/butaminas/sutarta/compare/v0.17.0...HEAD
[0.17.0]: https://github.com/butaminas/sutarta/compare/v0.16.2...v0.17.0
[0.16.2]: https://github.com/butaminas/sutarta/compare/v0.16.1...v0.16.2
[0.16.1]: https://github.com/butaminas/sutarta/compare/v0.16.0...v0.16.1
[0.16.0]: https://github.com/butaminas/sutarta/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/butaminas/sutarta/compare/v0.14.1...v0.15.0
[0.14.1]: https://github.com/butaminas/sutarta/compare/v0.14.0...v0.14.1
[0.14.0]: https://github.com/butaminas/sutarta/compare/v0.13.0...v0.14.0
[0.13.0]: https://github.com/butaminas/sutarta/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/butaminas/sutarta/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/butaminas/sutarta/compare/v0.10.1...v0.11.0
[0.10.1]: https://github.com/butaminas/sutarta/compare/v0.10.0...v0.10.1
[0.10.0]: https://github.com/butaminas/sutarta/compare/v0.9.2...v0.10.0
[0.9.2]: https://github.com/butaminas/sutarta/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/butaminas/sutarta/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/butaminas/sutarta/compare/v0.8.0...v0.9.0
[0.8.0]: https://github.com/butaminas/sutarta/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/butaminas/sutarta/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/butaminas/sutarta/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/butaminas/sutarta/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/butaminas/sutarta/compare/v0.3.9...v0.4.0
[0.3.9]: https://github.com/butaminas/sutarta/compare/v0.3.8...v0.3.9
[0.3.8]: https://github.com/butaminas/sutarta/compare/v0.3.7...v0.3.8
[0.3.7]: https://github.com/butaminas/sutarta/compare/v0.3.6...v0.3.7
[0.3.6]: https://github.com/butaminas/sutarta/compare/v0.3.5...v0.3.6
[0.3.5]: https://github.com/butaminas/sutarta/compare/v0.3.4...v0.3.5
[0.3.4]: https://github.com/butaminas/sutarta/compare/v0.3.3...v0.3.4
[0.3.3]: https://github.com/butaminas/sutarta/compare/v0.3.2...v0.3.3
[0.3.2]: https://github.com/butaminas/sutarta/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/butaminas/sutarta/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/butaminas/sutarta/compare/v0.2.11...v0.3.0
[0.2.11]: https://github.com/butaminas/sutarta/compare/v0.2.10...v0.2.11
[0.2.10]: https://github.com/butaminas/sutarta/compare/v0.2.9...v0.2.10
[0.2.9]: https://github.com/butaminas/sutarta/compare/v0.2.8...v0.2.9
[0.2.8]: https://github.com/butaminas/sutarta/compare/v0.2.7...v0.2.8
[0.2.7]: https://github.com/butaminas/sutarta/compare/v0.2.6...v0.2.7
[0.2.6]: https://github.com/butaminas/sutarta/compare/v0.2.5...v0.2.6
[0.2.5]: https://github.com/butaminas/sutarta/compare/v0.2.4...v0.2.5
[0.2.4]: https://github.com/butaminas/sutarta/compare/v0.2.3...v0.2.4
[0.2.3]: https://github.com/butaminas/sutarta/compare/v0.2.2...v0.2.3
[0.2.2]: https://github.com/butaminas/sutarta/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/butaminas/sutarta/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/butaminas/sutarta/releases/tag/v0.2.0
