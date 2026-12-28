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
  <a href="#codex"><img src="https://img.shields.io/badge/Codex-experimental-9A6700?style=for-the-badge" alt="Codex: experimental"></a>
  <a href="#pi"><img src="https://img.shields.io/badge/pi-preview-57606A?style=for-the-badge" alt="pi: preview"></a>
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
  <img src="./assets/readme/backend-to-frontend.png" width="755" alt="In frontend, Claude adds loadInvoices, writes the backend decision to move to /api/v2 into this repo's CLAUDE.md with who and when, and says the client still calls v1."><br>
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

You need Node.js 22+ and git 2.34+. Then pick your agent: [Claude Code](#claude-code), [Codex](#codex) or [pi](#pi). With more than one, install it in each.

<details>
<summary><h3>Claude Code</h3></summary>

In a session:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

That's it. Say your first rule.

<details>
<summary><b>Update</b></summary>
<br>

**By itself:** in `/plugin` → **Marketplaces** → **sutarta**, turn on auto-update. New versions then load the next time you start Claude Code.

**By hand,** in a terminal, then restart Claude Code:

```
claude plugin marketplace update sutarta
claude plugin update sutarta@sutarta
```

Don't uninstall to update: that deletes your holds, blocks and notes.

</details>

<details>
<summary><b>Options</b></summary>
<br>

None are needed. In `/config`, search "sutarta" for the shared space, reminders, the background check and usage stats. [All options](docs/reference.md#options)

</details>

</details>

<details>
<summary><h3>Codex</h3></summary>

In a terminal:

```
codex plugin marketplace add butaminas/sutarta
codex plugin add sutarta@sutarta
```

Then start `codex` and approve the hooks when it asks. **Until you do, sutarta does nothing.**

<details>
<summary><b>Update</b></summary>
<br>

```
codex plugin marketplace upgrade sutarta
```

Then start `codex` and approve the hooks again. Codex asks after every change to a plugin.

</details>

</details>

<details>
<summary><h3>pi</h3></summary>

In a terminal, with the newest [release](https://github.com/butaminas/sutarta/releases) in place of `vX.Y.Z`:

```
pi install git:github.com/butaminas/sutarta@vX.Y.Z
```

Then start `pi`. This is an early preview. Other pi extensions can get around it, so read [what it can't stop](docs/reference.md#what-it-cant-stop-in-pi) first.

<details>
<summary><b>Update</b></summary>
<br>

Run the same line with the newer release. It replaces the old one.

</details>

</details>

### What differs

| | Claude Code | Codex | pi |
|---|---|---|---|
| Lasting rules go into | `CLAUDE.md` or `AGENTS.md` | `AGENTS.md` | `AGENTS.md` or `CLAUDE.md` |
| Holds and blocks stop | edits and shell commands | patches and shell commands | edits and shell commands |
| A rule said in passing | is noticed | is noticed when worded clearly ("from now on") | is noticed when worded clearly |
| To end or weaken a hold or a block | you approve a prompt | you run a command it gives you | you run a command it gives you |

More on [Codex](docs/reference.md#codex) and [pi](docs/reference.md#pi).

## Several agents, one set of rules

Use more than one agent in a project, and a rule you say in one holds in the others. There is nothing to set up.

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
- **In Claude Code, a small model reads what you type,** through your own login, to notice rules said in passing. Secrets are taken out first, and you can turn it off.
- **Your repo stays clean.** Only lasting rules are written there, as edits you see. Holds, blocks and notes are kept outside it.
- **Secrets are kept out.** Values from your `.env` files and keys in a known format never go into a rule. Your agent judges anything less certain and can be wrong, so look at the diff before you commit.
- **It is a guard, not a sandbox.** It reads the commands your agent runs. What a script does inside isn't seen.

<details>
<summary><b>What it costs in Claude Code</b></summary>
<br>

- **Context:** about 350 tokens at the start of a session, plus your list of rules (about 180 tokens for five).
- **Model calls:** one to Claude Haiku for each message you type, about $0.0002.
- **Time:** about 0.1 s per hook.

</details>

<details>
<summary><b>Uninstall</b></summary>
<br>

| | |
|---|---|
| Claude Code | `/plugin uninstall sutarta@sutarta` |
| Codex | `codex plugin remove sutarta@sutarta` |
| pi | `pi remove git:github.com/butaminas/sutarta` |

Claude Code deletes the holds, blocks and notes kept in the plugin. Those kept by Codex or pi, or shared between agents, stay on your disk, and so do the lines in `CLAUDE.md` and `AGENTS.md`. [What is kept where](docs/reference.md#what-it-writes-where)

</details>

## Proof

The same requests to Claude Code, with and without sutarta, in real sessions:

| Rule followed | Without | With sutarta |
|---|---|---|
| Inside one repo | 18 of 32 | **32 of 32** |
| In other repos and for teammates | 4 of 10 | **15 of 15** |
| In a larger repo | 1 of 9 | **8 of 8** |

Measured with Claude Sonnet 5.5 on sutarta 0.2.8, 15 December 2026. [Every run, failure and cost](docs/proof/)

## Contributing

Want to help, or add another agent? [CONTRIBUTING.md](CONTRIBUTING.md) shows how the code is laid out and tested, and [docs/adapters.md](docs/adapters.md) what a new agent needs.

[MIT](LICENSE)
