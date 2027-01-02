<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/sutarta-readme-dark.svg">
    <img src="./assets/sutarta-readme-light.svg" alt="Sutarta. Your next session remembers. So does your teammate’s." width="1280">
  </picture>
</p>

<h3 align="center">Tell your coding agent a rule once, and it holds: in the next session,<br>in your other repos, and for every teammate it is meant for.</h3>

<p align="center"><i>Sutarta is Lithuanian for "agreed": say it once, and it stays agreed.</i></p>

<!-- The state of each agent stands here and nowhere else (docs/adapters.md, "The state of an adapter"). -->
<p align="center" id="agents">
  <a href="#claude-code"><img src="https://img.shields.io/badge/Claude_Code-stable-1A7F37?style=for-the-badge" alt="Claude Code: stable"></a>
  <a href="#codex"><img src="https://img.shields.io/badge/Codex-stable-1A7F37?style=for-the-badge" alt="Codex: stable"></a>
  <a href="#pi"><img src="https://img.shields.io/badge/pi-stable-1A7F37?style=for-the-badge" alt="pi: stable"></a>
  <br>
  <sub>Planned: OpenCode, Antigravity CLI (<a href="docs/roadmap.md#more-agents">roadmap</a>)</sub>
</p>

<p align="center">
  <a href="https://github.com/butaminas/sutarta/actions/workflows/test.yml"><img src="https://github.com/butaminas/sutarta/actions/workflows/test.yml/badge.svg?branch=main" alt="CI"></a>
  <a href=".claude-plugin/plugin.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fbutaminas%2Fsutarta%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&prefix=v&label=version&color=3546CA" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3546CA" alt="MIT license"></a>
  <a href="#install"><img src="https://img.shields.io/badge/Node.js-22%2B-3546CA" alt="Needs Node.js 22 or newer"></a>
</p>

<p align="center">
  <a href="#what-you-can-say">What you can say</a> · <a href="#install"><b>Install</b></a> · <a href="#shared-spaces">Shared spaces</a> · <a href="#your-data">Your data</a> · <a href="#proof">Proof</a> · <a href="docs/reference.md">Reference</a>
</p>

- **Just talk.** No commands to learn: your agent runs sutarta for you.
- **Rules hold.** An edit or a command that breaks one is stopped, with the reason.
- **Rules end.** On a day, when a branch merges, or when a version is tagged.
- **Rules travel.** To your other repos, your teammates and your other coding agents.
- **You stay in charge.** Ending or weakening a hold or a block needs your approval, and so does switching sutarta off.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/how-it-works-dark.svg">
    <img src="./assets/readme/how-it-works-light.svg" alt="You say a rule once in the chat. Sutarta keeps it with who said it, why and until when. Later sessions know it, edits that break it are stopped, and it ends by itself." width="1000">
  </picture>
</p>

## What you can say

