# 3. The shared space and its consent

**Status:** accepted (0.2.x)

## Context
Rules that span repos (a hold on an API both backend and frontend use, a convention for every
submodule) need a place several repos read. Writing a person's rules somewhere others can read, or
reading rules others wrote, must never happen by accident or by a cloned repo's say-so.

## Options
1. **One central service.** Easy to sync; sends project rules to a third party and needs an account.
2. **A git repo or folder the person names** (chosen). Rules travel by git or stay on the machine.
3. **Discover a space automatically** (from a repo's settings, a parent folder). Convenient, and a
   cloned repo could point a person's rules at a stranger's remote.

## Decision
Option 2. A shared space is only a folder or git URL the person named in their own message (or the
plugin option). `sutarta shared use` refuses a place the person didn't name, and a URL holding a
password. A git space set from the environment waits for the person's yes in chat, because a cloned
repo's `.claude/settings.json` can set environment variables. A repo is in a space only when its
`repos.json` lists it. Notes and rules for other repos say which repos they apply in.

## Consequences
- Nothing leaves the machine without a place the person chose; a folder stays local.
- A sync-tool folder (iCloud, Dropbox) leaves the machine with no extra yes: documented, git preferred.
- Every git call runs with prompts off and a time limit; only `repos.json` and `memories/` are committed.
