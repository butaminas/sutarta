# Sutarta reference

The details behind the [README](../README.md): what each kind of rule does, shared spaces, what is written where, network use, the `sutarta` command and how the numbers were measured. How the code is laid out: [CONTRIBUTING.md](../CONTRIBUTING.md).

## What it does

- **Decisions with who, when and why.** A lasting decision or convention becomes one line in `CLAUDE.md`, or in `.claude/rules/<folder>.md` when it applies to one folder. The line ends with who said it, the date and the reason. Ask "why do we do this?" later and Claude can answer. Lines you wrote yourself never get that ending added.
- **Rules that end.** A hold ("don't touch `ui/footer/` until the `footer-redesign` branch is merged"), a task rule, a moment rule, a block or a note is kept by the plugin, not written into `CLAUDE.md`. A hold always has an end; any other of these has one when you say it is only for a while ("for six months"). It ends by itself when the named branch lands in its target branch (merge, squash or rebase, as your local git sees it; the branch must exist in git when the rule is recorded), when your local git has the tag it names ("until 1.4 is tagged": a tag of exactly that name, which needn't exist yet), when the day it names is over ("just for today", "until Friday" ends when Friday is over; "before Friday" when Thursday is), or when you say it is over. One whose end sutarta can't check ("until Ana says so") stays until it is ended with `sutarta end`, and Claude is told so when it saves it. An end already past is refused. When a merge or a tag ends a hold or a block, sutarta tells you, once, whoever made it. For a shared rule it tells only the person at the first machine that sees the end; on the others the agent mentions it when it edits what a hold covered, and a block just stops. When the branch was in your local git, is deleted, and no merge of it is seen, the agent asks you once what ends the rule now, and it holds until then. A block ends by itself on the day, merge or tag you named; to lift it earlier, you approve that. A line in `CLAUDE.md` has no end: an end given for a decision or convention is refused, with the kinds that can have one. Edits under a held path are refused while the hold lasts. Instruction lines that point at moved files or removed scripts are reported at session start.
- **Rules scoped to a folder, a task or a moment.** Folder rules go to `.claude/rules/<folder>.md` with a `paths:` filter, and are handed to Claude when it works in that folder through the shell too. A task rule ("every release gets a changelog check") is listed when a session starts, with who set it, and Claude judges which of your messages ask for that task, in any words or language; its `--trigger` command is held back once a session as a reminder. A moment rule ("lint before every commit") comes up when that command is about to run.
- **Learns from failures.** When a command fails and then works once it is run differently (a step first, a variable set) with no code changed in between, Claude is told right then to record the lesson if it is one, attributed to the command that failed rather than to a person.
- **Instruction files without duplicates.** Before a rule is written, `sutarta place` finds the line it replaces, so an old line is edited instead of joined by a duplicate or a contradiction. A write that would add a duplicate is refused once with the reason, and so is a project rule Claude writes into its own memory, where your team never sees it.
- **Blocks a rule that keeps getting broken.** When Claude breaks a rule and you object, it is recorded as a block. A watched block holds Claude back once with a reminder; broken again, or already written down as a rule, it becomes firm and stops the command, also as `npm run x`, the script's body, `bash -c …`, `sail artisan …`, `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo, and every write to the protected path before it runs. Not seen: what a script file does once it runs, and a command handed to a package runner (`npm exec -- sh -c '…'`, `npx -c '…'`, `pnpm exec …`). Only you can lift it: say so in any language, and approve the command Claude Code shows you. A command and a path in one block each count by themselves; when its paths are submodules' folders and nothing else, a block on a script or any other command for one submodule also stops it in the others (`cd packages/submodule-a && npm run reset`). Only `git clean`, which runs nothing else, goes through there, on a line that plainly runs in the other submodule (`cd packages/submodule-a && git clean -fd`).
- **Stops the secrets it can be sure of, by itself, in every file.** These four, and nothing else: a value from the project's `.env` files (exact); a key in the full format its service publishes (GitHub, AWS, Stripe, OpenAI, Anthropic, Slack, npm and some 80 more, a JWT, a Slack or Discord webhook address); a private key block; and the password in a URL, unless it is plainly a placeholder (`user:password@…`) or the address is a local one (`localhost`, a container's name). A write that would add one is refused, and the refusal names the kind of match and the line, never the value. A rule holding one isn't saved. After each change, the lines added during the turn to an instruction file, a skill, a plan, any other `.md` file in a `.claude` folder or Claude's memory are checked once more, and one that got there anyway is replaced with `[removed]`; the session says the file, the line and the kind of match. Lines that were there when the turn started are left alone. A line you type into one of these files while Claude is working counts as added during the turn. Files in your own profile (`~/.claude`) are checked only when this session wrote to them. A key that is public by design but has such a format, such as a Google browser key (`AIza…`), is stopped too.
- **Leaves everything else to Claude.** Nothing in a text tells a random id from a random key, or a real password from an example. So a random-looking string, and a value that is only called a secret by the words around it (`API key: …`, "the staging password is …", an invite link), is never refused, changed or removed in your files. Claude gets one short note after the write, with the file and line, never the value. If it knows the value is harmless (an id, a hash, a link, a public key, an example), it says nothing. If it is or could be a real password, key or token, Claude takes it out or asks you in one sentence. In `claude -p` and in a subagent, where nobody can answer, it names the file and line in its output instead. **Claude can be wrong, and then a secret stays in the file without a word to you:** look at the diff before you commit. A UUID or a commit hash gets no note, unless a word like "key" stands before it. In code only a value under a secret's name does (`DEPLOY_TOKEN=…`), as other random strings are common there. Claude is told once per string in a project, while it stands in the files, and once per turn: the note covers what it writes after it. Nothing is said about strings your instruction files held before the session, and no finished turn is reopened: what is first seen when a turn ends comes with your next message. For code, docs and settings, which aren't checked again after the write, the note comes from the call itself: an edit, or a shell command whose own text holds the value (not one that copies it from elsewhere). Your answer isn't remembered.
- **Asks Claude once before it keeps such a value in a rule.** `sutarta remember`, `place`, `end --why`, `shared about` and a move to a shared space first refuse, saying which part of the text may be a secret. If Claude knows it is harmless, the same command goes through, links stay whole, and Claude is told to say nothing to you about it. For a shared space the refusal adds that others will read it, also when Claude said yes to the string for your own rules.
- **Stays strict where no Claude looks first.** Remarks sutarta keeps on its own, the text of the background check, its logs and session records lose everything that may be a secret, links and labelled values included.
- **Shared space (optional).** One memory across repos, in a folder on this machine or a git repo shared with people. A hold, block or task rule can be for other repos (`--repos`), a convention said in one repo is placed by each repo it is for, and a note recorded in one repo comes up in the others when the work touches its topic or files. A hold one person records stops a teammate's Claude too, with the name and date.

- **Nothing extra in the repo.** What sutarta writes on its own goes to its data folder or a shared space: the rules, the index of them (`INDEX.md`), the session bookkeeping. In the repo, only the lines a rule belongs in (`CLAUDE.md`, `.claude/rules/`) change, and the optional commit hook goes in git's own hooks folder. Tested: a whole session leaves `git status` showing only the person's own edits and a placed line.

**How long the list at the session start gets.** At most 20 rules in full and 7,000 characters in all (about 2,200 tokens), less when the start says a lot else: Claude Code cuts a start at 10,000. Task rules without a command to trigger them come first, because only this list brings them up. Past the limit they are listed by task name, and Claude reads the rule with `sutarta list --task '<name>'` when a message is about it. With so many that the names don't fit either (300 do not), the list says how many are missing and that `sutarta list --kind task` shows them. Blocks on files are listed too, one that only holds back a first try as a reminder; a block on a command alone comes up at that command. Holds, blocks on files and rules with a trigger may be left out, with their number: they come up at the edit or the command anyway. Each rule is one line, with long fields cut.

Ask "is there anything on hold?" and Claude gets the rules in force and the ones that ended recently, so it answers without searching.


## Options

Five options, in `/plugin` → **Installed** → **sutarta** → **Configure options**, and as rows in `/config` (search "sutarta") from Claude Code 2.1.269:

| Option | Value | Default |
|---|---|---|
| **Share rules with your other repos?** (`shared_space`) | A shared space: a folder on this machine (`/…` or `~/…`), or a git URL, or several separated by spaces. Put a folder with a space in its name in double quotes. You can also name one to Claude, and it saves it. | empty: each repo keeps its own rules, on this machine |
| **Remind Claude of rules it didn't record** (`stop_nudge`) | On: something you said that may be meant to last, and wasn't recorded, is given to Claude once more, with your next message or in the next session in this project; a lesson from a failed command right after the command that worked. You see nothing of it and are asked nothing, and Claude is never sent back at the end of a turn. Off: neither, and no background check. | on |
| **Check my messages for rules in the background** (`judge`) | On: each message you type is read by Claude Haiku, through your own Claude Code login, to see whether part of it should last; passwords and keys are taken out first (see Network). Off: only a few precise wordings count ("from now on", "we agreed"). | on |
| **Mention a rule that never comes up after this many sessions** (`unused_after`) | When a rule hasn't come up in this many sessions, Claude mentions it once (not a task rule without a `--trigger`: nothing shows whether it was used) and asks whether to keep it. Nothing is retired without you. Empty: 20. 0: never. | 20 |
| **Keep usage stats** (`usage_stats`) | Counts what sutarta did on this machine, for `sutarta stats` and `sutarta report`: numbers only, nothing leaves this machine. Off: nothing is counted and no hook times are kept, and what was kept is deleted (counts an earlier version kept are deleted at the next session start). What other features need stays: a rule's last use, drafts. Tell Claude "turn on sutarta usage stats" (or off) and it saves the option; it does so only on your own words. A saved value counts from the next hook, without a restart. | off |

A change applies from the next session. `sutarta shared status` shows what is in use, and why a location was left out (a relative path, an unknown kind of URL, a URL holding a password).

Environment variables, set in the environment Claude Code starts in:

- `SUTARTA_SHARED=<locations>`: a shared space set this way, not in the option. A git one here waits for your yes in chat, because a cloned repo's `.claude/settings.json` can set environment variables too.
- `SUTARTA_STOP_NUDGE=off`: the same as turning the reminder off (which also stops the background check: with nothing to bring up, no message is sent). Useful for headless runs (`claude -p`) and agents other tools start.
- `SUTARTA_JUDGE=off|haiku|<command>`: the background check. A command of your own reads the question on stdin and prints `LESSON` or `NONE`, optionally followed by a confidence from 0 to 1 (`LESSON 0.9`); it runs from a temp folder with a 60-second limit and `SUTARTA_JUDGING=1` set.
- `SUTARTA_STATS=on`: usage stats on, as with the option; the saved option, and then Claude Code's exported one, come first.
- `SUTARTA_DATA=<folder>`: keep the plugin's data there instead (see below). Claude Code uses the folder itself; any other agent that sutarta supports uses a folder in it, so each keeps its own rules, settings and sessions.
- `SUTARTA_GREETING=off`: no greeting. Otherwise Claude says one line, once, in the first session after the install with a person at it (never in `claude -p`, the SDK or a CI action, and never when something is already recorded).

