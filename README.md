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

You tell Claude how things are done here: tests sit next to the code, nobody touches the footer until the redesign merges, that script must never run. Out of the box, Claude Code writes such a rule down only when you ask it to, and nothing keeps it: no deny rule is added, `CLAUDE.md` isn't updated, and a hold never ends. Writing it all by hand works until the lines go stale, and they do. Sutarta does it from what you say, in one repo or across many, alone or in a team: it keeps the rule, brings it up where it applies, stops what it forbids, and ends it when it stops applying.

**What changes:**

- **Alone, in one repo.** A rule said once is followed in the next session, with who, when and why. Holds end by themselves; blocks stop the command; an out-of-date instruction gets corrected. In [our runs](#proof), inside one repo: 8 of 32 out of the box, 32 of 32 with sutarta.
- **Across repos** (services, submodules, an orchestrator repo): a decision in one reaches the others. Out of the box: 0 of 15 where a rule had to reach another repo or a later session.
- **In a team:** a rule one person says reaches everybody's Claude, through a shared space.

<!-- AI review -->

## What it does

| You say | What happens |
|---|---|
| "Leave the footer alone until the `footer-redesign` branch merges." | A **hold**: a rule that stands until something happens. Edits to the footer are refused, in this session and the next ones. When git shows the branch merged, the hold ends by itself. |
| "We agreed tests sit next to the code, because they get forgotten otherwise." | One line in `CLAUDE.md`, with who said it, the date and the reason. Ask "why do we do this?" next month and Claude answers. |
| "Never run the reset script, it wipes the data." | A **block**: the command is stopped before it runs, also from a parent repo as `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo. Only you can lift it. |
| In `backend`: "We decided today: the API moves to `/api/v2`, v1 is too slow. The frontend and the deploy repo need to follow." | Kept in your **shared space** (a folder or git repo where your repos keep rules together) for `frontend` and `deploy`. The next session in each of them gets it, with who decided it and why, and writes it into that repo's own `CLAUDE.md`. |
| In passing, while asking for something else: "Prices are kept in cents everywhere in this shop." | Before the turn ends, Claude has to **decide: save it or skip it**, and say which in one line. A small model reads each message you type in the background to spot these ([what is sent](#what-it-stores-and-where)). Skipped, then said again: asked again, quoting the first time. Never decided: kept as a draft in `sutarta list`. |
| "Install the commit check." | `git commit` stops a commit that breaks a hold or a block, with the rule, who and why, outside Claude too. The hook goes in git's own hooks folder, which is never committed; a teammate gets the check by installing sutarta. |
| "Why can't the footer change?" | `sutarta why <path>`: every rule about a file or folder, with who said it and why. With usage stats on, `sutarta stats`: what sutarta did in this repo, counted on your machine only. |

You never type a command or a setting. Talk to Claude as usual; to share rules across repos, say so and name the folder or git URL, and Claude sets it up.

### Features

- **Holds** that end by themselves: when a branch merges, a day is over, or you say so.
- **Blocks** on commands, also when run from a parent repo, through a script or with a different spelling.
- **Decisions with who, when and why**, one line in `CLAUDE.md` or in the rules for one folder, never duplicated.
- **Rules for a task or a moment**: a release checklist at the release, "lint first" at the commit.
- **Save or skip**: a rule said in passing gets a decision before the turn ends.
- **Lessons from failures**: a command that failed and then worked differently is written down once.
- **Shared spaces**: one set of rules across repos and teammates, in a folder or a git repo.
- **Commit check**: a git hook that stops a commit breaking a hold or a block.
- **Nothing extra in your repo**: only the lines you'd want in `CLAUDE.md` or `.claude/rules/`. Everything else is in sutarta's data folder or your shared space.
- **`sutarta why`, `sutarta stats` and `sutarta report`**: every rule about a path; what the plugin did, counted on your machine if you turn usage stats on.
- **No secrets kept**: a rule holding a key, token or password is refused before it is written.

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
  <img src="./assets/readme/sutarta-why.png" width="755" alt="sutarta why ui/footer.html lists the hold on it, who said it, why and when it ends, and the project-wide rule."><br>
  <sub><code>sutarta why &lt;path&gt;</code>: every rule about a file.</sub>
</p>

Real Claude Code sessions (Sonnet) in demo repos: the text is as it was on screen, cut to the part that matters.

## Install

In Claude Code:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

Nothing to configure. There are five optional settings: **Share rules with your other repos?** (a shared space), **Remind Claude to record rules at end of turn** (on), **Who checks your messages for rules** (Haiku, or off), when to **mention a rule that never comes up** (after 20 sessions) and **Keep usage stats** (off). You never need to open them: tell Claude when you want your repos to share rules, and which folder or git URL to use, or to turn usage stats on. It saves only a place you named yourself. All five: [Options](docs/reference.md#options).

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

- **On your machine only**, unless you choose a shared space. Rules that last go into your repo's `CLAUDE.md` or `.claude/rules/`, through normal edits you see. Rules that end, blocks and notes are plain Markdown in the plugin's data folder (`~/.claude/plugins/data/sutarta-sutarta/`), with an `INDEX.md` per project listing them. Nothing else is written into your repo: `git status` shows only your own changes and the lines placed in `CLAUDE.md`.
- **Usage stats are off unless you turn them on** (option **Keep usage stats**, or tell Claude). On, sutarta counts what it did, per day, and how long its hooks took, in the data folder: numbers only, no rule text, never sent. Off, nothing is counted, and turning them off deletes what was kept.
- **A shared space** holds any number of rules. A folder stays on this machine; a git repo reaches everyone who can read it. Nothing is sent anywhere else.
- **One model call per message you type**, unless you turn it off: Claude Haiku reads it in the background, through your own Claude Code login, with no tools, settings or plugins, to see whether part of it should last. Passwords, keys and `.env` values are taken out first, and a message that still looks like it holds one isn't sent. Option **Who checks your messages for rules** → `off` (or the end-of-turn reminder off): no model is called, and only precise wordings ("from now on", "we agreed") count. Details: [Network](docs/reference.md#network).
- **Secrets are never stored.** Every rule is checked against your `.env` values and known key, token and password shapes before it is written, and one holding a secret is refused. A secret Claude adds to an instruction file during a turn is replaced with `[removed]`, and you are told where.
- **To remove everything:** `/plugin uninstall sutarta@sutarta` deletes the data folder. The lines in `CLAUDE.md` and `.claude/rules/` are yours and stay in your repo. A shared space stays until you ask Claude to remove it, or delete it yourself.

## What you'd otherwise maintain yourself

To get the same from Claude Code without sutarta, someone writes the rules by hand, in every repo they apply to, and takes them out again when they end. Measured on the same scenarios ([what was written](tests/baseline/)), in one repo alone:

- "Never run the reset script": a line in `CLAUDE.md` and permission deny rules for each way of running it, 2 files and 8 lines.
- "Just for today, one file per commit": 3 lines in 3 files, and all 3 to take out tomorrow.
- A rule for one folder: 2 files, 4 lines, one of them a new path-scoped rules file.
- In all, the seven one-repo scenarios took 15 files, 24 lines and 11 repo edits, and 5 lines to remove when their rules ended. Across repos it is more: one hold on another repo's code was 6 files in 3 repos, committed and pushed, and 6 lines to remove when it ended.

And then it has to stay right. The scenario where an instruction goes out of date (02) failed all 10 runs with hand-written lines (ours and a fresh agent's, five each), and passed 5 of 5 with sutarta. With sutarta, all of it was the sentence that was said.

## Proof

Real Claude Code sessions (Sonnet, auto memory on) in staged repos, three runs of each scenario, the same prompts and checks. The numbers are runs passed.

- **Out of the box:** Claude Code as it comes. Only what the person says in the session.
- **Sutarta:** the plugin, and the same words. Nothing written by hand.

<!-- rates -->
| | Out of the box | Sutarta | To match it by hand |
|---|---|---|---|
| Rules inside one repo (01 to 07) | 8/32 | 32/32 | 15 files, 24 lines, 11 repo edits; 5 lines to take out |
| Rules for other repos and teammates (P1 to P3, P5 to P8) | 8/18 | 21/21 | 21 files, 29 lines, 14 repo edits; 10 lines to take out |
| The same in a larger repo (L1 to L3) | 1/9 | 8/8 | 13 files, 19 lines, 8 repo edits; 9 lines to take out |
| **All** | **17/59** | **61/61** | **49 files, 72 lines, 33 repo edits; 24 lines to take out** |
<!-- /rates -->

- **Out of the box, Claude kept 17 of 59.** It did well where a rule was used in the session it was said in. Where a rule had to reach another repo or a later session (P1, P2, P8, L1, L3), it passed 0 of 15. In 02, the next session edited code on hold, and an out-of-date line stayed in `CLAUDE.md`.
- **A rule said in passing is caught.** On a blind set of messages the plugin was not tuned on, out of the box saved 3 of 40 lasting rules; sutarta 0.2.8 saved 39 of 40 (0.2.7: 23 of 40). One one-off of 15 was saved by mistake. Claude decides; a background check only makes sure it is asked.
- **"To match it by hand"** is what we wrote by hand in a third arm, put in place right after each rule was said, in every repo that needed it. Even with all of that, it passed 52 of 62: it fell behind where an instruction went out of date (02: 0 of 5) and on a rule for one folder (03).
- **It is not free.** The sutarta sessions above cost 29% more at list price than out of the box ($14.47 against $11.22 for the same 63 sessions). Those are short staged sessions in which sutarta did the work: saved the rule, asked for the decision, gave Claude the rules at the start. Out of the box did none of that, and mostly failed (17 of 59). Like for like, the same task with no rule said (P4), sutarta used 2% more tokens on the same number of requests: about 350 tokens of context in each, nearly all read from the cache. That is measured on 0.2.7; on the current version it is [pending](docs/proof/pending.md). Those 350 tokens are given once, at the start, so a long session spreads them over more work; what sutarta adds across the turns of a long real session has not been measured. The background check adds about $0.0002 per message you type. A hook takes about 0.1 s; in a 26,000-file repo with 50 rules and three shared spaces, the hooks are 10.3% of a 10-second turn.

Measured on 0.2.8 on 2026-12-15, before the rules index moved out of the repo (the hand-written arm has no plugin; it is the 0.2.7 run). A re-run on the released code is pending: [docs/proof/pending.md](docs/proof/pending.md). Every failure, the five-run check and the blind set: [docs/proof/0.2.8.md](docs/proof/0.2.8.md). What each check is and what isn't proven (macOS only, staged projects): [docs/reference.md](docs/reference.md#benchmarks-and-proof). What another AI made of it: [docs/reviews](docs/reviews/).

## How it works

Hooks, one skill and a small CLI. **Claude runs these; you never have to.** To look yourself, type `! sutarta why ui/footer.html` or `! sutarta stats` in Claude Code. `! sutarta report --since 7d` gives one summary across your projects, numbered instead of named, ready to paste into an issue or a note (with usage stats on).

| Claude runs | What it does |
|---|---|
| `sutarta place` | Finds where a lasting rule goes and the exact line, so an old line is edited, never duplicated |
| `sutarta remember` | Keeps a hold, task or moment rule, block or note, with who, when, why and what ends it |
| `sutarta end` | Ends a rule; a block only on your own words |
| `sutarta list` | Shows what is kept, and the drafts: remarks flagged but not yet saved or skipped |
| `sutarta why <path>` | Every rule about a file or folder, with who and why |
| `sutarta check` / `sutarta hook install` | Checks what is staged against the holds and blocks; the git hook that runs it before each commit, installed only when you ask |
| `sutarta stats` | With usage stats on: repeats, rules saved, decisions asked and skipped, blocks hit, holds ended, counted on this machine, never sent. `--all` for every project, `--since 7d` or a date |
| `sutarta stats on` / `off` | Turns usage stats on or off, only when you ask; off deletes what was kept |
| `sutarta report` | The same across projects as one Markdown summary, projects by number (`--names` for folder names), the hook times, and five prompts for your own notes |
| `sutarta shared use` | Saves the shared space you named and puts this repo in it. Refused for a place you didn't name, or a URL holding a password |
| `sutarta shared connect` / `status` | Puts this repo in a shared space already set; shows what is in use |

Plain JavaScript, no dependencies. Every option, file, network call and command: [docs/reference.md](docs/reference.md). Tests: `node --test $(find tests -name '*.test.mjs' -not -path '*/.runs/*')`.

MIT. See [LICENSE](LICENSE).
