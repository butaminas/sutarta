<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/sutarta-readme-dark.svg">
    <img src="./assets/sutarta-readme-light.svg" alt="Sutarta. Your next session remembers. So does your teammate’s." width="1280">
  </picture>
</p>

<h3 align="center">Tell Claude a rule once. Every session after that keeps it.</h3>

<p align="center">
  <a href="https://github.com/butaminas/sutarta/actions/workflows/test.yml"><img src="https://github.com/butaminas/sutarta/actions/workflows/test.yml/badge.svg?branch=main" alt="CI"></a>
  <a href=".claude-plugin/plugin.json"><img src="https://img.shields.io/badge/dynamic/json?url=https%3A%2F%2Fraw.githubusercontent.com%2Fbutaminas%2Fsutarta%2Fmain%2F.claude-plugin%2Fplugin.json&query=%24.version&prefix=v&label=version&color=3546CA" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-3546CA" alt="MIT license"></a>
  <a href="#install"><img src="https://img.shields.io/badge/Claude_Code-plugin-3546CA" alt="Claude Code plugin"></a>
  <a href="#install"><img src="https://img.shields.io/badge/Node-22%2B-3546CA" alt="Node 22 or newer"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/dependencies-0-3546CA" alt="Zero dependencies"></a>
</p>

<p align="center">
  <a href="#what-it-does">What it does</a> · <a href="#install"><b>Install</b></a> · <a href="#shared-spaces">Shared spaces</a> · <a href="#proof">Proof</a> · <a href="#how-it-works">How it works</a>
</p>

Every new Claude Code session starts from zero. The rule you agreed on yesterday, the folder you said to leave alone, the script that must never run: you say it again, or Claude breaks it. Sutarta remembers them for you, brings each one up where it applies, and ends it when it stops applying.

<!-- AI review -->

## What it does

