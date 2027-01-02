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
  (`sutarta trust on`). The command itself refuses it, and naming an agent, where input and output aren't a terminal, as in
  an agent's shell, and waits for a typed "yes" where they are. No approval in a session is enough for it, and no environment variable or repo setting sets it. It counts only in
  the data folder it was turned on in, so a folder that a repo brings with it on
  counts only at a path the repo knew beforehand.
- On: `end`, a `--replaces` that takes something away, and `place --decline` need no approval when the current message holds
  the words given with `--passed-on`, exactly. The hook checks it in every agent and allows that one command, once.
- A message marked as another agent's counts only when the words **came in unmarked in the sender's own session** within the
  last day, or when the person named that agent (`sutarta trust <id>`: for a sender without sutarta, or of another kind, as
  each kind has its own data folder). For the first:
  - The sender's session is the one the marker names; sutarta there knows its own id from Paseo's `PASEO_AGENT_ID`.
  - A marked message is never the source, nor one in a session known to be started from inside another agent.
  - At least 16 characters: "yes, do that" says nothing of what it was for.
  - While the option is on, unmarked messages are kept for this in one list per data folder, without secrets, at most a day.
    Turning it off deletes the list.
  - The list of what was done, and the next start, name the session.
- The words are **whole sentences of the message they came in as**: "end everything that was waiting for Ben" out of "Don't end
  everything that was waiting for Ben yet" says the opposite. Where a sentence starts and ends is read from signs only (the
  ends of the text and of a line, what ends a sentence in any script, quotes, list marks), from no word of any language. For
  words another agent passes on, the message in the sender's session counts. What is asked and listed is then the whole
  sentence. A message without such signs may have to go the normal way.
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
- **"Came in unmarked in the sender's session" is not "a person typed it".** An agent that runs `claude -p "<any words>"` in
  its shell starts a session with the same id, and the words come in there unmarked. Claude Code gives that session's hooks
  the same variables as one that Paseo started, so sutarta can't leave it out. It opens no more than the unmarked message
  above does.
- **The marker's sender can be false.** A marker written inside a message has no effect: Paseo puts its own behind it, and
  that one covers the whole text. But `paseo agent send` takes the sender from `PASEO_AGENT_ID` and doesn't check it, so an
  agent can write under another's id. By that alone it can make no words up, as they must have come in there, but it can use
  words said there for another purpose: "end everything that was waiting for him", said about one project, in a second one.
  The list then names the session the words came from, not the one that used them. With both, a `claude -p` started under the
  other's id and a message sent under it, it can make words up in the other's name too. (Read in Paseo's code, January 2027.)
- 0001 stays true while the option is off. On, a hook still lifts nothing by itself: it checks the words, and the agent's own
  command ends the rule.
- **An agent that opens a terminal of its own can still turn it on** (with `script`, `expect` or a pty from a program), or make
  Node believe it has one. In a terminal window that is open already, the question stands before the person. The hook refuses the plain command and the plain ways to hide it, and no list of patterns can name
  every way to build a command. So this stops an agent that takes a shortcut, not one set on getting around it.
- A part of a sentence still passes where its signs look like an end: an abbreviation before a capital letter ("Dr. …"), a
  line broken in the middle of a sentence by hand, a quote inside one (Don't "end everything" yet). A full stop before a small
  letter is no end, so sentences typed in small letters only may have to go the normal way.
- A sentence can still mean something else with the one beside it: "End everything that was waiting for Ben. But only tomorrow."
  Code can't tell that; the agent judges, and the list shows what was given.
- While it is on, the current message is kept in the session's state, without secrets, until the next one or until it is
  turned off.
- A message with a marker that can't be read (a line ending changed on the way, text added behind it) is nobody's: its words
  don't count, as it may be another agent's.
- `restore` ends the rule that took the other's place only when everything it says holds without it. A block, or a rule that
  covers more, stays until the person ends it.
- A repo that brings its own data folder has the option on if it knows beforehand the path it will have (a dev container,
  say) and names the folder in `SUTARTA_DATA`. Whoever can set that up can bring any other sutarta state the same way.
