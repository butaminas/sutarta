// The host: what core needs from the agent it runs in. An adapter (adapters/<name>/host.js) builds
// one and passes it to the session engine (session.js) and the command (cli.js). Core never reads a
// host's environment variables, file names, tool names or event names itself; it asks this object.
//
// @typedef {object} Host
// @property {string} name            the adapter's name (adapters/<name>/), stamped on what it records
// @property {string[]} [knownHosts]  the agents a rule can be kept for (remember --for)
// @property {string|null} dataRoot   where sutarta keeps its store; null when unknown (core never
//                                    picks a default)
// @property {object} env             the environment core reads (SUTARTA_SHARED, …),
//                                    already mapped from the host's own settings
// @property {object} files           the host's instruction files:
//   list(root) → relative paths of the files the agent loads
//   kind(rel, afterText) → 'always' | 'scoped' | 'knowledge' | 'other'
//   main(root) → the file a project-wide line goes in
//   folderFile(root, glob) → { file, isNew }: the file a rule for one folder goes in
//   folderBody(glob, line) → the text of a new folder file holding one line
//   ownDirs → the host's own folders in a project (never a rule's subject)
//   longLines → the length past which the host says a file is followed less closely
// @property {(abs, root, afterText) => string} writeKind
//                                    what a write to abs is: 'automem' (the agent's own memory),
//                                    'knowledge' (an instruction file outside the project), 'outside',
//                                    or files.kind of its project path
// @property {(abs) => boolean} isAgentMemory   abs is in the agent's own memory
// @property {string} memoryIndex    the name of that memory's index file (writes to it pass)
// @property {(root, opts?: { wrote: string[] }) => string[]} knowledgeFiles  absolute paths of the
//                                    instruction and memory files the sweep checks: the project's, and of
//                                    `wrote` (the files this session wrote) those of a kind it checks
// @property {(abs, root) => boolean} [isSwept]  a file of a kind the sweep checks once this session
//                                    writes it (the person's own profile files only then)
// @property {RegExp} writesKnowledge a shell command that writes into one of those files
// @property {() => Set<string>|null} heard   the words the person said this session, or null (text.js tokens; 'yes!' when a message agreed to what was asked)
// @property {() => Set<string>|null} [lastHeard]  the same, for the person's last message only
// @property {() => string|null} [personSet]  the shared space locations the person saved in the
//                                    host's own setting for the plugin, '' when none, null when
//                                    unreadable (never one a project's settings can set); a git one
//                                    there needs no other yes
// @property {(value) => object} [saveShared]  save that setting: { ok }, { unsupported } (this host
//                                    can't from here) or { error }
// @property {(call, cwd) => string|null} [guardSetting]  why a call may not run: it would change that
//                                    setting some other way
// @property {() => string[]|null} [texts]  the person's messages this session, or null
// @property {boolean} [attended]     a person is at this session (false: headless, no greeting)
// @property {(info) => void} handOff at session start, give the sutarta command what it needs to run
//                                    in the agent's shell ({ project, team, sessionId })
// @property {object} [scoped]        optional: folder rules the shell would otherwise miss
//   due(command, { root, cwd, told }) → rules to hand over; text(due) → the context to add
// @property {(root, last) => {text, state}} [sizeNotice]  optional: a notice when the main file grows long
// @property {object} words           host wording in core's messages:
//   remember        how the agent records (a skill name)
//   agent           what the person calls the agent
//   title           the first line of `sutarta help`
//   mainLine        a line in the main file ("a … line")
//   agentMemory     the agent's own memory
//   keptElsewhere   where else a recorded memory must not also go
//   editOnce, editLine, create   how to make the edit sutarta place prints
//   scopedTo(glob)  how a folder rule is scoped
//   longFile(n)     why a file past n lines is a problem
//   noData          the error when dataRoot is unknown
//   teamOff         how to set a shared space
//   setByHand(where)  the step for the person when saveShared is unsupported
//
// A tool call, as the engine sees it (an adapter maps its host's tools onto this):
// @typedef {object} ToolCall
// @property {'read'|'write'|'shell'|'other'} kind
// @property {string} [file]          the path read or written
// @property {{before: string, after: string}|null} [edit]  a write's file text before and after, when known
// @property {string} [text]          the text a write adds
// @property {boolean} [notebook]     the write is a notebook cell
// @property {string} [command]       a shell command
// @property {string} [output]        a shell command's output (stdout and stderr)
// @property {string} [error]         a failed call's error
// @property {boolean} [interrupted]  the person stopped it
export {};
