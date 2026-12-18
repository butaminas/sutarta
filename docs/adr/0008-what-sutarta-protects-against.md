# 8. What sutarta protects against

**Status** Accepted

## Context
Claude can act by mistake or follow instructions planted in tool output or web content.
A hook cannot predict every command a shell will execute. An environment variable or an
interactive terminal alone cannot prove who ran a command.

## Decision
The before-hook and CLI both enforce the boundary. For Bash calls that run sutarta,
the hook accepts only one plain command with literal arguments. It rejects wrappers,
variables, substitutions, redirects and pipelines, even for reads. The guards use the shared
shell parser to distinguish executable words from message text. They inspect nested
shells and command substitutions, and request approval when a plugin or settings
operation cannot be resolved. This prompt carries no sutarta token.

For changes, the hook verifies the current human turn. Only adding a rule or preparing
its placement can run automatically. For other changes, including ending a block,
changing sharing, installing or removing the commit hook and changing usage stats,
the hook returns [`permissionDecision: "ask"`](https://code.claude.com/docs/en/hooks#pretooluse-decision-control).
Claude Code shows the exact command for approval. Words in a message cannot grant it.

The hook puts a random single-use token only in `updatedInput`. For an `ask`, we rely
on Claude Code to execute that input only after approval. The session stores a digest
bound to the call, session, turn, working directory and exact arguments. The CLI
rechecks the turn and consumes the approval under the store lock before making a change.
A missed spelling or a failed hook leaves the process without an approval.

The CLI treats a recorded session or [Claude subprocess markers](https://code.claude.com/docs/en/env-vars)
such as `CLAUDECODE`, `CLAUDE_CODE_CHILD_SESSION` and `CLAUDE_CODE_SESSION_ID` as evidence
that the terminal shortcut is unavailable. A verified human `!` command still authorizes
its exact arguments once. Outside a session, with no markers, a person can run the
command with a terminal on both input and output.

Only the saved preference enables usage stats. Environment overrides cannot change
it. Startup, `stats` and `report` never purge data. Only an authorized `stats off`
deletes saved counts and timings.

## Consequences
When the hook cannot verify a call, Claude must run sutarta plainly in a current human
turn. An unrelated request to review a commit or edit documentation grants no permission
to install a hook or delete usage counts.

Deliberately hiding the invocation from the hook, stripping the session and Claude
markers **and** faking a pseudo-terminal is out of scope. Processes running as the same
user cannot be fully contained by a plugin. They can also change the plugin or its
files directly. This design does not sandbox arbitrary programs.
