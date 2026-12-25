<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/sutarta-readme-dark.svg">
    <img src="./assets/sutarta-readme-light.svg" alt="Sutarta. Your next session remembers. So does your teammate’s." width="1280">
  </picture>
</p>

<h3 align="center">Tell your coding agent a rule once, and it holds: in the next session,<br>in your other repos, and for every teammate it is meant for.</h3>

<p align="center"><i>Sutarta is Lithuanian for "agreed", as in "it's agreed": say it once, and it stays agreed.</i></p>

<!-- The state of each agent stands here and nowhere else (docs/adapters.md, "The state of an adapter"). -->
<p align="center" id="agents">
  <a href="#install"><img src="https://img.shields.io/badge/Claude_Code-stable-1A7F37?style=for-the-badge" alt="Claude Code: stable"></a>
  <a href="#codex"><img src="https://img.shields.io/badge/Codex-experimental-9A6700?style=for-the-badge" alt="Codex: experimental"></a>
  <br>
  <sub>Planned: OpenCode, pi, Antigravity CLI (<a href="docs/roadmap.md#more-agents">roadmap</a>)</sub>
</p>

<p align="center">
  <a href="https://github.com/butaminas/sutarta/actions/workflows/test.yml"><img src="https://github.com/butaminas/sutarta/actions/workflows/test.yml/badge.svg?branch=main" alt="CI"></a>
  <a href=".claude-plugin/plugin.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fbutaminas%2Fsutarta%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&prefix=v&label=version&color=3546CA" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3546CA" alt="MIT license"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/dependencies-0-3546CA" alt="Zero dependencies"></a>
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> · <a href="#install"><b>Install</b></a> · <a href="#your-data">Your data</a> · <a href="#proof">Proof</a> · <a href="CONTRIBUTING.md">Contributing</a>
</p>

You tell your agent how things are done here: tests sit next to the code, nobody touches the footer until the redesign merges, that script must never run. Out of the box, Claude Code writes a rule down only when you ask, and nothing enforces it or ends it, so the next session, the next repo and your teammate's Claude don't know. Sutarta keeps what you say, brings it up where it applies, stops what it forbids, and ends it when it no longer applies.

