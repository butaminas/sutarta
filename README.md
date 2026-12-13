<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./assets/sutarta-readme-dark.svg">
  <img src="./assets/sutarta-readme-light.svg" alt="Sutarta. Your next session remembers. So does your teammate’s." width="1280">
</picture>

**Tell Claude a rule once. Every session after that keeps it.**

Every new Claude Code session starts from zero. The rule you agreed on yesterday, the folder you said to leave alone, the script that must never run: you say it again, or Claude breaks it. Sutarta remembers them for you, brings each one up where it applies, and ends it when it stops applying.

## You say, it happens

| You say | What happens |
|---|---|
| "Leave the footer alone until the `footer-redesign` branch merges." | A **hold**: a rule that stands until something happens. Edits to the footer are refused, in this session and the next ones. When git shows the branch merged, the hold ends by itself. |
| "We agreed tests sit next to the code, because they get forgotten otherwise." | One line in `CLAUDE.md`, with who said it, the date and the reason. Ask "why do we do this?" next month and Claude answers. |
| "Never run the reset script, it wipes the data." | A **block**: the command is stopped before it runs, also as `npm --prefix`, `pnpm --filter`, `git submodule foreach` or a path into the repo. Only you can lift it. |
| In `backend`: "The API moved to `/api/v2`. The frontend and the deploy repo need to follow." | Kept in your **shared space** (a folder or git repo where your repos keep rules together) for `frontend` and `deploy`. When Claude next edits the API client in `frontend` or the deployment values in `deploy`, it gets this, with who said it and why. |

You never type a command or a setting. Talk to Claude as usual; to share rules across repos, say so and name the folder or git URL, and Claude sets it up.

## Install

In Claude Code:

```
/plugin marketplace add butaminas/sutarta
/plugin install sutarta@sutarta
```

Nothing to configure. There are two optional settings: **Share rules with your other repos?** (a shared space) and **Remind Claude to record rules at end of turn** (on). You never need to open them: tell Claude when you want your repos to share rules, and which folder or git URL to use. It saves only a place you named yourself.

Needs Node.js 22+ and git. Setting up a shared space by talking needs Claude Code 2.1.285 or newer; on an older one, Claude gives you one `/plugin configure sutarta@sutarta` step instead. The settings show up as rows in `/config` from 2.1.269.

## What it stores and where

- **On your machine only**, unless you choose a shared space. Rules that last go into your repo's `CLAUDE.md` or `.claude/rules/`, through normal edits you see. Rules that end, blocks and notes are plain Markdown in the plugin's data folder (`~/.claude/plugins/data/sutarta-sutarta/`).
- **A shared space** holds any number of rules. A folder stays on this machine; a git repo reaches everyone who can read it. Nothing is sent anywhere else, and no model or service is called.
- **Secrets are never stored.** Every rule is checked against your `.env` values and known key, token and password shapes before it is written, and one holding a secret is refused. A secret Claude adds to an instruction file during a turn is replaced with `[removed]`, and you are told where.
- **To remove everything:** `/plugin uninstall sutarta@sutarta` deletes the data folder. The lines in `CLAUDE.md` and `.claude/rules/` are yours and stay in your repo. A shared space stays until you ask Claude to remove it, or delete it yourself.

## Proof

Real Claude Code sessions (Sonnet) in a staged workspace: a main repo with submodules, plus shared spaces. Each scenario checks the result on disk. Last run 2026-12-13, on 0.2.3.

| Check | Result |
|---|---|
| P1 to P10: holds across repos and clones, conventions placed once, no leaks to someone without access, a block under four spellings (`npm --prefix`, `pnpm --filter`, `git submodule foreach`, a path into the repo), notes across repos, asking when unclear, orchestrator repos, a shared space set up by talking, the one-time greeting | All pass |
| P1 and P5 with the plugin off (the only two run that way, 2026-12-10) | Both fail, as they should |
| Extra tokens with 3 shared spaces, 30 repos and 5,000 unrelated rules | +0.1% (one run per arm) |
| Session start, warm (p95) | 129 ms |
| Before an edit / a shell command (p95) | 93 ms / 90 ms |
| A file read no rule reaches | 9 ms, without starting Node |

How each number was measured, and what isn't proven yet: [docs/reference.md](docs/reference.md#benchmarks-and-proof).

## Under the hood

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
