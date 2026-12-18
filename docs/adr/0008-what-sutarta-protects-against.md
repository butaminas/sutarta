# 8. What sutarta protects against

**Status** Accepted

## Context
Claude can act on its own by mistake or follow instructions planted in tool output or web content.
An environment variable or an interactive terminal cannot prove who ran a command. Any process
running as the same user can supply either.

## Decision
Claude Code's before-hook is the security boundary for Claude's Bash calls. It checks the current
human turn against the transcript path Claude Code gives the hook. It refuses changes without that
evidence, attempts to replace sutarta's environment and attempts to run sutarta through a fake terminal.

## Consequences
The CLI's terminal and `!` checks let a person give instructions directly. They are conveniences.
A deliberate attacker with the user's own shell can bypass them or edit the files directly.
Sutarta does not sandbox arbitrary programs or protect against that attacker.