| You say | What happens |
|---|---|
| "Leave the footer alone until the `footer-redesign` branch merges." | A **hold**: edits to the footer are stopped until the branch merges. |
| "Never run the reset script, it wipes the data." | A **block**: the command is stopped before it runs, also through a package script or from a parent repo. |
| "We agreed tests sit next to the code, they get forgotten otherwise." | One line in `CLAUDE.md` or `AGENTS.md`, with who, when and why. |
| "When we cut a release, update the changelog first." | Comes up when that task does. |
| "The API moves to `/api/v2`, the frontend needs to follow." | Waits in your [shared space](#shared-spaces) for the next session in `frontend`. |
| "Not until Friday, until Monday." | The new rule takes the old one's place. |
| "Ben is back early, end everything that waited for him." | You approve once, and all those rules end. |
| "Why can't the footer change?" | Every rule about that file, with who said it and why. |

<p align="center">
  <img src="./assets/readme/edit-hold.png" width="755" alt="Claude leaves the footer unchanged and names the hold, who is working on it and the branch that ends it."><br>
  <sub>A new session, asked to edit the footer.</sub>
</p>

<details>
<summary><b>More screenshots</b></summary>
<br>

<p align="center">
  <img src="./assets/readme/rule-in-claude-md.png" width="755" alt="Claude adds one line to CLAUDE.md: Tests sit next to the code, Ana, 2026-12-15, they get forgotten otherwise."><br>
  <sub>One sentence in the chat becomes one line in <code>CLAUDE.md</code>.</sub>
</p>

<p align="center">
  <img src="./assets/readme/blocked-reset.png" width="755" alt="npm --prefix api run reset is stopped before it runs by the rule recorded for api, and Claude does not try another way."><br>
  <sub>Said inside <code>api</code>, run from the parent repo: still stopped.</sub>
</p>

<p align="center">
  <img src="./assets/readme/backend-to-frontend.png" width="755" alt="In frontend, Claude adds loadInvoices, moves the client to /api/v2 because that was decided in backend, and writes the decision into this repo's CLAUDE.md with who and when."><br>
  <sub>Decided in <code>backend</code>, known in <code>frontend</code>.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-check.png" width="755" alt="git commit is stopped: the staged footer breaks the hold, with who, why and until when."><br>
  <sub>"Install the commit check": git stops a commit that breaks a rule, whoever makes it.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-why.png" width="755" alt="sutarta why ui/footer.html lists the hold on it, who said it, why and when it ends, and the project-wide rule."><br>
  <sub><code>sutarta why &lt;path&gt;</code>: every rule about a file.</sub>
</p>

</details>

## Install

You need Node.js 22+ and git 2.34+. Then open the steps for each agent you use.

<details id="claude-code">
<summary><b>Claude Code</b></summary>
<br>

In a session:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

That's it. Say your first rule.

**Update by itself:** in `/plugin` → **Marketplaces** → **sutarta**, turn on auto-update. New versions load at the next start.

**Update by hand,** in a terminal, then restart Claude Code:

```
claude plugin marketplace update sutarta
claude plugin update sutarta@sutarta
```

Don't uninstall to update: that deletes your holds, blocks and notes.

**Options:** none are needed. In `/config`, search "sutarta" for the shared space, reminders, the background check and usage stats. [All options](docs/reference.md#options)

</details>

<details id="codex">
<summary><b>Codex</b></summary>
<br>

In a terminal:

```
codex plugin marketplace add butaminas/sutarta
codex plugin add sutarta@sutarta
```

Then start `codex` and approve the hooks when it asks. **Until you do, sutarta does nothing.**

**Update by itself:** Codex looks for a new version at each start.

**Update by hand:**

```
codex plugin marketplace upgrade sutarta
```

Approve the hooks again when Codex asks.

</details>

<details id="pi">
<summary><b>pi</b></summary>
<br>

In a terminal, with the newest [release](https://github.com/butaminas/sutarta/releases) in place of `vX.Y.Z`:

```
pi install git:github.com/butaminas/sutarta@vX.Y.Z
```

Then start `pi`. Other pi extensions can get around it, so read [what it can't stop](docs/reference.md#what-it-cant-stop-in-pi) first.

**Update:** run the same line with the newer release. It replaces the old one.

</details>

### What differs

| | Claude Code | Codex | pi |
|---|---|---|---|
| Lasting rules go into | `CLAUDE.md` or `AGENTS.md` | `AGENTS.md` | `AGENTS.md` or `CLAUDE.md` |
| Holds and blocks stop | edits and shell commands | patches and shell commands | edits and shell commands |
| A rule said in passing | your agent and a small model notice | your agent notices; sutarta too, when worded clearly ("from now on") | as in Codex |
| To end or weaken a hold or a block | you approve a prompt | you run a command it gives you | you run a command it gives you |

More on [Codex](docs/reference.md#codex) and [pi](docs/reference.md#pi).

## Several agents, one set of rules

Use more than one agent in a project, and a rule you say in one holds in the others.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/agents-together-dark.svg">
    <img src="./assets/readme/agents-together-light.svg" alt="Claude Code, Codex and pi keep a project's rules in one place on your machine, so a rule said in one holds in the others." width="1000">
  </picture>
</p>

Say "only for Codex" to keep a rule in one agent. Keep sutarta up to date in all of them: an old version doesn't share. [How it works](docs/reference.md#claude-code-and-codex-in-one-project)

## Shared spaces

A shared space carries rules between repos, and between people.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/shared-space-dark.svg">
    <img src="./assets/readme/shared-space-light.svg" alt="Three repos keep their rules in one shared space, and each rule comes back to the repos it is for." width="1000">
  </picture>
</p>

Tell your agent, in each repo:

| For | Say |
|---|---|
| **Your own repos** | "Share rules between my repos in `~/rules`." A folder on this machine. |
| **A team** | "Share rules with the team in `git@github.com:acme/rules.git`." An empty private git repo everyone can push to. |
| **A whole organisation** | "Cover all our repos in acme." Also the ones you create later. |

Then say who a rule is for: "the frontend too", "all the repos". In Codex and pi, you confirm the space with a command they give you. [Ways to use a shared space](docs/reference.md#ways-to-use-a-shared-space)

## Your data

- **It stays on your machine,** unless you set up a shared space in git. Usage stats are off, and never sent.
- **In Claude Code, a small model reads what you type,** through your own login, to notice rules said in passing. Secrets are taken out first, and you can [turn it off](docs/reference.md#options).
- **Your repo stays clean.** Only lasting rules are written there, as edits you see. Holds, blocks and notes are kept outside it.
- **Secrets are kept out.** Secret values from your `.env` files and keys in a known format never go into a rule. Your agent judges anything less certain and can be wrong, so check the diff before you commit.
- **It is a guard, not a sandbox.** It reads the commands your agent runs. What a script does inside isn't seen.

<details>
<summary><b>What it costs in Claude Code</b></summary>
<br>

- **Context:** about 150 tokens at the start of a session, plus your list of rules (200 for five). 1,400 more once it saves a rule.
- **Model calls:** one to Claude Haiku for each message you type, usually under $0.0002.
- **Time:** 0.1 to 0.2 s per hook, up to 0.5 s at a session's start.

</details>

<details>
<summary><b>Uninstall</b></summary>
<br>

| | |
|---|---|
| Claude Code | `/plugin uninstall sutarta@sutarta` |
| Codex | `codex plugin remove sutarta@sutarta` |
| pi | `pi remove git:github.com/butaminas/sutarta` |

Claude Code deletes its holds, blocks and notes. Those of Codex or pi, or shared between agents, stay on your disk, as do the lines in `CLAUDE.md` and `AGENTS.md`. [What is kept where](docs/reference.md#what-it-writes-where)

</details>

## Proof

The same requests to Claude Code, with and without sutarta, in real sessions:

| Rule followed | Without | With sutarta |
|---|---|---|
| Inside one repo | 21 of 30 | **27 of 30** |
| In other repos and for teammates | 9 of 18 | **18 of 18** |
| In a larger repo | 4 of 9 | **9 of 9** |

Measured with Claude Opus 5.6 on sutarta 0.17.0, 2 January 2027. The same tasks in Codex: 18 of 56 without, **57 of 57** with sutarta; in pi: 12 of 54 without, **58 of 58** with it. [Every run, failure and cost](docs/proof/)

## Contributing

Want to help, or add another agent? [CONTRIBUTING.md](CONTRIBUTING.md) shows how the code is laid out and tested, and [docs/adapters.md](docs/adapters.md) what a new agent needs.

[MIT](LICENSE)