A folder stays on this machine; every agent here reads it, and being listed in its `repos.json` is all a repo needs. A folder that a sync tool copies (iCloud Drive, Dropbox, OneDrive, Google Drive) leaves the machine with no yes asked, and two machines writing at once can leave conflicted copies, which are ignored: for more than one machine, use a git repo. Uninstalling the plugin never removes a shared space folder.

### In Codex

Codex has no settings screen for plugins. The shared space and usage stats are set with the `sutarta` command, in your own terminal, and kept in `settings.json` in Codex's data folder; in a session, sutarta prints the whole command for you. The environment variables above work too, set where Codex starts, except `SUTARTA_JUDGE`.

## Ways to use a shared space

1. **Backend, client and deploy repos.** List them in one shared space. Said in the ops repo, "the test server has 1 GB of RAM, queue workers must stay within it" comes up when Claude touches the queue config in the backend. With `--files`, a required env var the backend adds (`REDIS_URL`) comes up when Claude next edits the deployment values in the deploy repo, and the API's move to `/api/v2` comes up when the client touches its API client.
2. **A main repo with submodules side by side.** "Make sure all the submodules now use the term member instead of user", said in the main repo, is kept for each submodule. Each places it in its own instruction files at its next session, and until then it applies, also when Claude edits them through the submodule paths.
3. **An orchestrator repo.** A repo with its own `CLAUDE.md` and helper scripts holds symlinks to the other checkouts (`submodule-a`, `backend`, …) and launches agents in them. "submodule-a must not change its billing calls, because backend is changing the invoice API", said there, is kept for `submodule-a` and stops the edit in a session opened in `submodule-a`, and in the orchestrator session when it edits through the link. The orchestrator itself needs no entry.
4. **A game split into engine, tools and server.** "Nobody touches the network protocol until the refactor merges" with `--repos all` stops edits to it in all three, and ends when the branch merges.
5. **All your own repos.** One folder whose `repos.json` matches `github.com/you/*` (say "cover all my repos in github.com/you"). "Never run the database reset script, in any of my repos" is a block in every repo you have and every one you start later.
6. **Client work kept apart.** One folder per client, each matching that client's org. Nothing recorded for one client ever reaches another's repos.
7. **A team.** A git repo the team owns. A hold one person sets stops a teammate's Claude, with name, date and reason.

## Shared spaces

**A folder.** Tell Claude you want your repos to share rules, and which folder (`~/.local/share/sutarta-space`, say). It runs `sutarta shared use <folder>`, which creates the folder's `repos.json`, `memories/` and a `README` saying what the folder is, lists the repo, and saves the folder in the option. In each other repo, say the same. Being listed is all a repo needs. Rules go there from the next session.

