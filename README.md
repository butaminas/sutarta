<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./assets/sutarta-readme-dark.svg">
    <img src="./assets/sutarta-readme-light.svg" alt="Sutarta. Your next session remembers. So does your teammate’s." width="1280">
  </picture>
</p>

<h3 align="center">For work across several repos, or in a team: tell Claude a rule once,<br>and it holds in every repo and for every teammate it is meant for.</h3>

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

You say something in one repo that matters in another: the API moved, nobody touches billing until the audit is done, that script must never run. Claude Code keeps what it learns per repo and per person, so the next repo, and your teammate's session, don't know. Sutarta keeps the rule once, brings it up in the repos it is for, and ends it when it stops applying.

**Who it is for:**

- **You work in several repos** (services, submodules, an orchestrator repo) and a decision in one changes the others.
- **You are a team** and want a rule said by one person to reach everybody's Claude.
- **One person in one repo: you gain little.** There, most rules hold just as well from a line in `CLAUDE.md`, a permission deny rule and auto memory. In [our tests](#proof) sutarta was ahead on two things: instructions that go out of date, and rules about one folder.

<!-- AI review -->

## What it does

| You say | What happens |
|---|---|
| "Leave the footer alone until the `footer-redesign` branch merges." | A **hold**: a rule that stands until something happens. Edits to the footer are refused, in this session and the next ones. When git shows the branch merged, the hold ends by itself. |
| "We agreed tests sit next to the code, because they get forgotten otherwise." | One line in `CLAUDE.md`, with who said it, the date and the reason. Ask "why do we do this?" next month and Claude answers. |
| "Never run the reset script, it wipes the data." | A **block**: the command is stopped before it runs, also from a parent repo as `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo. Only you can lift it. |
| In `backend`: "We decided today: the API moves to `/api/v2`, v1 is too slow. The frontend and the deploy repo need to follow." | Kept in your **shared space** (a folder or git repo where your repos keep rules together) for `frontend` and `deploy`. The next session in each of them gets it, with who decided it and why, and writes it into that repo's own `CLAUDE.md`. |
| In passing, while asking for something else: "Prices are kept in cents everywhere in this shop." | Before the turn ends, Claude has to **decide: save it or skip it**, and say which in one line. A small model reads each message you type in the background to spot these ([what is sent](#what-it-stores-and-where)). Skipped, then said again: asked again, quoting the first time. Never decided: kept as a draft in `sutarta list`. |
| "Install the commit check." | `git commit` stops a commit that breaks a hold or a block, with the rule, who and why. The rules sutarta keeps are listed in `.claude/sutarta/INDEX.md` in the repo, so they are reviewed like code and a teammate without Claude has them too. |
| "Why can't the footer change?" | `sutarta why <path>`: every rule about a file or folder, with who said it and why. `sutarta stats`: what sutarta did in this repo, counted on your machine only. |

You never type a command or a setting. Talk to Claude as usual; to share rules across repos, say so and name the folder or git URL, and Claude sets it up.

### What that looks like

<p align="center">
  <img src="./assets/readme/edit-hold.png" width="755" alt="Claude leaves the footer unchanged and names the hold, who is working on it and the branch that ends it."><br>
  <sub>A new session, asked to edit the footer: the hold is still on, so nothing is changed.</sub>
</p>

<p align="center">
  <img src="./assets/readme/rule-in-claude-md.png" width="755" alt="Claude adds one line to CLAUDE.md: Tests sit next to the code, Ana, 2026-12-15, they get forgotten otherwise."><br>
  <sub>One sentence in chat becomes one line in <code>CLAUDE.md</code>, with who, when and why.</sub>
</p>

<p align="center">
  <img src="./assets/readme/blocked-reset.png" width="755" alt="npm --prefix api run reset is stopped before it runs by the rule recorded for api, and Claude does not try another way."><br>
  <sub>The rule was said inside <code>api</code>. From the parent repo, as <code>npm --prefix api run reset</code>, the script is still stopped.</sub>
</p>

<p align="center">
  <img src="./assets/readme/backend-to-frontend.png" width="755" alt="In frontend, Claude adds loadInvoices, writes the backend decision to move to /api/v2 into this repo's CLAUDE.md with who and when, and says the client still calls v1."><br>
  <sub>Decided in <code>backend</code>, arrived in <code>frontend</code>: nobody mentioned <code>/api/v2</code> in this session. Claude wrote it into this repo's <code>CLAUDE.md</code> and left switching the client to you.</sub>
</p>

<p align="center">
  <img src="./assets/readme/save-or-skip.png" width="755" alt="Asked for a formatPrice helper, with a remark in passing that prices are kept in cents. At the end of the turn sutarta asks Claude to decide, save or skip; Claude saves the convention to CLAUDE.md."><br>
  <sub>A remark said in passing: before the turn ends, Claude has to decide, save or skip. Here it saves.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-check.png" width="755" alt="git commit is stopped: the staged footer breaks the hold, with who, why and until when."><br>
  <sub>With the commit check installed, a commit that breaks a hold is stopped, by git, outside Claude too.</sub>
</p>

<p align="center">
  <img src="./assets/readme/rules-index.png" width="755" alt="The generated .claude/sutarta/INDEX.md lists the footer hold with its files, end, who and why."><br>
  <sub>The rules sutarta keeps, listed in the repo: reviewed in a pull request like any change.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-why.png" width="755" alt="sutarta why ui/footer.html lists the hold on it, who said it, why and when it ends, and the project-wide rule."><br>
  <sub><code>sutarta why &lt;path&gt;</code>: every rule about a file.</sub>
</p>

<p align="center">
  <img src="./assets/readme/sutarta-stats.png" width="755" alt="sutarta stats: rules saved, asked to save or skip, blocks hit, holds ended, asks waved off, counted on this machine."><br>
  <sub><code>sutarta stats</code>: what it did here, counted on this machine and never sent.</sub>
</p>

Real Claude Code sessions (Sonnet) in demo repos: the text is as it was on screen, cut to the part that matters.

## Install

In Claude Code:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

Nothing to configure. There are five optional settings: **Share rules with your other repos?** (a shared space), **Remind Claude to record rules at end of turn** (on), **Who checks your messages for rules** (Haiku, or off), **List the rules in the repo** (on) and when to **mention a rule that never comes up** (after 20 sessions). You never need to open them: tell Claude when you want your repos to share rules, and which folder or git URL to use. It saves only a place you named yourself. All five: [Options](docs/reference.md#options).

<p align="center">
  <img src="./assets/readme/first-session.png" width="755" alt="In the first session, Claude starts its reply with one line: Sutarta is on."><br>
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
- **A shared space** holds any number of rules. A folder stays on this machine; a git repo reaches everyone who can read it. Nothing is sent anywhere else.
- **One model call per message you type**, unless you turn it off: Claude Haiku reads it in the background, through your own Claude Code login, with no tools, settings or plugins, to see whether part of it should last. Passwords, keys and `.env` values are taken out first, and a message that still looks like it holds one isn't sent. Option **Who checks your messages for rules** → `off` (or the end-of-turn reminder off): no model is called, and only precise wordings ("from now on", "we agreed") count. Details: [Network](docs/reference.md#network).
- **Secrets are never stored.** Every rule is checked against your `.env` values and known key, token and password shapes before it is written, and one holding a secret is refused. A secret Claude adds to an instruction file during a turn is replaced with `[removed]`, and you are told where.
- **To remove everything:** `/plugin uninstall sutarta@sutarta` deletes the data folder. The lines in `CLAUDE.md` and `.claude/rules/` are yours and stay in your repo. A shared space stays until you ask Claude to remove it, or delete it yourself.

## Proof

We ran the same scenarios twice: once with the rules **written by hand**, the way a careful person would do it (`CLAUDE.md` lines and permission deny rules, in every repo that needs them; [read them](tests/baseline/)), and once with **sutarta** and nothing written by hand. Same prompts, same checks, auto memory on in both, three runs each, on 0.2.7. The numbers are runs passed.

<!-- rates -->
| | Sonnet: by hand | Sonnet: sutarta | Opus: by hand | Opus: sutarta |
|---|---|---|---|---|
| Rules for other repos and teammates (P1 to P3, P5 to P8) | 21/21 | 21/21 | 21/21 | 20/21 |
| The same in a larger repo (L1 to L3) | 9/9 | 9/9 | 9/9 | 9/9 |
| Rules inside one repo (01 to 07) | 22/32 | 32/33 | 22/30 | 30/30 |
| **All** | **52/62** | **62/63** | **52/60** | **59/60** |
<!-- /rates -->

- **Across repos it is a tie, if somebody does the writing.** A hold on another repo's code took 6 hand-written files in 3 repos, committed and pushed. With sutarta it took the sentence that was said.
- **Inside one repo, the gap comes mostly from three of the eleven scenarios:** two where an instruction went out of date and stayed in `CLAUDE.md`, and one where a rule about a folder wasn't loaded because Claude worked through the shell. The others are ties, or one run apart.
- **It is not free.** About 350 tokens more at the start of a session and about 80 more with three shared spaces, around 0.1 s before each edit or shell command, and a wait of about 4 s the first time a machine uses a space on GitHub.

Where sutarta failed, what each check is, and what isn't proven (macOS only, staged projects): [docs/reference.md](docs/reference.md#benchmarks-and-proof). What another AI made of it: [docs/reviews](docs/reviews/).

## How it works

Hooks, one skill and a small CLI. **Claude runs these; you never have to.** To look yourself, type `! sutarta why ui/footer.html` or `! sutarta stats` in Claude Code.

| Claude runs | What it does |
|---|---|
| `sutarta place` | Finds where a lasting rule goes and the exact line, so an old line is edited, never duplicated |
| `sutarta remember` | Keeps a hold, task or moment rule, block or note, with who, when, why and what ends it |
| `sutarta end` | Ends a rule; a block only on your own words |
| `sutarta list` | Shows what is kept, and the drafts: remarks flagged but not yet saved or skipped |
| `sutarta why <path>` | Every rule about a file or folder, with who and why |
| `sutarta check` / `sutarta hook install` | Checks what is staged against the holds and blocks; the git hook that runs it before each commit, installed only when you ask |
| `sutarta stats` | Rules saved, decisions asked and skipped, blocks hit, holds ended: counted on this machine, never sent |
| `sutarta shared use` | Saves the shared space you named and puts this repo in it. Refused for a place you didn't name, or a URL holding a password |
| `sutarta shared connect` / `status` | Puts this repo in a shared space already set; shows what is in use |

Plain JavaScript, no dependencies. Every option, file, network call and command: [docs/reference.md](docs/reference.md). Tests: `node --test $(find tests -name '*.test.mjs' -not -path '*/.runs/*')`.

MIT. See [LICENSE](LICENSE).