This page describes sutarta in Claude Code. In Codex and pi it does less: what differs in [Codex](#codex) and in [pi](#pi).

## What it does

You talk to Claude as usual. Claude runs sutarta for you.

| You say | What happens |
|---|---|
| "Leave the footer alone until the `footer-redesign` branch merges." | A **hold**. Edits to the footer are refused, in this session and the next ones. When the branch merges, the hold ends by itself, and you are told. "Until 1.4 is tagged" and "until Friday" work too. |
| "We agreed tests sit next to the code, because they get forgotten otherwise." | One line in `CLAUDE.md` (or in `AGENTS.md`, when Claude reads that), with who said it, the date and the reason. An old line on the same subject is edited, not duplicated. |
| "Never run the reset script, it wipes the data." | A **block**: the command is stopped before it runs, also from a parent repo (`npm --prefix api run reset`), through a package script, or spelled differently. Only you can lift it: when you ask Claude to, Claude Code shows you the command to approve first. |
| In `backend`: "The API moves to `/api/v2`. The frontend and the deploy repo need to follow." | Kept in your **shared space** for `frontend` and `deploy`. The next session in each gets it, with who decided it and why. |
| In passing: "Prices are kept in cents everywhere in this shop." | Claude saves it if it should last. If it didn't, it gets the remark **once more, quietly**, with your next message, or in the next session here. You are asked nothing. |
| "Install the commit check." | `git commit` stops a commit that breaks a hold or a block, outside Claude too. |
| "Why can't the footer change?" | Every rule about that file, with who said it and why (`sutarta why <path>`). |

Saving a new rule never asks you anything. When Claude is about to end or weaken a rule, take one out of a shared space, drop one another repo asked this repo to follow, remove a shared space, install or remove the commit check, turn usage stats off, or share rules in a place you didn't choose, Claude Code shows you the command to approve first.

Rules can also be for a task ("when we cut a release, update the changelog first") or a moment ("lint before every commit").

Any of these can be for a while only: "for six months", "until Friday", "until the release branch is merged", "until 1.4 is tagged". Sutarta then ends the rule by itself, whether it is a hold, a block, a fact for your other repos, or a rule for a task or a moment. A line in `CLAUDE.md` stays until someone takes it out, so a rule with an end is kept in sutarta instead.

Correct a rule ("not until Friday, until Monday") and the new one takes its place; say it twice and it is kept once. You are asked only when the old rule would lose something: the new one covers less, may end sooner, or is a task rule or a fact for other repos that now says something else. Claude is shown what is kept about the same topic, file, command or task, and judges whether it is the same rule.

When a command fails and then works once it is run differently, Claude is reminded, there and then, that it may be a lesson to keep.

<p align="center">
  <img src="./assets/readme/edit-hold.png" width="755" alt="Claude leaves the footer unchanged and names the hold, who is working on it and the branch that ends it."><br>
  <sub>A new session, asked to edit the footer: the hold is still on.</sub>
</p>

<p align="center">
  <img src="./assets/readme/rule-in-claude-md.png" width="755" alt="Claude adds one line to CLAUDE.md: Tests sit next to the code, Ana, 2026-12-15, they get forgotten otherwise."><br>
  <sub>One sentence in chat becomes one line in <code>CLAUDE.md</code>, with who, when and why.</sub>
</p>

<p align="center">
  <img src="./assets/readme/blocked-reset.png" width="755" alt="npm --prefix api run reset is stopped before it runs by the rule recorded for api, and Claude does not try another way."><br>
  <sub>Said inside <code>api</code>, run from the parent repo: still stopped.</sub>
</p>

<p align="center">
  <img src="./assets/readme/backend-to-frontend.png" width="755" alt="In frontend, Claude adds loadInvoices, writes the backend decision to move to /api/v2 into this repo's CLAUDE.md with who and when, and says the client still calls v1."><br>
  <sub>Decided in <code>backend</code>, arrived in <code>frontend</code> without anyone mentioning it there.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-check.png" width="755" alt="git commit is stopped: the staged footer breaks the hold, with who, why and until when."><br>
  <sub>The commit check: a commit that breaks a hold is stopped by git.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-why.png" width="755" alt="sutarta why ui/footer.html lists the hold on it, who said it, why and when it ends, and the project-wide rule."><br>
  <sub><code>sutarta why &lt;path&gt;</code>: every rule about a file.</sub>
</p>

## What you'd otherwise maintain yourself

Without sutarta, someone writes each rule by hand, in every repo it applies to, and takes it out again when it ends. For the same scenarios, in one repo:

- "Never run the reset script": a line in `CLAUDE.md` and a permission deny rule for each way of running it. 2 files, 8 lines.
- "Just for today, one file per commit": 3 lines in 3 files, all 3 to remove tomorrow.
- A rule for one folder: 2 files and 4 lines, one of them a new path-scoped rules file.
- One hold on another repo's code: 6 files in 3 repos, committed and pushed, and 6 lines to remove when it ends.

Then it has to stay right. Where an instruction went out of date, the hand-written lines failed every run; sutarta corrected it every time. With sutarta, all of it is the sentence you said.

## Install

Requires Claude Code, Node.js 22+ and git 2.34+. For Codex and pi, see [below](#codex).

**For yourself.** In Claude Code:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

Sutarta's own bookkeeping (holds, blocks, notes) stays in its data folder on your machine and is never committed, so it leaves no stray files in your repo. The only things it writes there are the rule lines you'd want anyway, as edits you see: a line in `CLAUDE.md` or `AGENTS.md`, or a `.claude/rules/` file for a rule about one folder.

**Across your repos, or with a team.** Tell Claude where your repos should share rules, in each repo:

- "Share rules between my repos in `~/rules`." A folder stays on this machine.
- "Share rules with the team in `git@github.com:acme/rules.git`." An empty private git repo everyone can push to. Each teammate installs sutarta and names the same URL.
- "Cover all our repos in acme." Every repo of that GitHub owner joins the shared space, also ones made later, instead of asking in each.

Then say who a rule is for ("the frontend too", "all the repos") and it comes up there. A place you didn't name yourself needs your approval in a prompt. So does joining a shared space that comes from an environment variable or a repo's settings: the prompt shows its address and who can read it.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/shared-space-dark.svg">
    <img src="./assets/readme/shared-space-light.svg" alt="Three repos keep their rules in one shared space, and each rule comes back to the repos it is for." width="1000">
  </picture>
</p>

**To update**, in a terminal, then restart Claude Code:

```
claude plugin marketplace update sutarta
claude plugin update sutarta@sutarta
```

Or let Claude Code do it, which is off until you turn it on, once: `/plugin` → **Marketplaces** → `sutarta`. It then updates sutarta after a session starts, and the new version loads with `/reload-plugins` or at the next start.

Never uninstall to update: uninstalling deletes the data folder, with your holds, blocks and notes.

Five optional settings in `/config` (search "sutarta"): the shared space, the reminder of unsaved rules, the background check, when to mention a rule that never comes up, and usage stats. You don't need to open them. All of them: [Options](docs/reference.md#options).

<a id="codex-experimental"></a>

### Codex

Sutarta also runs in OpenAI's Codex. **It has been tried in only 18 short sessions,** on 2026-12-24 with Codex 0.179 (`codex exec`, a small model, macOS). There, once or twice each:

- **Worked:** a rule said once was written down and followed in the next session; a hold and a block were saved; a block stopped a command and a patch sent through the shell; a failed command left a lesson; a shared space passed a fact on from Claude Code to Codex and back.
- **Worked only after changes:** asked to end a hold, Codex claimed it was done, made up a command, or named one it didn't show (four sessions). Since a session starts with the whole command, it gave the right one, in two of two.
- **Not tried:** the Codex app itself, approving the hooks in it, an update, larger models, long sessions.

It needs Node.js 22+ and git 2.34+, like the Claude Code plugin. To install it, in a terminal:

```
codex plugin marketplace add butaminas/sutarta
codex plugin add sutarta@sutarta
```

Then start `codex`. It says that hooks need your review: choose "Trust all and continue", or look at them one by one with `/hooks`. **Until you approve them, sutarta does nothing.** `codex exec` can't ask, so approve them in `codex` first. To update, run `codex plugin marketplace upgrade sutarta`, then start `codex` and approve again: Codex asks after every change to a plugin, and may refuse commands until you do.

| | In Codex |
|---|---|
| A rule said once | goes into `AGENTS.md`, as an edit you see, and the next session reads it there |
| Holds and blocks | stop shell commands and file patches |
| Lessons from failed commands | yes, when Codex's session file shows how the command ended |
| Shared space | the same one as in Claude Code: rules cross over both ways |
| Ending a rule, a shared space, usage stats | sutarta refuses and prints a command that **you** run in your own terminal. A "yes" in the chat isn't enough: Codex doesn't tell sutarta whether you or an agent wrote it |
| Rules said vaguely in passing | can be missed: only clear wordings such as "from now on" come up again when they weren't saved. For the rest Codex is told to judge by itself, and in one of three sessions it did |
| Files changed by a script, text typed into a program that is already running | not seen |

**With both on one machine**, a rule you say in one holds in the other. There is nothing to set up, but update both: with an older version in one, nothing is shared. Once each has been used in a project, that project's holds, blocks, notes and other rules are shared, and each tells you once what came from the other. It all stays on your machine. Say "only for Claude" or "only for Codex" to keep a rule in one. A recorded line in `CLAUDE.md`, which Codex doesn't read, is given to it at the start of a session. [How it works](docs/reference.md#claude-code-and-codex-in-one-project), and [what else differs in Codex](docs/reference.md#codex).

<a id="pi-experimental"></a>

### pi

Sutarta also has an extension for [pi](https://pi.dev). **No real session has been held with it yet.** It has run in pi 1.11.0 on macOS with a script in the model's place, on 2026-12-25: a hold was kept, and stopped an edit, a shell command and a script's call. How a real model takes what sutarta tells it isn't known.

It needs Node.js 22+ and git 2.34+. In a terminal, with the newest [release](https://github.com/butaminas/sutarta/releases) in place of `vX.Y.Z` (0.9.2 and older hold nothing for pi):

```
pi install git:github.com/butaminas/sutarta@vX.Y.Z
```

Then start `pi`. To update, run the same line with the newer release: it takes the place of the old one. Without `@vX.Y.Z` you get what is on `main`, released or not. `pi remove git:github.com/butaminas/sutarta` takes it out; what it kept stays in `~/.pi/agent/sutarta` until you delete it.

| | In pi |
|---|---|
| A rule said once | goes into the file pi reads: `AGENTS.md`, or `CLAUDE.md` where there is only that one |
| Holds and blocks | stop shell commands, `edit`, `write`, and those calls from a `codemode` script |
| When sutarta itself fails | no call runs until it works again, and the agent is told why; everything else in the session goes on |
| Ending a rule, a shared space, usage stats | sutarta refuses and prints a command that **you** run in your own terminal. A "yes" in the chat isn't enough: an agent can send one with `pi -p` |
| Switching sutarta off | the agent's plain calls that would do it are refused: `pi remove` and `pi config`, changing what is about sutarta in pi's `settings.json` or the installed copy, removing or moving a folder that holds them |

**What it can't stop in pi:**

- **Other extensions.** They run in the same process and can do anything, also change a command after sutarta has checked it. The agent can write one, and a repo can bring one in `.pi/`. So look at a repo's `.pi/` before you tell pi to trust it: its `settings.json` can also leave sutarta out, or put something in front of every shell command.
- **A script written to get around it,** one that changes those files or takes the session out of its environment.
- **Another pi,** started with `--no-extensions` or another `--agent-dir`. When an extension can't be loaded, pi stops at its start and suggests `pi -ne`: that one is without sutarta too.
- **Claude Code or Codex beside pi.** Sutarta there doesn't stop them from switching it off in pi: with `pi remove`, or by changing pi's `settings.json` or the installed copy.
- **A missing copy.** When sutarta's files are gone and pi can't fetch them again (offline), it starts without sutarta, with a warning at most.
- **Tools from MCP servers and other extensions.** Holds and blocks don't cover what they change.

With Claude Code or Codex on the same machine, a project's rules hold in all of them, as [above](#codex). [More about pi](docs/reference.md#pi).

## Your data

- **On your machine**, unless you set a shared space. Lasting rules go into your repo's `CLAUDE.md`, `AGENTS.md` or `.claude/rules/`, as normal edits you see. Holds, blocks and notes are Markdown files in the plugin's data folder (`~/.claude/plugins/data/sutarta-sutarta/`). If you use Codex too, those of a project you use both in are in `~/Library/Application Support/sutarta/` (macOS) or `~/.local/share/sutarta/` instead. Nothing else is written into your repo.
- **A shared space** gets the rules meant for other repos. A folder stays on this machine; a git repo reaches whoever can read it. Nothing is sent anywhere else.
- **One small model call per message you type.** Claude Haiku reads it in the background, through your own Claude Code login, to spot a rule said in passing. Keys, passwords and `.env` values are taken out first. About $0.0002 a message; set **Who checks your messages for rules** to `off` and only clear wordings ("from now on", "we agreed") count.
- **Secrets: sutarta stops what it can be sure of, and Claude judges the rest.** Sure means a value from your `.env` files, a key in the exact format its service gives out, a private key, or a password inside a URL. Those never go into a rule, and one Claude writes into an instruction file or a plan is refused or replaced with `[removed]`. Anything else that may be a secret, such as a random string or "the password is …", stays where Claude put it. Claude is told the file and line and decides: nothing for a harmless id or link, a question to you for a possible key. **Claude can be wrong**, so look at the diff before you commit.
- **Usage stats are off** unless you turn them on. On, sutarta counts what it did (numbers only, never sent), and `sutarta report` prints a summary you can paste. Turning them off deletes them.
- **Cost:** about 350 tokens of context at the start of each session, plus the list of your holds and task rules (about 180 tokens for 5 rules, never more than about 2,200), plus the background check above. Each hook takes about 0.1 s.
- **To remove it:** `/plugin uninstall sutarta@sutarta` deletes the data folder. The rules shared with Codex stay, in the folder named above, until you delete it. The lines in `CLAUDE.md` and `AGENTS.md` are yours and stay, and so does a shared space until you ask Claude to remove it or delete it yourself.

## Proof

Real Claude Code sessions (Sonnet) in staged repos, each scenario three times, the same words in both arms. Out of the box is Claude Code as it comes, with auto memory on. Measured on sutarta 0.2.8. The full comparison hasn't been repeated; five scenarios were run again for 0.3.2 (Claude Code 2.1.354, Sonnet 5.5, three times each) and passed as often as on 0.2.8: 15/15 ([numbers](docs/proof/pending.md)).

| | Out of the box | Sutarta |
|---|---|---|
| Rules inside one repo | 8/32 | 32/32 |
| Rules for other repos and teammates | 8/18 | 21/21 |
| The same in a larger repo | 1/9 | 8/8 |
| **All scenarios** | **17/59** | **61/61** |
| Rules said in passing, saved (a set it was not tuned on) | 3/40 | 39/40 |

On that last set, 1 of 15 one-off requests was saved as a rule by mistake. Every run, failure and cost: [docs/proof](docs/proof/).

## More

- [docs/reference.md](docs/reference.md): every option, command, file, network call and requirement.
- [docs/proof](docs/proof/): the benchmarks, what they cost, and what isn't proven yet.
- [CONTRIBUTING.md](CONTRIBUTING.md): how the code is laid out, how to test a change, and how to add an agent.

Plain JavaScript, no dependencies. MIT, see [LICENSE](LICENSE).