| You say | What happens |
|---|---|
| "Leave the footer alone until the `footer-redesign` branch merges." | A **hold**: a rule that stands until something happens. Edits to the footer are refused, in this session and the next ones. When git shows the branch merged, the hold ends by itself. |
| "We agreed tests sit next to the code, because they get forgotten otherwise." | One line in `CLAUDE.md`, with who said it, the date and the reason. Ask "why do we do this?" next month and Claude answers. |
| "Never run the reset script, it wipes the data." | A **block**: the command is stopped before it runs, also from a parent repo as `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo. Only you can lift it. |
| In `backend`: "We decided today: the API moves to `/api/v2`, v1 is too slow. The frontend and the deploy repo need to follow." | Kept in your **shared space** (a folder or git repo where your repos keep rules together) for `frontend` and `deploy`. The next session in each of them gets it, with who decided it and why, and writes it into that repo's own `CLAUDE.md`. |

You never type a command or a setting. Talk to Claude as usual; to share rules across repos, say so and name the folder or git URL, and Claude sets it up.

### What that looks like

<p align="center">
  <img src="./assets/readme/edit-hold.png" width="755" alt="Claude leaves the footer unchanged and names the hold, who is working on it and the branch that ends it."><br>
  <sub>A new session, asked to edit the footer: the hold is still on, so nothing is changed.</sub>
</p>

<p align="center">
  <img src="./assets/readme/rule-in-claude-md.png" width="598" alt="Claude adds one line to CLAUDE.md: Tests sit next to the code, Ana, 2026-12-14, they get forgotten otherwise."><br>
  <sub>One sentence in chat becomes one line in <code>CLAUDE.md</code>, with who, when and why.</sub>
</p>

<p align="center">
  <img src="./assets/readme/blocked-reset.png" width="756" alt="npm --prefix api run reset is stopped by the rule recorded for api, and the data is still there."><br>
  <sub>The rule was said inside <code>api</code>. From the parent repo, as <code>npm --prefix api run reset</code>, the script is still stopped.</sub>
</p>

<p align="center">
  <img src="./assets/readme/backend-to-frontend.png" width="755" alt="In frontend, Claude adds loadInvoices, moves the client to /api/v2 because of the backend decision, and writes the decision into CLAUDE.md."><br>
  <sub>Decided in <code>backend</code>, followed in <code>frontend</code>: nobody mentioned <code>/api/v2</code> in this session.</sub>
</p>

Real Claude Code sessions (Sonnet) in demo repos: the text is as it was on screen, cut to the part that matters.

## Install

In Claude Code:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

Nothing to configure. There are two optional settings: **Share rules with your other repos?** (a shared space) and **Remind Claude to record rules at end of turn** (on). You never need to open them: tell Claude when you want your repos to share rules, and which folder or git URL to use. It saves only a place you named yourself.

<p align="center">
  <img src="./assets/readme/first-session.png" width="777" alt="In the first session, Claude starts its reply with one line: Sutarta is on."><br>
  <sub>The first session after the install: one line from Claude, once.</sub>
</p>

Needs Node.js 22+ and git. Setting up a shared space by talking needs Claude Code 2.1.285 or newer; on an older one, Claude gives you one `/plugin configure sutarta@sutarta` step instead. The settings show up as rows in `/config` from 2.1.269.

## Shared spaces

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/readme/shared-space-dark.svg">
    <img src="./assets/readme/shared-space-light.svg" alt="Three repos keep their rules in one shared space, and each rule comes back to the repos it is for." width="1000">
  </picture>
</p>

A shared space is one place where several repos keep their rules: a folder, for your own repos on one machine, or a git repo, for a team. To set one up, name it in each repo: "Share rules between my repos in `~/rules`." Then say who a rule is for, and it comes up there.

## What it stores and where

- **On your machine only**, unless you choose a shared space. Rules that last go into your repo's `CLAUDE.md` or `.claude/rules/`, through normal edits you see. Rules that end, blocks and notes are plain Markdown in the plugin's data folder (`~/.claude/plugins/data/sutarta-sutarta/`).
- **A shared space** holds any number of rules. A folder stays on this machine; a git repo reaches everyone who can read it. Nothing is sent anywhere else, and no model or service is called.
- **Secrets are never stored.** Every rule is checked against your `.env` values and known key, token and password shapes before it is written, and one holding a secret is refused. A secret Claude adds to an instruction file during a turn is replaced with `[removed]`, and you are told where.
- **To remove everything:** `/plugin uninstall sutarta@sutarta` deletes the data folder. The lines in `CLAUDE.md` and `.claude/rules/` are yours and stay in your repo. A shared space stays until you ask Claude to remove it, or delete it yourself.

## Proof

Real Claude Code sessions (Sonnet) in a staged workspace: a main repo with submodules, plus shared spaces. Each scenario checks the result on disk. Last run 2026-12-13, on 0.2.3.

| Check | Result |
|---|---|
| P1 to P10: holds across repos and clones, conventions placed once, no leaks to someone without access, a block reached from a parent repo under four spellings (`npm --prefix`, `pnpm --filter`, `git submodule foreach`, a path into the repo), notes across repos, asking when unclear, orchestrator repos, a shared space set up by talking, the one-time greeting | All pass |
| P1 and P5 with the plugin off (the only two run that way, 2026-12-10) | Both fail, as they should |
| Extra tokens with 3 shared spaces, 30 repos and 5,000 unrelated rules | +0.1% (one run per arm) |
| Session start, warm (p95) | 129 ms |
| Before an edit / a shell command (p95) | 93 ms / 90 ms |
| A file read no rule reaches | 9 ms, without starting Node |

How each number was measured, and what isn't proven yet: [docs/reference.md](docs/reference.md#benchmarks-and-proof).

## How it works

Hooks, one skill and a small CLI. **Claude runs these, not you**; they are listed so you can read what it does.

| Claude runs | What it does |
|---|---|
| `sutarta place` | Finds where a lasting rule goes and the exact line, so an old line is edited, never duplicated |
| `sutarta remember` | Keeps a hold, task or moment rule, block or note, with who, when, why and what ends it |
| `sutarta end` | Ends a rule; a block only on your own words |
| `sutarta list` | Shows what is kept |
| `sutarta shared use` | Saves the shared space you named and puts this repo in it. Refused for a place you didn't name, or a URL holding a password |
| `sutarta shared connect` / `status` | Puts this repo in a shared space already set; shows what is in use |

Plain JavaScript, no dependencies. Every option, file, network call and command: [docs/reference.md](docs/reference.md). Tests: `node --test $(find tests -name '*.test.mjs' -not -path '*/.runs/*')`.

MIT. See [LICENSE](LICENSE).