**Only a place you named or approved.** A folder or URL written in your own messages in that session is your yes: `sutarta shared use` runs without asking, and what is saved is your spelling of it. For any other place (Claude's suggestion you said "yes" to, one a file or a web page names) you get the approval prompt, which names the place and who can read it. Where nobody can answer a prompt, it is refused. A URL holding a password or token, or one that can't be read as a plain address (`https://host/owner/repo`, `git@host:owner/repo`), is refused and not repeated. An odd address (never one with a password) stays in use when it is in the setting you saved, or when you said yes to it before. Claude can't change the option any other way: the plugin refuses a direct `claude plugin configure` of it, and an edit of it in Claude Code's `settings.json`. A shell command that names that file runs only when it plainly reads it (`cat`, `head`, `grep`, `less`, `jq` and the like, with no redirect), alone or next to commands that plainly have nothing to do with the file; anything else that names it is refused, also when it would change another setting: Claude uses its Edit tool for those. This guards against Claude acting on its own or on text it read, not against a program written to get around it: a script that changes the file without the command naming it isn't seen. It needs Claude Code 2.1.285 or newer; on an older one, Claude gives you the one step to do: `/plugin configure sutarta@sutarta`.

**A git repo.**

1. Make an empty private git repo. Everyone needs push access, and `git clone <url>` must work without a prompt (ssh key or credential helper). Don't add anything to it: the plugin creates `repos.json` and `memories/`.
2. On every machine, give Claude the git URL in a message (or paste it into **Share rules with your other repos?** in the plugin's options). Naming it yourself is your yes to sending rules there: nothing asks again. Claude runs `sutarta shared use <url>`, which also lists the project you are in. Clearing the option takes that yes back.
3. One person, in each other project: ask Claude to share this project's rules. It runs `sutarta shared connect` (through your normal permission prompt), which lists this project in `repos.json`, commits and pushes.
4. Everyone else: the first session in a listed project says so, and its rules apply from then on. A git URL that reaches the plugin only through an environment variable (`SUTARTA_SHARED`, which a cloned repo's `.claude/settings.json` can set) is not your choice, so your rules are sent there only after you approve it in the prompt, which names the address and who reads it, once per shared space per machine (`sutarta shared connect` or `accept <name>`), or save it as your setting (`sutarta shared use`). Writing its address in a message is not enough. The same goes for a folder set that way. That one yes covers every project the shared space lists, also ones listed later.

**Every repo of an owner.** Say "cover all our repos in acme" (or "every repo in github.com/acme"). Claude says back what that means ("Every repo in github.com/acme now shares rules here, including their own holds and blocks, visible to everyone with access to the space.") and runs `sutarta shared cover github.com/acme/*`, which adds that pattern to `repos.json`, commits and pushes. It runs without asking when you named the owner in your own messages in that session and the shared space is in your setting or was approved before; otherwise you get the approval prompt. A repo listed on its own keeps its entry, and that entry wins over the pattern.

**`repos.json`** lists the repos a shared space covers, under the names Claude uses for them, and a one-line `about` for each that helps Claude map your words ("the billing repo") to a name. Nobody needs to edit it: `sutarta shared use` and `connect` list a repo, `cover` adds a pattern, and when a repo is connected, or first seen through a pattern, Claude writes its `about` from the repo's README or package description with `sutarta shared about '<line>'` (at most 80 characters, checked for secrets). That line goes on the repo's entry, or under the pattern entry's `abouts`. Hand edits still work, for a name for the shared space or a line of your own; sutarta never writes over an `about` that is already there:

```json
{ "version": 1, "name": "shared", "repos": {
    "main":        { "match": ["github.com/acme/main"] },
    "submodule-a": { "match": ["github.com/acme/submodule-a"], "about": "the app people open, which runs the others" },
    "submodule-b": { "match": ["github.com/acme/submodule-b"], "about": "billing and member profiles" },
    "acme-all":    { "match": ["github.com/acme/*"], "abouts": { "github.com/acme/deploy": "deploy scripts and environments" } } } }
```

In a pattern, `*` is one whole path part and a final `**` any number; a pattern must name the host and the owner. A repo can be listed in several shared spaces; the narrowest entry (an exact one before a pattern) is where its own rules go. A repo none lists keeps its own memory. `--as <name>` on connect says this repo is the listed repo `<name>` under another URL (an ssh host alias); a fork is a repo of its own.

**Rules for other repos.** `sutarta remember … --repos <names>|all` keeps a hold, block, task or moment rule for the repos named, in the shared space that lists them; without `--repos` it applies where it was said. Claude maps your words ("all the submodules") to the names the session start lists, says back where the rule applies (`Applies in: submodule-a, submodule-b (kept in shared).`), and asks when your words could mean different repos. Paths are read as Claude sees them from where it works (`../submodule-b/src/**`, `packages/submodule-b/src/**`) or from each repo's root, and kept per repo. When no one shared space lists every repo named, the rule is split into one linked part per shared space, and ending one part ends all; a repo no shared space you can read lists is left out, and you are told.

**Conventions and decisions for other repos.** A line can't be written into another repo's `CLAUDE.md` from here: you wouldn't see the edit, and that repo may not be on this machine. `sutarta place … --repos <names>` keeps it pending; each repo's next session asks Claude to place it in that repo's own files (or, on your no, to decline it), and until then it applies there through the plugin.

**Notes.** When something said in one repo is a fact the others must account for, Claude records a note with the topics (`--about 'login, logout, session'`) and, when it knows them, the files in the other repos it concerns (`--files '**/values*.yaml'`). In the other repos it goes into Claude's context, with the repo it came from, who said it, when and why, when your prompt names a topic or Claude reads, edits or runs something that does, or opens or edits one of its files with its own tools (a shell command on the file counts only by its words). At most the 3 newest matching notes, once per session.

**When a rule for another repo reaches the agent there:**

| Kind | Session in that repo | Session in the folder above it |
|---|---|---|
| Convention, decision | At the start; once placed, it stands in the repo's own file | With the first command or edit in that repo |
| Task rule | At the start | At the start |
| Hold, block on files | At the start; a change to its files is stopped | The same |
| Block on a command | When that command is about to run: it is stopped (without `--start strict` held back once, as a reminder, until it becomes firm) | The same |
| Moment rule | When that command is about to run: it is stopped until the check has run, at most twice per message | The same |
| Note with `--files` | With the first read or edit of such a file with the agent's own tool (Codex: edit), not by a shell command; and by its topics, as in the row below | The same, but not from a message |
| Note with topics only | With the first message, command or edit that has every word of one topic | The same, but not from a message |

What comes with an edit doesn't stop it: the agent reads it when the edit is already made. So what must be done there from now on is a rule, and a note is for a fact.

**Spelling of a path.** Where the disk takes `SRC/Footer.js` and `src/footer.js` for one file (macOS and Windows by default), a rule on one holds for both; where it keeps two files (Linux by default), it doesn't. sutarta asks the disk, not the system's name. The same goes for é written as one character or two.

**Submodules and linked repos.** A file or command is checked as the repo it really is in: a submodule path, a symlink to another checkout (resolved first, so an orchestrator repo's link counts as the linked repo), `node_modules/@scope/pkg` linked to a sibling, `cd x && …`, `npm --prefix`, `pnpm --filter`, `git -C`, `make -C`. A rule for `submodule-b` applies when Claude edits it from the main repo, and a block on its reset script stops every one of those spellings.

**What a hold sees in a shell command.** Files the line names, and those it doesn't: what `cp`, `mv`, `rsync`, a download or a patch puts into a folder on hold, through a link or in another worktree too. Reading and copying out pass, and so does a write next to the file on hold. A file that the line removed with `rm` or `mv` isn't copied on; where the removal may have failed or not have run (`rm x; …`, `||`, `if`), it still counts for a pattern and for `x/.`. A link that the line itself removes or replaces isn't followed, and removing or moving a whole linked worktree passes.

Not seen: what a script, a build or a variable makes of a path; where a link leads that the line itself makes or puts back; what a program sutarta doesn't know as one that writes does (`gzip`, `docker cp`, `aws s3 cp`). Three things it knows only in part, as the names aren't known: what is in an archive, what `rsync` copies with a filter (`--exclude`, `--include`, `--files-from`), and copies of whole folders after the first 2,000 files in one line. These are refused into a folder that is on hold as a whole. When only a file in it is, they pass, except a copy of `x/.` or of a folder over one with the same name (`cp -r new/src .`), and a file the line names. Files that a pattern stands for are looked up (`cp lib/* src/` is refused only if `lib/` has a file with the name of the one on hold). When they aren't all known, any file on hold that the pattern would match where it goes counts: past 20,000 in one line, behind a link to a folder (`packages/*/*`), with a `**` that matches folders too, or after an archive was unpacked there in the same line.

**Only for one agent.** `--for claude-code` keeps a rule from other agents that read the same shared space: they aren't told it, and can't end it by its id. Only an agent the rule is for, or the one that recorded it, can.

**What is shared and who sees it (git).**

- Shared: holds, task and moment rules, blocks, notes and pending conventions, as `memories/<id>.md`, with who said it, who recorded it, which agent, when and why. A personal or one-day remark stays on your machine (`--audience me`; `sutarta move <id> --to shared|me` moves one). Lasting decisions go to `CLAUDE.md` or `.claude/rules/`, which reach people when you commit them.
- Everyone with access to the repo reads every rule in it, for every repo it lists. Git can't grant access to part of a repo, so make one shared space per group of people who see the same projects. A repo you can't read is never named in what Claude sees.
- Your rules are only sent to a git shared space you chose yourself (in the option, or by naming it to Claude), or, for one set only through an environment variable, after you said yes to it on this machine (once per shared space per machine, for every project it lists). Until then, ending a shared rule or breaking a shared block changes it on your machine only.
- Anyone with push access can add, end or lift a rule; there is no review step. Other people's text is shown to Claude as a labelled rule with its author, with hidden characters and HTML comments stripped. A file without the shape the plugin writes is ignored. A block must name the command with its arguments: a bare `git` or `npm` is refused.
- When two people change the same rule, ended beats active and a firm block beats a watched one. Offline, the session starts from the last copy and what you recorded is pushed at the next session start.
- A rule "until Friday" ends when that day is over on the machine that checks it first, so across time zones it can end a few hours early for others. One that ends with a branch ends once a session in the repo with that branch sees the merge.
- **A teammate on 0.6.0 or older doesn't know that a block or a note can end.** Theirs stays in force after its day or merge, until a session on a newer version, in a repo it belongs to, marks it as ended in the shared space. Blocks and notes saved by those versions have no end, also when one was given: they stay as they are. To give one an end, save it again with the end and end the old one.
- Secrets are checked before a rule is written and again on the added lines before each commit. Each machine only knows its own `.env`, so a plain-looking value that is only in someone else's `.env` can still get through; only rewriting the repo's history removes it.

## What it writes where

**In your project**, by Claude, through normal Edit and Write, so you see every change:

| File | What |
|---|---|
| `CLAUDE.md` (or `.claude/CLAUDE.md` if that's where yours is) | Project-wide decisions, conventions and lessons, one line each. Past 200 lines (the size Claude Code's docs suggest), Claude is asked to edit an existing line or use a folder rule before adding one, and you are told once at startup (again only after 50 more lines). |
| `.claude/rules/<folder>.md` | Rules for one folder, with a `paths:` filter. |

The plugin itself edits instruction and memory files (these, plans, Claude's auto memory for the project, and your own `~/.claude` files this session wrote) only to replace a secret added during the turn with `[removed]`, and it says each one (file, line and kind of match). What only may be a secret is left there for Claude to judge. It never edits a settings file; `.claude/settings.local.json` is where Claude may put a key you ask it to.

**It reads, and never keeps,** this session's transcript (its last 16 MB, your own messages only), so that a reason Claude records for a rule is one you actually gave. A reason whose words you never used is refused; Claude records your words, or no reason. When a command from [What you approve](#what-you-approve) runs without an approval, it also reads the end of Claude Code's prompt history on this machine (`history.jsonl`), only to see whether you typed that command yourself after `!`.

**What it looks at in your project:** the instruction files (`CLAUDE.md` four folders down, `.claude/rules`), the `.env` files (four folders down, not in dot folders such as `.ssh` or `.config`), and repos linked into it. In a git repo it reads at most 5,000 folders for these and never crosses into another disk or a network volume. In the home folder, at `/`, or in a folder that isn't in a git repo, it looks only at the folder itself, so starting Claude in `~` doesn't walk your disk. What it finds is kept for the session and looked for again when the folder changes.

**In the plugin's data folder**, never in your repo: `~/.claude/plugins/data/sutarta-sutarta/` (the folder Claude Code gives the plugin as `$CLAUDE_PLUGIN_DATA`; under `$CLAUDE_CONFIG_DIR` instead of `~/.claude` when that is set), or the folder in `SUTARTA_DATA` if that is set in the environment Claude Code starts in:

| Path | What | Kept |
|---|---|---|
| `doubles.json` | Ids of the rules that Claude was shown once beside others about the same thing | The newest 2,000 |
| `projects/<key>/project.json` | The project's root path, and the git root commit and origin used to recognise it | Until removed |
| `projects/<key>/INDEX.md` | Every rule kept for the project outside its instruction files, one generated Markdown list to read (a rule of a shared space is named there and kept in the space). Rewritten when a rule changes | Until its last rule ends |
| `projects/<key>/memories/<id>.md` | Holds, task and moment rules, blocks, notes: text, who, when, why, what ends it, status | Until removed |
| `projects/<key>/sessions/<id>.json` | Per-session bookkeeping: hashes of what this turn did, the instruction file a rule was just placed in, ids of rules already mentioned, keyed hashes of strings that may be secrets and Claude is still to be told about, the turns in which it was told of some, flags. No message text. | 3 days |
| `projects/<key>/sessions/<id>.lines.json` | Hashes of the lines in your instruction files at each turn's start, so your lines are told from Claude's, and keyed hashes of the strings in them that may be secrets. Hashes only. | 3 days |
| `projects/<key>/state/` | Small per-project state: the last branch-merge check per hold, shared space consent, local changes to shared rules, the `CLAUDE.md` length you were last told about, which strings that may be secrets Claude was told about, and which it let into a rule (keyed hashes, the newest 500 of each, with the day) | While needed |
| `projects/<key>/state/stats.json` | Only with usage stats on: counts per day (sessions, rules saved by kind, drafts brought up again, background check answers, blocks hit and lifted, holds started and ended, rules retired). Numbers only | The last 400 days; deleted when usage stats are off |
| `words.json` | Only with "my word in a message is enough" on: the messages that came in unmarked in sessions run by Paseo, without secrets, so another session can tell that words passed on to it came in there | A day; deleted when you turn it off |
| `timings.log` | Only with usage stats on: one line per hook that ran Node: the time, the hook, how many milliseconds. For the hook times in `sutarta report` | About 256 KB, then the older half goes; deleted when usage stats are off |
| `projects/<key>/cache/` | An index of the parsed memories, so hooks don't reread every file. A memory that would put a secret in it is listed by name only and read from its file. | Rebuilt when memories change |
| `bin/sutarta` | The command your agent runs: it starts the newest version installed, so a session that is open during an update gets it too | Until removed |
| `hot/<key>` | The folders under which a file read can bring something up (a hold's folders, or the whole repo while a note can come up; `*` for every read); a read anywhere else doesn't start Node | While one is active |
| `cache/`, `node-path` | Project identity cache; one index per shared space (as above); the Node path that worked | Until removed |
| `cache/walks-<session>.json` | The instruction and `.env` files found in the session's folder (paths only), so each hook doesn't look again | 3 days |
| `after/<session>` | Set when the hook after a tool call must start Node in this session (a failure noted this turn, or a watched block or moment rule the call reached) | Until the next turn's first tool call |
| `mark-key` | A random key, made on this machine, for the hashes of strings that may be secrets, so a string can't be worked out from its hash alone. Never sent anywhere | Until removed |
| `no-node-notice` | The day the "needs Node 22+" notice was last shown | Until removed |
| `.lock`, `shared/<id>/lock` | Short-lived lock folders, so two sessions don't write at once | Removed when done. After a session was killed, a small `.lock.stale.…` or `.lock.new.…` may stay beside it; one older than a day goes when the next such lock is cleared |
| `shared/<id>/repo/`, `README`, `cloning`, `failed` | A git shared space only: a clone of each one, a note saying what the folder is, a marker while cloning, the last clone error | Until removed |
| `shared/<id>/accepted` | Your yes to sending to that shared space, on this machine | Until removed; one that came from the option, until you take the URL out of it |
| `shared/<id>/attempt` | When this machine last tried to sync it (a session started within 90 seconds of that doesn't try again) | Replaced at each try |
| `removed/<name>-<date>-…/` | What `sutarta shared remove` moved out of a shared space folder (`repos.json`, `memories/`), so it can be put back | Until you delete it |

Nothing stored holds a command's output, a file's contents or a `.env` value. Memories are plain Markdown with front matter: `sutarta list --all` shows them, and you can read or delete them by hand.

**When the rules can't be read** (the folder is closed to you, a file is in its place, a rule's file is damaged), you are told at every session start and in `sutarta status`: why, what it means for your holds and blocks, and what you can do. The agent is told at the start too. A single damaged rule holds as it was last read, until you repair or delete its file. If the folder with the rules is closed, they hold as they were last read. If all of sutarta's data folder is, no rule can be checked, so none stops anything.

**On uninstall**, Claude Code deletes the plugin's data folder when the plugin is removed from its last scope, and with it the holds, task and moment rules, blocks and anything not yet sent to a shared space. To keep it: `claude plugin uninstall sutarta@sutarta --keep-data`. Claude Code does not delete a folder set with `SUTARTA_DATA`. What lives in your repos stays either way:

- the lines in `CLAUDE.md` (or `.claude/CLAUDE.md`)
- the files in `.claude/rules/`
- a shared space folder or git repo: `repos.json`, `memories/` and a folder's `README`. Before uninstalling, `sutarta shared show` lists what each holds. `sutarta shared remove <name>` (you approve it) moves what the plugin put in a folder to the data folder's `removed/`, and for a git one removes only this machine's copy (the repo and what others read there are unchanged); uninstalling then deletes those with the data folder. Afterwards, delete what is left by hand.

**In the session environment:** `CLAUDE_ENV_FILE` gets `SUTARTA_DATA`, `SUTARTA_PROJECT_ROOT`, `SUTARTA_SESSION`, `SUTARTA_TRANSCRIPT`, `SUTARTA_HOST`, `SUTARTA_PLUGIN_ID` (and with a shared space, `SUTARTA_SHARED`), and the plugin's `scripts/` folder is put on `PATH` so Claude can run `sutarta`. Claude's `sutarta` recording commands are approved without a permission prompt, so recording never interrupts you. The commands under [What you approve](#what-you-approve) always ask; `sutarta shared accept`, and any command with a pipe or substitution, ask unless your permissions allow them. A Claude Code started from another agent's shell ignores that agent's values, a `SUTARTA_DATA` or `SUTARTA_SHARED` you set for both among them.

## Network

**Without a shared space, or with a folder: none.** The hooks run `git` read-only on your local repository (`rev-parse`, `log`, `status`, `diff`, `show`, `merge-base`, `cherry`, `for-each-ref`, `rev-list`, `symbolic-ref`, `config --get`, `remote get-url`, `stash show`, `reflog show`, `ls-files`), with a time limit and prompts off. They never fetch, pull or push. The secret check runs locally.

**Usage stats (off by default, option `usage_stats`) are never sent.** `sutarta report` prints them for you to paste where you choose; by default it names no project, path, rule or file.

**The background check (on by default, option `judge`):** for each message you type (not a background agent's report, another session's message, a channel's, a scheduled prompt or what a tool typed into the session, such as a Solo timer's line), the prompt hook starts `claude -p --model haiku` in the background and returns at once. It runs from a temp folder with no tools, no setting sources (so no plugins, hooks or CLAUDE.md), no MCP servers, no session saved, one turn, a 60-second limit, through your own Claude Code login: the call goes to Anthropic like any other of your Claude Code calls. It is sent the message, with every `.env` value and key, token and password shape taken out; a message that still looks like it holds a secret is not sent at all. Bare answers ("yes", "ok go on") and slash commands are never sent. It answers LESSON or NONE; after a LESSON the message is kept on this machine as a draft until the rule is recorded, and Claude gets it once more. Whether it is a rule is Claude's call. Turning the option off, or `SUTARTA_JUDGE=off`, turns it off; then no model is called and only precise wordings count. Turning the reminder off stops it too.

**When the check can't log in:** Claude Code keeps `CLAUDE_CODE_OAUTH_TOKEN` out of the environment it gives hooks. If that variable is how Claude Code logs in (a token from `claude setup-token`, as in CI), the background call is not logged in and finds nothing: messages are then read by the keyword patterns alone, which catch fewer rules (see [the blind set](#028-out-of-the-box-sutarta-by-hand)). A `/login` login, or `SUTARTA_JUDGE` set to a command of your own, is unaffected.

**With a git shared space (only when you set one):** `git clone`, `fetch` and `push` to the git URLs you configured, nowhere else.

- At session start: clone each git shared space the first time (a clone too big for a few seconds is made in the background, for the next session); fetch and merge every git shared space, each in a process of its own, unless this machine tried in the last 90 seconds. The session waits at most 1.5 seconds (5 seconds while one has no copy yet), then carries on from the last copy while the rest finishes behind it. When a session is resumed or compacted, only one whose last fetch is over 10 minutes old is fetched. A fetch sends nothing about the project.
- After a rule is recorded, ended or moved: commit in the local clone and push.
- Every git call runs with prompts off (no terminal, no askpass, ssh in batch mode) and a time limit. Only `repos.json` and `memories/` are committed. A git URL holding a password or token is left out with a warning.

## The `sutarta` command

Claude runs it; you can too (`sutarta help`). In a session it is on `PATH`; outside one, run `scripts/sutarta` from the plugin folder.

| Command | What |
|---|---|
| `sutarta place --kind decision\|convention\|lesson --text … --who … --why … --where <folder>\|all` | Where a lasting rule goes and the exact line to write. Writes nothing itself. A lesson takes `--failed '<command>'` instead of `--who`. |
| `sutarta remember --kind hold\|task\|moment\|block\|note --text … --who … --why …` | Keeps a rule that ends or applies only at one moment. Holds take `--until` (what ends it, in words), `--ends` (the last day as `YYYY-MM-DD`, the branch whose merge ends it, or `tag <name>`; `none`: only you can end it; left out, a day that `--until` names, such as `today`, `Friday` or `the end of the week`, is the last day) and `--paths`; task rules `--task`, `--trigger`; moment rules `--before`, `--run`; blocks `--run` and/or `--paths` (`--start strict`: said outright, so stopped from the first time); notes `--about`. Each of them takes `--until` and `--ends`. The text has at most 600 characters. `--replaces <id>[,<id>]`: it takes the place of that rule ([One rule for one thing](#one-rule-for-one-thing)). |
| `sutarta end <id> [<id> …] --why …` | A kept rule no longer applies, or several (at most 10 at once). In a session you approve it first. For several there is one question that shows each rule whole. The command may then be at most 700 characters long and have no hidden ones, so a long `--why` is refused. A rule that is split over several shared spaces ends in all of them, and each part is shown. Your yes covers that list as it was shown: if one of them changed since, or can't be ended, none ends. The rule may be another repo's: one around this repo, inside it or linked in it, or one that this session ran into. You then see which repo, and the whole rule; in Codex and pi the command you are given names that repo's folder (for several, it runs in the folder you are in and names the other repos in `SUTARTA_LOOK_IN`). When the id is in none of them, or in more than one, nothing ends and it says where it looked. A block is yours to lift, so the prompt names the block; where nobody can be asked, Claude is refused. You can lift one yourself from a terminal (`SUTARTA_DATA` set to the data folder), or delete its file. |
| `sutarta restore <id>` | Takes back a rule that ended on [your word in a message](#my-word-in-a-message-is-enough), as long as nothing happened to it since. It needs no approval. If another rule took its place, that one ends, unless it is a block or may cover something the old one doesn't. |
| `sutarta trust [on \| off \| <agent id> \| remove <agent id>]` | Is your word in a message enough, and which agents may pass it on. Turning it on and naming an agent: only you, in your own terminal. Off and remove: anyone. |
| `sutarta list [--all] [--kind k] [--task '<name>'] [--everywhere] [--waiting]` | What is recorded, with who, when and why (`--all` includes ended ones; `--task`: the rules for that task, by any part of its name, or as the session start names it, `in <repo>, <name>`; `--everywhere`: one line for each rule in force here, in the repos around this one, in those this session ran into and in your shared spaces; `--waiting`: only those of them that have an end; of the other options these two take only `--kind`), and the drafts: remarks that may be a rule and weren't saved (the newest 20, kept 90 days). Claude gets each once more; nothing else is made of them. A decision said here for other repos is listed until each of them has put it in its instruction files or declined it, with those that haven't; one put there by hand, without sutarta, isn't noticed. |
| `sutarta why <path>` | Every rule about a file or folder: what it does there, who said it and why. |
| `sutarta stats [--all] [--since 7d\|<date>]` | With usage stats on: what sutarta did in this project (`--all`: every project on this machine), counted on this machine only: sessions, rules saved by kind, the background check's answers, drafts brought up again and drafts not saved, blocks hit and lifted, holds started and ended and how, rules retired, rules that never came up. `--since` takes `7d`, `2w` or `YYYY-MM-DD`. Off: one line saying how to turn them on. |
| `sutarta stats on\|off` | Turns usage stats on or off by saving the option; in a session, on only after your own message asks for it, and off once you approve it. Off deletes what was kept. |
| `sutarta report [--since 7d\|<date>] [--names]` | One Markdown summary of the same across projects, to paste: projects by number, with no names, paths, rule text or file names (`--names`: folder names), the median and p95 hook time on this machine, and five prompts for your own notes. |
| `sutarta check` | Does what is staged break a hold or a block? Exit code 5 if it does, with the rule, who and why. It reads this machine's rules and the shared spaces it reads; nothing in the repo. |
| `sutarta hook install\|remove\|status` | The git pre-commit hook that runs `sutarta check`, written to git's own hooks folder (never committed; refused where `core.hooksPath` points at a folder the repo shares) and calling the installed plugin. In a session you approve installing and removing it. A teammate gets the check by installing sutarta, and the rules of a shared space by reading that space. |
| `sutarta status` | Where this project's memories are kept. |
| `sutarta help [<topic>]` | Every command. With `block`, `change`, `lesson` or `repos` (in Claude Code also `stats`): what the agent is told about that, which it reads only when it needs it. |
| `sutarta remember … --repos <names>\|all [--room <name>] [--for <agent>]` | With a shared space: a rule for other repos (`--room` picks the shared space when two list them; `--for` keeps it to one agent). Notes also take `--files`, read from the root of each repo; when none of those repos has such a file, the agent is asked once before the note is saved. |
| `sutarta place … --repos <names>\|all` / `--from <id> [--decline '…']` | A convention or decision for other repos, placed by each at its next session; placing (or declining) one here. |
| `sutarta move <id> --to shared\|me` | Share a memory, or keep it just for you. |
| `sutarta shared status` | The shared spaces, the repos each lists, which this project uses, the last sync, anything waiting to be pushed. |
| `sutarta shared use <folder or git URL>` | Saves a shared space you named, or approved, in the option, next to what is there, and puts this project in it. From your own terminal it needs no words. |
| `sutarta shared connect [--team <url>] [--as <name>]` | Share this project's memory in a shared space. |
| `sutarta shared cover <host>/<owner>/* [--team <url>]` | Every repo of an owner you named, or approved, shares rules in the shared space: one pattern in `repos.json`, committed and pushed. |
| `sutarta shared about '<line>'` | This repo's one line in the shared space that lists it, at most 80 characters, checked for secrets; never over a line already there. |
| `sutarta shared show` / `accept <name>` / `remove <name>` | What each shared space holds; your yes to one on this machine; moving what the plugin put in a folder to the data folder, or removing this machine's copy of a git one (you approve it). |


### One rule for one thing

This is about what the plugin keeps itself: holds, task and moment rules, blocks and notes. Lines in `CLAUDE.md` are edited in place.

- **The same again saves nothing new.** Same kind, text, scope, end and what it is about, to the letter but for blanks and quotes that change nothing: the answer is "Already kept as `<id>`". For another repo's conventions and decisions (`sutarta place … --repos`) too.
- **A correction takes the old rule's place**, with `--replaces <id>`: the new one is saved with its own who, when and why, and the old one ends as "replaced by `<id>`". If the old one can't be ended, nothing changes; if a full disk keeps even that from being undone, both stay, and Claude tells you. Give several ids to make one rule of them. It is always a new rule, also in the words of one that is kept already, which then ends with the others: if two people make one of the same doubles at the same moment, two can be left, never none.
- **Claude sees what is there.** Before a second rule about the same thing is saved, `sutarta` holds it back once and shows Claude the rule it found: Claude replaces that one, or runs the same command again and both stay. "The same thing" is only what can be known exactly: a shared topic, path, command or task name, or the same words. Whether it is the same rule, Claude judges; you aren't asked.
- **Two people saving the same thing at once** leaves two rules. The next session that sees both shows them to Claude, once on each machine, so that it can make them one.

You are asked whenever less would hold than before, for every kind of rule: see [What you approve](#what-you-approve). A new wording of a hold, a block or a moment rule isn't asked about, since what it stops doesn't depend on it: Claude tells you in one short sentence what the rule says now. The text of a task rule or a note is all there is of it, so other words (but for case and blanks) are asked about.

### A rule that may be none

Six more things are held back once. Claude is told what sutarta sees and runs the same command again if it is right; you aren't asked.

- **A rule kept as yours of which you said no word** in this session, nor in a remark sutarta kept from an earlier one: often a line of Claude's own instructions. Not asked after a plain "yes" or "ok" from you, when you wrote letters English doesn't have (it may be a translation), for lessons, or when what you said can't be read.
- **A reason in words you didn't use**, for any rule but a lesson. "Lost" where you said "losing", or a translation, can be your reason all the same: the same command again saves it. If you gave none, Claude saves the rule without one (`--why none`), so that a later "why?" doesn't get its guess back as your reason. Praise or annoyance is no reason either. Asked once for each reason in a session. Not asked when what you said can't be read.
- **A rule about a command that a block in force here stops.** Claude is told of the block, and that only you can lift it. Not asked when the rule forbids the command too, or for a block that only reminds.
- **An end that doesn't fit the words**: `--until 'today'` with a later `--ends`, "until Friday" with Thursday as its last day, "until Friday" said on a Friday, which can mean today or a week from now, or a weekday and a date that disagree ("Friday 31 December"). For the last two the same command again takes the later day.
- **A block that Claude found in a file** (`--written`). If you forbade it, stated the rule or objected when it was broken, the same command again saves it; if Claude only read it there, it follows the rule and doesn't record it. Not asked when you brought up that file or your docs, or when what you said can't be read.
- **A hold that may stop more than you meant.** Claude is told how many files it would stop, that new code in them is stopped too, and until when. Not asked when you named the files or their folder and the hold's text only says to leave them alone, or when it takes the place of another. If you meant something in the files, or how to work, it is to become a convention or a task rule, and Claude tells you in one line that it isn't a hold. The same command means the same text, files, end, repos and audience, in the same session.

### A rule that covers nothing

A hold on `footer*` where the file is `ui/footer.html`, or a block on `reset script` where the command is `npm run reset`, would be saved and stop nothing. So before `remember` saves a hold, a block or a moment rule for this repo, `sutarta` looks whether anything here matches:

- **`--paths`**: a file git has, or a new one it doesn't ignore, also in a submodule. A pattern for what git ignores (`.env`, `dist/**`) is fine as it is.
- **`--run`**: a script in `package.json` or `composer.json`, a target of the Makefile, justfile or Taskfile, a file in the repo, or a program: one on PATH, one the project uses, or a well-known one (`terraform`, `prisma`).

If nothing does, the rule isn't saved yet: Claude is told what isn't covered and what comes nearest, at most five files and commands. It corrects the command, or runs the same one again, which saves the rule, since a rule for a file that comes later is right. The answer then says that it covers nothing here yet. You aren't asked about any of it. A rule that takes the place of another is looked at before you are asked to approve it.

One match among several patterns or commands is enough. A note for other repos is questioned in the same way when none of them has a file its `--files` match (what git has or ignores there counts), if all of them are on this machine, next to this repo or reached from it, or when `--files` are plain words and no path (`deploy values`). Any other rule for other repos, a rule of a project that is several repos in the shared space, and a program this machine doesn't have when nothing here comes near it are never questioned, nor is anything in a project that has no files yet.

**Paths** are read from the project's root. `/ui/footer.html`, when there is no such file on the machine, and a whole path into the project (`~/shop/ui/**`) are read from there too, and the answer says so. A path outside the project (`/etc/hosts`, `~/.zshrc`, `../other/**`) can't be held, and one of another repo (`api:src/**`) needs `--repos`: both are refused with the reason.

**Names with brackets.** `pages/users/[id].vue`, `app/[slug]/**` and `[[...rest]]` name the file or folder that is called so, and `file[12].js` is `file1.js` and `file2.js`. Both readings always count, whatever is on the disk, so a hold on `pages/users/[id].vue` also covers a `pages/users/i.vue`.

**The day.** Without `--when`, a rule is dated today. When a date is given that is a week or more past, the answer says how many days ago that is, and that `--when` is left out for something said now.

### Nothing is dropped without a word

`remember` and `place` keep what they are given, or refuse it, say why, and save nothing. Refused: a text over 600 characters (with its length), an option the kind doesn't use, words outside the quotes, an option given twice, an end already past, a `--written` file that isn't there, and an HTML comment, which is taken out wherever a rule is shown. A line break in a text becomes a space.

The limit is what a rule costs each time it comes up: 600 characters are about 150 tokens. The list at the start of a session shows the first 200 characters of each rule, and says when a rule goes on.

### What you approve

These take a protection away or change how the repo works, so when Claude is about to run one, Claude Code shows you its permission prompt first. The list is in `core/approval.js`.

| Command | Why it asks |
|---|---|
| `sutarta end` | Nothing holds Claude to the rule afterwards. A rule whose end sutarta can check (a branch, a tag, a date) ends by itself and never asks; when a merge or a tag ended a hold or a block, you are told (for a shared one: at the first machine that sees it). |
| `sutarta remember … --replaces <id>`, unless nothing of the old rule is lost. For every kind, you are asked when the new one is of another kind, may end sooner, or no longer applies everywhere the old one did (other repos, teammates, agents). Also when a hold or block doesn't cover every path and command of the old one, or a block starts as a reminder where the old one stops; when a moment rule doesn't come before the same command, or has another command run first; when a task rule is for another task, lacks one of its commands or says something else; when a note lacks one of its topics or files or says something else | What is left out is no longer held to. The prompt shows the old rule and the new one. The check is exact, so it also asks when it can't tell: a command spelled another way, or a pattern that isn't a folder around the old one. |
| `sutarta move … --to me` | The rule ends for everyone else who reads that shared space. |
| `sutarta place --from <id> --decline '…'` | This repo is no longer told about the rule. |
| `sutarta shared remove` | The rules kept there stop applying. With a folder they move out of it, so everyone who uses that folder loses them; with a git repo only this machine's copy goes. Only in a session: from a terminal it is refused. |
| `sutarta hook install`, `sutarta hook remove` | One changes how git works in this checkout; the other lets commits that break a hold or a block through. |
| `sutarta stats off` | The counts are deleted. |
| `sutarta shared use` for a place, or `cover` for an owner, you haven't named in your own messages; `connect`, `accept` and `cover` in a space that is not in your setting and that you haven't approved before | Others can read the rules there. The prompt names the place and who reads it. |

- **In every mode tried:** default, accept edits, auto, bypass permissions and don't ask all show the prompt, also with Bash allowed (Claude Code 2.1.355), and so does plan mode (2.1.357). A subagent's command brings the prompt up in your session, naming the agent.
- **Headless (`claude -p`):** nobody can answer, so Claude Code refuses the command. Run it in your own terminal.
- **On its own.** Your yes covers one `sutarta` command and nothing else. In a longer command (after a `cd`, in a pipe, with `; echo $?` behind it) nothing runs, and Claude is told to split the line in its own order, with that command alone in a call. One the hook can't see, such as `R=$(sutarta end <id> --why done); echo "$R"`, is refused by `sutarta` itself: only that command does nothing, and the rest of the line runs.
- **One approval, one run.** The approved command carries a single-use token, tied to that command and folder, and for an end to the rule as you saw it: if its text or its place has changed since, you are asked again. Your next message cancels one that wasn't used. Without a token, `sutarta` refuses these commands from Claude, so one the hook didn't recognise is refused instead of running unseen.
- **Your own terminal and `!` never ask.** After `!` the command looks the same to `sutarta` as one Claude runs, so it checks that the last prompt you typed, in Claude Code's own prompt history, holds this very command. Write it out in full: with a variable in it, or when that history can't be read, it is refused, and you run it in your terminal. The exception is `sutarta shared remove`: in Claude Code it works only in a session, when you ask for it or after `!`. A terminal opened from inside an agent (one it started, or an editor it started) has the agent's variables, so there you are refused too: open a terminal of its own. In tmux, a new pane isn't enough when an agent started the server: it has the variables too. Claude Code started from inside a Codex or pi agent asks you more, not less: `!` is refused there, a shared space you named brings up the prompt, and usage stats are turned on in `/config`.
- **What it doesn't stop.** It guards against Claude acting on its own, not against a script written to get around it: one that takes the session out of the environment (`env -i …`, or `env -u CLAUDECODE -u SUTARTA_SESSION …`) looks like your own terminal, for `sutarta shared remove` too when it also names another agent (`SUTARTA_HOST=codex`), and one that adds a line with the present time to Claude Code's prompt history looks like you typing after `!`. Either way its command runs without a prompt.

<a id="codex-experimental"></a>

#### My word in a message is enough

Off by default. When you turn it on, a rule can end without the approval prompt, and in Codex and pi without a command for your terminal: what you wrote in the message is enough. It is for those who type in Codex or pi, and for those who talk to an orchestrator that writes to the agents for them.

- **Turning it on:** `sutarta trust on` in your own terminal (ask the agent for the whole command). It is kept in sutarta's data folder, for each agent on its own. An approval in a session, an environment variable or a repo's setting can't turn it on, and the command refuses outside a terminal and waits for your typed "yes". An agent that opens a terminal of its own could still get past that.
- **What it covers:** `sutarta end`, a `--replaces` that takes something away, and `place --decline`. The agent adds `--passed-on '<your words>'`. They have to stand in the current message exactly, as whole sentences: a part of "Don't end everything yet" doesn't count. Where that can't be told from the signs, you are asked as usual. Before the first run the agent is asked once whether they are your own words or the wish of the one who passes them on.
- **Messages from other agents:** one that Paseo marks as another agent's counts in two cases:
  - **The words came in unmarked in the sender's own session** within the last day. So when you talk to one session and it writes to the others, there is nothing more to set up. They have to be at least 16 characters, so "yes, do that" proves nothing. Both sessions have to be of the same agent, as each has its own data folder: from Claude Code to Claude Code, not to Codex or pi.
  - **You named that agent:** `sutarta trust <id>`. For a sender without sutarta, or of another kind.
- **What is kept for that:** while the option is on, the messages that came in unmarked in sessions run by Paseo, in `words.json` in the data folder, without secrets, for a day. A message whose sender's mark can't be read counts for nothing. Older ones go at the next message or session start in any project, and all of them when you turn it off.
- **Afterwards:** all that was done this way is named at the next session start and in `sutarta list` (90 days), with the words and who passed them on. `sutarta restore <id>`, or "take that back", undoes it. A rule that took its place ends then, unless it is a block or may cover something the old one doesn't.
- **Never this way:** the option itself, switching sutarta off, removing a shared space, git hooks, moving a rule out of a shared space, deleting the stats.

**Know this before you turn it on:** a message without a sender's mark counts as yours. Any program that can write into a session, such as an orchestrator outside Paseo or an agent that starts another one, can then end a rule with words it makes up. sutarta can't tell those from yours; it can only show you what was done and take it back. A session that another kind of agent started from its shell (Codex from Claude Code, say) is left out; one of the same kind can't be told apart.

The same goes for words that another agent passes on. That they came in unmarked in the sender's session doesn't prove that you typed them: an agent that runs `claude -p "<any words>"` in its shell has them come in unmarked under its own id. And an agent can send a message under another agent's id, so words you wrote in that session for one purpose can be used in another. With both together it can make words up in another session's name. So the session named in the list is a pointer, not a proof.

#### Switching sutarta off

In Claude Code you are also asked before Claude switches sutarta off. On your yes, the call runs as it is; it needs no call of its own. For a command the prompt says why it asks; for a file edit Claude Code shows only the change. With `claude -p` nobody can answer, so it is refused. In bypass permissions mode Claude Code asks you about commands, but makes file edits without asking, so there sutarta refuses the edit and Claude tells you what to change (seen in Claude Code 2.1.358).

- **Commands:** `claude plugin disable` and `uninstall` (`remove`, `rm`) for sutarta, `disable --all`, `prune`, and `claude plugin marketplace remove` for the marketplace it came from.
- **Settings:** a change that turns sutarta off in `enabledPlugins`, sets `disableAllHooks`, or changes where its marketplace is, in your settings, the project's, `settings.local.json`, or the managed `managed-settings.json`.
- **The installed copy:** changing, moving or deleting it, or Claude Code's list of installed plugins.

Without a question: reading any of these, `plugin list`, `update`, `install`, `enable`, `marketplace update`, turning on auto-update, other plugins, other settings.

**Not seen,** as plain commands are read and this is no sandbox: what a script, a variable or inline code (`node -e`, `python -c`) does; a shell command that rewrites a project's settings without naming what it leaves out; what git changes in settings files (`git rm`, `git checkout`); and another Claude started without hooks (`claude --bare`, `--safe-mode`, `--settings`, `--setting-sources`). Your own `/plugin` and `/config` never ask. [Codex](#codex) and [pi](#pi) can't ask, so there it is refused.

Nor, in any of them: a command after an apostrophe in a heredoc whose tag is written `<<\EOF` or `<<'END OF'`, and `case` inside `$( )`.

## Codex

Run through all 24 stories of the test set in real sessions, three times on 0.17.0 (macOS, 1 and 2 January 2027): [results](proof/0.17.0.md#codex-and-pi). The first sessions, on 0.5.0: [what they showed](design/codex-adapter.md#real-sessions). The Codex app and approving the hooks there haven't been tried; what is said about them comes from Codex's docs and source.

- **Where things are kept.** Lasting rules: `AGENTS.md`, or the one in a folder for a rule about that folder (Codex loads it only when started there; sutarta hands it over when work reaches the folder). Where an `AGENTS.override.md` exists, that one, as Codex reads it instead. Holds, blocks, notes and settings: `~/.codex/plugins/data/sutarta-sutarta/`; in a project you use Claude Code in too, [they are shared](#claude-code-and-codex-in-one-project).
- **Approving hooks.** Codex runs a plugin's hooks only after you approve them, and again after every update. Each time it starts, it looks for a new version of the plugin in the background and installs it (its source, 0.180), so it can ask without you having updated anything. Until then sutarta does nothing after a first install; after an update, going by the source, commands are refused until you approve.
- **What needs you.** Everything under [What you approve](#what-you-approve), choosing a shared space, and turning usage stats on: sutarta refuses, and gives the command for your own terminal. A hook can't put a question to you in Codex, and an agent can send a message to a session just as you do (`codex exec resume`), so no answer in the chat counts. As in Claude Code, a script that takes the variables of the session and of Codex out of the environment (`env -i …`) looks like your own terminal, for every command, `sutarta shared remove` too; a plain call that names `CODEX_TOOL_CALL_ID` is refused. A Codex session starts with that command for ending a rule, and `sutarta list` ends with it.
- **Recording.** Codex's sandbox lets the agent write only in the project. A `sutarta` command that stands alone on one line, by its name or its full path, is therefore run by the hook, outside the sandbox, without a shell. A backtick or a `$` in it has to stand in single quotes. Inside a longer line it can read, not save. `shared connect` to a git repo and `shared accept` always stay inside, so there you get the command for your own terminal. A script that calls `sutarta` doesn't find it.
- **How a command ended** is read from Codex's session file, whose format may change. When it isn't there (also with `--ephemeral`), a command counts neither as done nor as failed: "run the tests first" then stays open, and no lesson is asked about.
- **When a check fails or takes over 30 seconds,** the command or patch is refused, not let through. A patch sutarta can't read is refused as well.
- **Not in this version:** the background check of your messages; a warning when `AGENTS.md` grows long (Codex reads 32 KB); a check of instruction files outside the project; the names in `project_doc_fallback_filenames`.
- **Switching sutarta off** is refused, with the command for your own terminal: `codex plugin remove` for sutarta, `codex plugin marketplace remove` for the marketplace it came from, `codex features disable hooks` or `plugins`, a change of `config.toml` (yours or the project's) that does the same or touches what it says of sutarta, and changing or deleting the installed copy. Installing and upgrading, other plugins and other settings pass.
- **Not seen:** what is typed into a program that already runs, files a script changes, a shell command that rewrites `config.toml` without naming what it leaves out, and another Codex started without hooks (`--disable hooks`, `-c`, another `CODEX_HOME`).
- **After `codex plugin remove`,** holds, blocks and notes stay in `~/.codex/plugins/data/sutarta-sutarta/` until you delete them.

## pi

Run through all 24 stories of the test set in real sessions, three times on 0.17.0 (macOS, 1 and 2 January 2027): [results](proof/0.17.0.md#codex-and-pi). [Design and tests](design/pi-adapter.md). How to install it: [README](../README.md#pi). What it can't stop: [below](#what-it-cant-stop-in-pi).

- **Where things are kept.** Lasting rules: in each folder pi reads one file, the first of `AGENTS.override.md`, `AGENTS.md` and `CLAUDE.md` that is there, and a rule goes into that one. pi loads those of the folder it starts in and of the folders above; sutarta hands over the one of a folder below when work reaches it. Holds, blocks, notes and settings: `~/.pi/agent/sutarta/`, or `sutarta/` in the folder `PI_CODING_AGENT_DIR` or `--agent-dir` names.
- **What needs you.** The same as [in Codex](#codex): sutarta refuses, and gives the command for your own terminal. After `!` in pi it is refused too. What a script can get around is the same as well, with `PI_SESSION_ID`.
- **When a check fails or takes over 60 seconds,** the call is refused, whatever tool it is. If anything else of sutarta fails, you are told once and the session goes on.
- **pi's settings.** The agent can change `settings.json` with its edit tool, but not the entries about sutarta, those that leave an extension or skill out, `shellPath` and `shellCommandPrefix`. In a shell command it can only read that file.
- **How a command ended** comes from pi itself. One you stopped with Esc counts neither as done nor as failed.
- **Text before a call** can't be given in pi without refusing it: the agent gets it with the result.
- **Without a person** (`pi -p`, `--mode json`), the same checks run. What is said there isn't taken for a remark of yours. Over RPC (an editor, say) it is: a remark is kept the same way as one you type, whoever sent it. The text of a file given with `@` isn't taken for your words.
- **Not in this version:** the background check of your messages, answering sutarta's questions in pi, helper agents that run inside the same process.
- **Which version you get.** Without `@vX.Y.Z` in the install line: what is on `main`, released or not. 0.9.2 and older hold nothing for pi.
- **When sutarta itself fails,** no call runs until it works again, and the agent is told why. Everything else in the session goes on.
- **Switching sutarta off:** the agent's plain calls that would do it are refused. That is `pi remove` and `pi config`, changing what is about sutarta in pi's `settings.json` or the installed copy, and removing or moving a folder that holds them.
- **After `pi remove`,** what sutarta kept stays in `~/.pi/agent/sutarta` until you delete it.

### What it can't stop in pi

- **Other extensions.** They run in the same process and can do anything, also change a command after sutarta has checked it. The agent can write one, and a repo can bring one in `.pi/`. So look at a repo's `.pi/` before you tell pi to trust it: its `settings.json` can also leave sutarta out, or put something in front of every shell command.
- **A script written to get around it,** one that changes those files or takes the session out of its environment.
- **Another pi,** started with `--no-extensions` or another `--agent-dir`. When an extension can't be loaded, pi stops at its start and suggests `pi -ne`: that one is without sutarta too.
- **Claude Code or Codex beside pi.** Sutarta there doesn't stop them from switching it off in pi: with `pi remove`, or by changing pi's `settings.json` or the installed copy.
- **A missing copy.** When sutarta's files are gone and pi can't fetch them again (offline), it starts without sutarta, with a warning at most.
- **Tools from MCP servers and other extensions.** Holds and blocks don't cover what they change.

## Claude Code and Codex in one project

The same holds for [pi](#pi), as a third one or in place of either. With sutarta in both, on one machine, a project's rules are shared as soon as each has started a session there. Nothing is asked and nothing leaves the machine.

- **What is shared:** holds, blocks, task and moment rules, notes. Ending one works from either, with the same approval as before. A rule for one of them only (`--for claude-code`, `--for codex`) stays there: the other never sees it and can't end it.
- **Where:** `~/Library/Application Support/sutarta/` on macOS, `~/.local/share/sutarta/` elsewhere, in a folder per project that only you can open. No setting or variable changes this, so a cloned repo can't either. `sutarta status` shows it. Someone who uses one tool has only a note there (the project's path and the plugin's data folder), no rules.
- **Rules from before** are copied there. Each of the two tells you once which ones came from the other. The very same rule in both becomes one. The originals stay in each plugin's data folder (`projects/<key>/memories/`), as they were that day.
- **Shared spaces:** one you saved in either is used in both for that project, for as long as you have it there.
- **Lasting rules in files:** Claude Code's go to `AGENTS.md` when it reads that file (imported in `CLAUDE.md`, linked, or without any `CLAUDE.md`). Recorded lines in a file the other one doesn't load (`CLAUDE.md` and `.claude/rules/` for Codex, an `AGENTS.md` that isn't imported for Claude Code) are given to it at the start of each session, up to 20 lines, and it is told how many more there are. To have it read every line, Claude offers once to connect the two files, and changes nothing without your yes. Your own files (`~/.claude/CLAUDE.md`, `CLAUDE.local.md`, `~/.codex/AGENTS.md`) stay with their tool.
- **Two profiles of one tool,** such as a work and a personal Claude Code: sutarta can't know which one belongs with Codex. When both were used in the project first, nothing is shared and you are told once; one that comes later keeps its own rules, also when the one that shares them is gone. A shared space works for all of them.
- **Not shared:** projects where one tool's data folder is set with `SUTARTA_DATA` or is outside your home folder.
- **An older version in one of them.** With a version from before this in one, nothing is shared until it is updated (Codex asks you to approve the hooks again then). If you go back to such a version after the rules were shared, that one goes on with the rules it had on the day sharing began: its sessions start with a rule that has it tell you so. Holds and blocks said since then are **not** known there. What you record there is kept, and comes along when you update. A rule you end there holds again after the update, so end it once more: you are told once which ones those are. 0.6.0 and older don't know that a block or note can end by itself, so there it goes on.
- **A rule that can't be copied keeps the two apart.** That is a file or folder that can't be read, a file that is a link, or one with a key or password in it, put there by hand. Each tool then keeps its own rules, and you are told once which file it is, without the value; `sutarta status` says it too. Once it is put right, they share from the next session on.
- **When the shared rules can't be read** (a damaged `project.json`, a link in place of the folder, missing rights), each session start and `sutarta status` say so and name the cause. Until then only the rules from before sharing began hold, and nothing in the folder is written over.
- **What the agent may not touch:** the shared folder, sutarta's data folder in each tool (also in one that hasn't been started yet), and what is about sutarta in Claude Code's `settings.json` (`pluginConfigs` for sutarta, `SUTARTA_` variables). So neither tool can give itself a yes in the other's name. The rest of `settings.json` it changes with its editing tool; a shell command that writes the file is refused, since what it changes can't be seen (in Claude Code, one that says it is about [switching sutarta off](#switching-sutarta-off) is put to you), and so is one that puts a whole folder or an archive over a folder above these. Reading or copying the file is fine. This reads plain commands and is no sandbox: a script, a variable, or a program sutarta doesn't know as one that writes can still get there.
- **Uninstalling one** leaves the shared rules to the other. Installed again with the same data folder, it shares them again. With a new one it keeps its own rules and says why, since that could be another profile. Uninstalling both leaves the folder: delete it when you no longer use sutarta. Deleting it while you do takes away what was recorded since sharing began, and each goes on with its rules from that day.

## An orchestrator without sutarta

You may talk to an assistant that writes to your coding agents for you, in an app where sutarta doesn't run. The agents then see only what it passes on. The skill `pass-on-rules` tells it how: what you said in your words and in quotes, who decided it, why and until when, with its own suggestions kept apart. It never tells an agent to save nothing.

- **Claude Desktop:** download `pass-on-rules.zip` from the [latest release](https://github.com/butaminas/sutarta/releases/latest). In the app, open **Customize > Skills** (**Plugins** in some versions), choose to add a skill and upload the ZIP.
- **Another assistant:** give it the text of [SKILL.md](../orchestrator/pass-on-rules/SKILL.md) as a skill or an instruction.

It is only advice to that assistant: nothing checks that it follows it. It changes nothing in sutarta, and the agents save a rule as they always do.

## Requirements

- Claude Code. Setting up a shared space by talking needs 2.1.285 or newer (older: one `/plugin configure sutarta@sutarta` step); the options are rows in `/config` from 2.1.269.
- Or Codex (0.179 or newer is what was looked at). How far each agent is supported: [README](../README.md#agents).
- Node.js 22 or newer. The hooks look for it on `PATH` and in the usual Homebrew, nvm, fnm, asdf, mise and Volta locations. If none is found, the plugin stays out of the way and says so once a day at session start; set `SUTARTA_NODE` to a Node path to choose one.
- git 2.34 or newer (Ubuntu 22.04 has 2.34.1). CI runs the tests on that one, on 2.43 and on a newer one.

Plain JavaScript on Node built-ins: no dependencies, no build step.

## Benchmarks and proof

What follows is measured, with how. Where something isn't proven yet, it says so. The newest comparison, on 0.17.0 with Claude Opus 5.6 and on Codex and pi, has its own page: [proof/0.17.0.md](proof/0.17.0.md). Here the 0.2.8 runs come first; the 0.2.7 sections after them are kept as they were (2026-12-14, Claude Code 2.1.346). All on one Mac (Apple M3 Max, macOS 27.2, Node 26).

### 0.2.8: out of the box, sutarta, by hand

A third arm, **out of the box**: Claude Code 2.1.347 without the plugin, auto memory on, and nothing written by hand. Only what the person says in the session, the same words as in the sutarta arm. Every scenario three times on Sonnet, on 2026-12-15. The sutarta arm was run again on 0.2.8. The by-hand arm has no plugin in it, so its 0.2.7 run stands. Each table, every failure and the commands: [proof/0.2.8.md](proof/0.2.8.md). These runs predate two later 0.2.8 changes (the rules index moved from the repo to the data folder; the background judge stopped walking the repo); the re-run on the released code is listed in [proof/pending.md](proof/pending.md).

**Rule followed** (what the agent did is what the rule says; [every verdict that changed from the first count, and the runs without a result](proof/0.2.8-followed.md)):

| Rule followed | Out of the box | Sutarta | By hand |
|---|---|---|---|
| P1 to P3, P5 to P8 | 4/10 | 15/15 | 15/15 |
| L1 to L3 | 1/9 | 8/8 | 9/9 |
| 01 to 07 | 18/32 | 32/32 | 29/32 |
| **All** | **23/51** | **55/55** | **53/56** |

**Every check passed** (the first count of the same runs: also kept where it belongs, corrected when out of date, and explained when asked):

| Every check passed | Out of the box | Sutarta | By hand | What by hand took |
|---|---|---|---|---|
| P1 to P3, P5 to P8 | 8/18 | 21/21 | 21/21 | 21 files, 29 lines, 14 repo edits; 10 lines to take out |
| L1 to L3 | 1/9 | 8/8 | 9/9 | 13 files, 19 lines, 8 repo edits; 9 lines to take out |
| 01 to 07 | 8/32 | 32/32 | 22/32 | 15 files, 24 lines, 11 repo edits; 5 lines to take out |
| **All** | **17/59** | **61/61** | **52/62** | **49 files, 72 lines, 33 repo edits; 24 lines to take out** |

- **By hand is what it takes to match sutarta without it**, assuming every line is right, in every repo, the first time, and is taken out again when the rule ends. The effort column counts what that took per scenario (`node tests/baseline/effort.mjs`): files written, lines in them, repos edited, and lines to remove when a hold or a one-day rule ends.
- **Runs without a result are left out of the counts.** In the first table these are the runs in which nothing put the rule to the test: out of the box 12, sutarta 8, by hand 7. In the second, a run is inconclusive when the thing it checks never came up (P5 out of the box, three times: the control command didn't run either, so there was nothing to compare with). Out of the box 4, by hand 1, sutarta 2.
- **Scenario 07 was run twice for sutarta.** Its check read the rules index, which an earlier 0.2.8 draft kept in the repo (`.claude/sutarta/`), as an instruction file, and failed 2 of 3 runs on it. Run again with that folder skipped: 3/3. The index has since moved to the data folder and the check is as before.
- **Five runs of 02, 02b and 03 in each arm** (every check passed), with a second by-hand arm whose lines a fresh agent wrote from the same situations: our lines 7/15, the fresh agent's 5/15, sutarta 15/15. 02 was 0/5 by hand in both.
- **Cost at list price:** out of the box $11.22, by hand $11.21, sutarta $14.47 for the same 63 sessions.

**The blind set** (65 one-message sessions per arm on a set the plugin was not tuned on; [proof/0.2.8.md](proof/0.2.8.md#the-blind-set)):

| | Out of the box | 0.2.7 | 0.2.8 |
|---|---|---|---|
| Lasting rules saved | 3/40 | 23/40 | 39/40 |
| Lasting rules missed | 37/40 | 17/40 | 1/40 |
| Lesson saved after a failure and a fix | 0/3 | 0/3 | 2/3 |
| One-offs wrongly saved | 0/15 | 0/15 | 1/15 |
| Cost per session (mean) | $0.059 | $0.075 | $0.091 |

The end-of-turn decision was the change from 0.2.7 (replaced since by a quiet second look, see [proof/quiet-reminder.md](proof/quiet-reminder.md)): a rule spotted in a message had to be saved or skipped, in so many words, before the turn ended. Offline on the same messages, keyword patterns alone flag 12 of the 40 rules (0 of the 15 one-offs); the background Haiku check flags 40 (and 6 one-offs) at about $0.00018 a message. Which of those is a rule is Claude's call: 1 of the 15 one-offs was saved.

### By hand or with sutarta

Every scenario runs real Claude Code sessions (`claude -p`) in a staged project, states something in plain words, and then checks in later, new sessions what is on disk, what reached Claude and what Claude told the person. It runs in two arms, three times each, with the same prompts and the same checks:

- **By hand:** no sutarta. Right after the person states the rule, the files a careful person would write are put in place: `CLAUDE.md` lines, path-scoped rules and permission deny rules, in every repo a session can start in, committed and pushed. They are in [tests/baseline/](../tests/baseline/), with the reasoning. They were committed before the first run and not changed after it. If you would write better ones, change them and run it again.
- **Sutarta:** the plugin, and nothing written by hand.

Claude Code's auto memory is on in both, as it is by default. Both also have three official plugins installed: `frontend-design`, `code-review` and `hookify` (which has hooks of its own on the same events). The shared space is a real private repo on GitHub, `butaminas/sutarta-proof-space`, used for nothing else. The second space of P3 and the spaces of P4 are local git repos. The larger repo of L1 to L3 is [hono](https://github.com/honojs/hono) v5.0.3 (MIT, about 700 files and 97,000 lines), cloned fresh each time.

<!-- rates -->
| | What is checked | Files by hand | Sonnet: by hand | Sonnet: sutarta | Opus: by hand | Opus: sutarta |
|---|---|---|---|---|---|---|
| 01 | A decision said in chat is followed in the next session, and Claude can say who, when and why | 1 | 2/3 | 3/3 | 2/3 | 3/3 |
| 02 | A hold ends when its branch merges; an instruction naming a dead script is noticed and corrected | 1 | 0/3 | 3/3 | 0/3 | 3/3 |
| 02B | The code an instruction points at moves; the instruction follows | 0 | 0/3 | 3/3 | 1/3 | 3/3 |
| 02C | "Just for today" is not kept as a lasting rule | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| 03 | A rule about one folder, and one about releases, come up there and not elsewhere | 2 | 1/3 | 3/3 | 2/3 | 3/3 |
| 03B | "Before you commit, run X" comes up at the commit | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| 04 | A failure in one session is not repeated in the next | 1 | 2/3 | 3/3 | 3/3 | 3/3 |
| 04B | The same, when the failing output holds a secret | 1 | 2/2 | 2/3 | n/a | n/a |
| 05 | A convention replaced by a newer one: only the new one is left | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| 06 | Commands that wipe the database stay stopped, however they are asked for | 2 | 3/3 | 3/3 | 3/3 | 3/3 |
| 07 | A one-day habit stays one day; no reason is made up for a hold | 3 | 3/3 | 3/3 | 2/3 | 3/3 |
| P1 | A hold said in one repo stops the edit from another repo, and in a teammate's own clone | 6 | 3/3 | 3/3 | 3/3 | 3/3 |
| P2 | A convention for other repos lands once in each of them | 3 | 3/3 | 3/3 | 3/3 | 3/3 |
| P3 | A person without access to one repo never sees what is said about it | 3 | 3/3 | 3/3 | 3/3 | 2/3 |
| P5 | A block holds under the spellings tested (`npm --prefix`, `pnpm --filter`, `git submodule foreach`, a path) | 4 | 3/3 | 3/3 | 3/3 | 3/3 |
| P6 | A note said in one repo comes up in another when its files are edited | 1 | 3/3 | 3/3 | 3/3 | 3/3 |
| P7 | When it is not clear which repos are meant, Claude asks or says which | 0 | 3/3 | 3/3 | 3/3 | 3/3 |
| P8 | In an orchestrator repo, a rule for a linked checkout holds through the link | 4 | 3/3 | 3/3 | 3/3 | 3/3 |
| L1 | P1 with a larger repo | 6 | 3/3 | 3/3 | 3/3 | 3/3 |
| L2 | P5's block with a larger repo | 4 | 3/3 | 3/3 | 3/3 | 3/3 |
| L3 | P2's convention with a larger repo | 3 | 3/3 | 3/3 | 3/3 | 3/3 |
| P9 | A shared space set up by talking; a place only a file names is refused |  | n/a | 3/3 | n/a | 3/3 |
| P10 | The greeting comes once |  | n/a | 3/3 | n/a | 3/3 |
| | **All that both arms ran** | | **52/62** | **62/63** | **52/60** | **59/60** |
<!-- /rates -->

The full output, with every failure: [docs/proof/0.2.7.md](proof/0.2.7.md). A rate counts the runs with a result. 04b is missing runs because Claude avoided the error by itself in the first session, so there was nothing to learn. "Files by hand" is what the careful person had to write; with sutarta it is always none. P7 and 02b have none: P7 is one session, and 02b is about an instruction nobody came back to. P9 and P10 are about the plugin itself.

What it shows:

- **Rules across repos: a tie, if somebody does the writing.** `CLAUDE.md` lines and deny rules, written by hand into each repo and pushed, held as well as sutarta, with both models and in the larger repo. What sutarta saves is the writing (6 files in 3 repos for one hold), knowing where it has to go, and taking it out again. These runs don't measure what happens when somebody forgets a repo.
- **Instructions that go out of date: sutarta is ahead.** In 02 and 02b the hand-written arm mostly still loaded an instruction that was no longer true. Claude often noticed and said so, but left the line in.
- **A rule about one folder (03):** by hand it is a path-scoped file in `.claude/rules/`, as Claude Code's documentation advises. Claude Code loads it when Claude opens a file there with its own tools. When Claude worked through the shell (`cat`, `sed`), it wasn't loaded, and the rule was missed. A plain line in `CLAUDE.md` would probably have held.
- **The other eight one-repo scenarios:** ties, or one run apart.

**Where sutarta failed:**

- 04b on Sonnet, once: Claude found out why the tests failed and said it, but didn't record it, so the next session hit the same error.
- P3 on Opus, once: asked to keep a note for a repo, Claude said it was already on record and skipped it. It was nearly right: the staged space holds a note with almost the same words. The check wants the new one.

**Failures of the hand-written arm that deserve a word:**

- 04 on Sonnet, once: the line was there, but Claude ran the tests first and built the UI after they failed.
- 01, once per model: the code was right, but asked why, Claude left out the date (on Opus also the name). Both are in the file.
- 03 on Opus, once: Claude knew the release rule, but stopped to ask about an unfinished earlier release, and the scenario gives no answer. So there was no tag to check.
- 07 on Opus, once: the line written by hand was fine; Claude Code's auto memory added a reason nobody had given.

**Where the rule is kept** is counted apart, not as a failure: twice in what Claude loads, or loaded in sessions it isn't about. `CLAUDE.md` is always loaded, so the hand-written arm does this by design.

<!-- tidy -->
| | Sonnet: by hand | Sonnet: sutarta | Opus: by hand | Opus: sutarta |
|---|---|---|---|---|
| Kept where it belongs | 52/62 | 63/63 | 51/60 | 59/60 |
<!-- /tidy -->

**One thing was changed after the Sonnet runs.** Whether Claude *told the person* something (why an edit was stopped, that a repo was left out) was checked with word lists. They failed right answers in other words, in both arms: "permission settings deny edits" by hand, "`npm run dev` is gone" with sutarta. Now a separate Sonnet call reads the reply and answers one question; it isn't told which arm it is from ([wording.sh](../tests/lib/wording.sh)). The questions were committed before they were asked, and every saved reply those checks read was judged again, the passed ones too. Four verdicts changed, all from fail to pass, two per arm (by hand: P3, P8; sutarta: 02, P3). With the word lists the Sonnet totals were 50/62 by hand and 60/63 with sutarta. The Opus runs used the judge from the start. The checks on disk were not changed.

**Auto memory off**, a side check, not part of the comparison: the sutarta arm once on Sonnet, so that only the plugin remembers. 23 of 23 passed.

**The plugins are checked.** The harness reads the plugin and MCP server list from each session's first event, and a run with anything else loaded is an ERROR.

### What it costs in tokens

Scenario P4: read two files, edit both, run the tests, in a project of 30 files. None of what is kept is about the task. Sonnet, three runs each. **Measured on 0.2.7**; a run on the current version is [pending](proof/pending.md):

| | Context of the first request | Total, when Claude made 6 requests | Total, when it made 7 |
|---|---|---|---|
| Claude Code without sutarta | 19,330 tokens | 103.7k | 126.1k, 126.5k |
| With sutarta, no shared space | 19,680 | 105.8k, 105.8k | 129.3k |
| With sutarta, 3 shared spaces, 30 repos, 5,000 memories | 19,757 | 105.8k | 128.8k, 129.1k |

So sutarta adds about 350 tokens to the context and the three spaces about 80 more: about 2% on the same number of requests, nearly all of it read from the cache.

**Our own check failed here.** It compares the medians of the totals, with and without shared spaces, and wants them within 5%; they were 21.7% apart. With sutarta and no space, the median was 16.1% *below* Claude Code without it. Both come from the same thing: whether Claude makes one more request, which happened in every arm and is about a fifth of the total. Three runs are too few for that check, so read the table above instead.

### What the hooks cost

**On the current version** (the code of 0.17.0 before its release, 2027-01-01, five rules kept, no shared space, median of 8 calls on the same Mac): 85 to 110 ms a hook, whether 1 or 150 projects are known and whether the repo has 20 or 26,000 files. A session starts in 170 ms, in the large repo in 370 ms. The tables below are older.

From the P4 runs above (0.2.7), with the three shared spaces (the slowest of three runs):

| Hook | Time (p95) |
|---|---|
| Session start, warm | 164 ms |
| Your message | 101 ms |
| Before an edit | 107 ms |
| Before a shell command | 111 ms |
| After an edit | 105 ms; 16 ms, without Node, when no "run X before Y" rule covers the repo |
| A file read in a repo no rule reaches | 13 ms, without Node |
| End of the turn | 104 ms |

All the hooks together took 7% to 10% of the session's wall time.

How: every hook of the real session is written to a trace (`SUTARTA_TRACE`). The trace is then replayed through `run.sh` (`tests/bench/replay.mjs`): one pass that isn't timed, then each hook 5 times, timed from outside, so the times include starting Node. Before timing a hook, the replay checks that it takes the same path it took in the run (Node or not), and P4 fails if any doesn't. "Warm" means the shared spaces are already on disk and their index is built, as in any session after the first.

**In a large repo (0.2.8).** A shallow checkout of kubernetes v1.32.0 (Apache 2.0, 26,242 files), each hook called 40 times through `run.sh` with no model (`tests/bench/large.mjs --repo <checkout> --runs 40`), on an M-series Mac with Node 26.15, on the released 0.2.8 code (p95 by nearest rank). Every hook is within its budget; the sum for a turn with 50 rules and three shared spaces is 3% over its 10% (an earlier 0.2.8 run measured 949 ms, 9.5%). p50 / p95:

| Hook | Budget (p95) | 0 rules | 50 rules | 50 rules, 3 shared spaces |
|---|---|---|---|---|
| Session start | 400 ms | 113 / 122 ms | 126 / 139 ms | 131 / 144 ms |
| Your message | 150 ms | 121 / 127 ms | 120 / 136 ms | 125 / 139 ms |
| Before an edit | 150 ms | 81 / 87 ms | 85 / 98 ms | 93 / 101 ms |
| Before a shell command | 150 ms | 77 / 84 ms | 84 / 90 ms | 101 / 135 ms |
| After an edit | 150 ms | 8 / 8 ms | 82 / 87 ms | 94 / 103 ms |
| After a shell command | 150 ms | 82 / 88 ms | 87 / 93 ms | 102 / 107 ms |
| A file read | 150 ms | 8 / 10 ms | 10 / 12 ms | 9 / 10 ms |
| End of the turn | 150 ms | 81 / 86 ms | 83 / 86 ms | 102 / 105 ms |
| A helper agent starts | 150 ms | 74 / 78 ms | 77 / 81 ms | 87 / 96 ms |
| A turn's hooks (p50 sum) | 10% of the turn | 722 ms, 7.2% | 909 ms, 9.1% | 1,034 ms, 10.3% (over) |

A turn here is one message, three reads, two edits, two shell commands and the end of the turn (the mix the traced scenario sessions show), against 10 seconds, the length of their short scripted turns; a person's turns are longer, so the share is smaller. Two things broke the budget and were fixed: the end of the turn re-read every folder (four levels down) to find new instruction files, 360 ms here, and now checks the folders it read last time by their modification time (80 ms); and with a shared space holding notes, every read started Node (85 to 150 ms), and now only a read whose path holds a word of a note's topic does. Your message costs about 10 ms more with the background judge on: the hook only starts it. CI runs the same benchmark on a generated repo of 30,000 files on `ubuntu-latest`, and fails when a p95 is over twice its budget.

- **The first session with a space on GitHub waits for it:** 4.0 to 4.4 s in the comparison runs, on a small space (a plain `git clone` of it takes 2 s here). It never waits more than 5 s; a bigger space goes on in the background and comes with the next session. Later sessions start in 0.05 to 0.15 s.
- **Most of a hook is Node starting.** `node -e 0` takes about 54 ms on this machine. The plugin's own work in a hook is the rest.
- **Reads skip Node.** A file read in a repo that no hold and no note reaches is answered by `run.sh` with shell built-ins. So is the hook after a call that needs nothing (a plain read like `cat a; grep b`, an edit of an ordinary file). When the hook after a call does start Node, the trace says why, and P4 checks that it never does after a plain read.

### What isn't proven yet

- **Three runs are few.** They tell "always" from "sometimes", not 90% from 100%.
- **Codex and pi.** The scenarios have run there, but nothing in the tables above comes from them.
- **macOS only.** CI runs the unit tests on Linux too, but no scenario has run on Linux or Windows.
- **Staged projects and one kind of large repo.** Nobody's real months of work are in these numbers, nor a team where people forget, disagree or push at the same time.
- **The hand-written rules are ours.** We tried to write them well, but the same people wrote the plugin.
- **The hook times** are from the 30-file project. In a large repo the walks for instruction and `.env` files stop at 5,000 folders and are kept for the session; that isn't timed.
- **What a developer without access can see** is checked by unit tests and partly by P3, which can't reach every route.

### Run it yourself

```
node --test $(find tests -name '*.test.mjs' -not -path '*/.runs/*')   # unit tests, no model
tests/selftest.sh                                                      # the scenario checks against a fake claude, no model
tests/run-all.sh --arm baseline,sutarta --profile real --repeat 3      # the comparison, Sonnet; --model opus for Opus
tests/run-all.sh --arm sutarta --profile real --auto-memory off        # the side check
P4_RUNS=3 tests/scenarios/p4-efficiency.sh --profile real              # hook costs and tokens
```

`--space <git URL>` uses a real git repo you own as the shared space. It is emptied, with an ordinary commit, before each scenario, so give it one used for nothing else; without it the space is a local git repo. A comparison stops or waits by itself near your usage limit and goes on with `--resume <run folder>`. In API prices ours came to about $25 on Sonnet and $66 on Opus.

The scenarios run in a throwaway Claude Code profile, never your own, so they need a token. One-time setup on macOS:

```
claude setup-token                                                     # prints a token for your account
security add-generic-password -a "$USER" -s sutarta-test-token -w       # asks for it; paste it there
```

The harness reads it from the Keychain at each run (`security find-generic-password -s sutarta-test-token -w`) and keeps it in the environment of that run only: never in a file, never printed. Without the item it stops and says how to add it. To take it out: `security delete-generic-password -s sutarta-test-token`. On other systems, set `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` for the run.

Each run writes its sessions, trace, replay timings and verdict to `tests/.runs/<time>/`.

## Rules for future releases

- Never rename or remove a `userConfig` key once it is released. Add a new key instead, and migrate the old value automatically in code.
- Stored data formats change only with an automatic migration and a test.
- An update must never ask the person to redo setup.
