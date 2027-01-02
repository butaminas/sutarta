# 9. A message can carry the person's word

**Status:** accepted (after 0.17.0). Limits [0001](0001-claude-judges-hooks-guarantee.md) and [0005](0005-only-typed-messages-teach.md).

## Context
Ending a rule takes the person's approval: a prompt in Claude Code, a command for their own terminal in Codex and pi. Some
people don't sit in the session. They talk to an orchestrator, which writes the messages to the agents. "Ben is back early,
end everything that was waiting for him" then reaches the agent, and stops at a prompt nobody sees.

An orchestrator in Paseo marks its messages with its id. One outside Paseo (an assistant that reaches it over MCP) doesn't:
its messages look exactly like typed ones, and count as such for reasons and remarks already.

## Options
1. **Nothing.** Safe, and the person has to go to each session or terminal.
2. **Trust marked senders only.** It leaves out the orchestrators without a mark, the ones it was asked for.
3. **The person says that their word in a message is enough** (chosen).

## Decision
- An option, "my word in a message is enough". **Off by default.** Only the person turns it on, in their own terminal
  (`sutarta trust on`): no approval in a session is enough for it, and no environment variable or repo setting sets it. It counts only in
  the data folder it was turned on in, so a repo can't bring a folder with it on.
- On: `end`, a `--replaces` that takes something away, and `place --decline` need no approval when the current message holds
  the words given with `--passed-on`, exactly. The hook checks it in every agent and allows that one command, once.
- A message marked as another agent's doesn't count even then, unless the person named that agent (`sutarta trust <id>`).
- The agent is asked once: are these the person's own words, or the wish of the one who passes them on? Code can't tell that;
  the agent judges.
- All of it is named at the next start, listed by `sutarta list` for 90 days, and taken back with `sutarta restore <id>`,
  which needs no approval because more holds afterwards.
- Never this way: turning the option on or naming an agent, switching sutarta off, removing a shared space, git hooks, taking
  a rule out of a shared space, deleting the stats.

## Consequences
- Who types in Codex or pi needs no terminal command any more.
- **Whoever can write an unmarked message into a session can end a rule with words they make up.** That is a program on this
  machine, or an agent that starts or messages another one. The exact match doesn't stop it: it stops an agent that
  misremembers, and shows afterwards what was given as the person's word. So it is off by default, said where it is turned
  on, and can be undone.
- A session started from inside another kind of agent (Codex from Claude Code's shell, say) doesn't count messages as the
  person's word at all. One started by an agent of the same kind can't be told apart.
- 0001 stays true while the option is off. On, a hook still lifts nothing by itself: it checks the words, and the agent's own
  command ends the rule.
- While it is on, the current message is kept in the session's state, without secrets, until the next one.
