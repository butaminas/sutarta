// @ts-check
// The host: what core needs from the agent it runs in. An adapter (adapters/<name>/host.js) builds
// one and passes it to the session engine (session.js) and the command (cli.js). Core never reads a
// host's environment variables, file names, tool names or event names itself; it asks this object.

/**
 * The environment core reads (SUTARTA_SHARED, …), already mapped from the host's own settings.
 * @typedef {Record<string, string|undefined>} Env
 */

/**
 * @typedef {object} Host
 * @property {string} name            the adapter's name (adapters/<name>/), stamped on what it records
 * @property {string[]} [knownHosts]  the agents a rule can be kept for (remember --for)
 * @property {string|null} dataRoot   where sutarta keeps its store; null when unknown (core never
 *                                    picks a default)
 * @property {string|null} [givenData]  the same folder, when the CLI itself gave it to this hook (not a variable the person or a
 *                                    repo set): only then does the project count as worked on with this agent too, and its rules
 *                                    are shared with the person's other agents there (together.js)
 * @property {Env} env                what a session or a command goes by is this with the project's own changes (together.js, envFor)
 * @property {HostFiles} files        the host's instruction files
 * @property {(abs: string, root: string, afterText?: string|null) => WriteKind} writeKind
 *                                    what a write to abs is: 'automem' (the agent's own memory),
 *                                    'knowledge' (an instruction file outside the project), 'outside',
 *                                    or files.kind of its project path
 * @property {(abs: string) => boolean} isAgentMemory   abs is in the agent's own memory
 * @property {string} memoryIndex     the name of that memory's index file (writes to it pass)
 * @property {(root: string, opts?: { wrote?: string[] }) => string[]} knowledgeFiles  absolute paths of the
 *                                    instruction and memory files the sweep checks: the project's, and of
 *                                    `wrote` (the files this session wrote) those of a kind it checks
 * @property {(abs: string, root: string) => boolean} [isSwept]  a file of a kind the sweep checks once this session
 *                                    writes it (the person's own profile files only then)
 * @property {RegExp} writesKnowledge a shell command that writes into one of those files
 * @property {RegExp} [ownEnv]        the names of the host's own environment variables: a command line that sets one changes what sutarta does
 * @property {() => Set<string>|null} heard   the words the person said this session, or null (text.js tokens; each word whole too, as '=submodule-a'; 'yes!' when a message agreed to what was asked)
 * @property {() => Set<string>|null} [lastHeard]  the same, for the person's last message only
 * @property {() => string|null} [personSet]  the shared space locations the person saved in the
 *                                    host's own setting for the plugin, '' when none, null when
 *                                    unreadable (never one a project's settings can set); a git one
 *                                    there needs no other yes
 * @property {(value: string) => SaveResult} [saveShared]  save that setting
 * @property {(on: boolean) => SaveResult} [saveStats]  save "Keep usage stats" (usage_stats); env SUTARTA_STATS=on is the setting as read
 * @property {(call: ToolCall, cwd: string) => string|null} [switchesOff]  what a call would do that switches sutarta off in this CLI ("this …"): with `asks`, the person is asked first
 * @property {(call: ToolCall, cwd: string) => string|null} [guardSetting]  why a call may not run: it would change that
 *                                    setting some other way
 * @property {() => string[]} [agentFolders]  sutarta's data folders in the agent CLIs on this machine, there or not yet: the agent changes none
 * @property {() => string[]|null} [texts]  the person's messages this session, or null
 * @property {(text: string) => boolean} [typed]  false: a message nobody typed (a background agent's report, another session's, a channel's)
 * @property {(text: string) => string} [personPart]  the person's own part of a message, '' when nobody typed any of it: only this is read as a remark
 * @property {(turnId: string) => boolean|null} [typedTurn]  the same for a turn, as the host wrote it down; null: not known
 * @property {boolean} [asks]         it can put a question to the person before a call runs, and on a yes run another command in its place. Without it
 *                                    core refuses what needs their approval, and gives the command for their own terminal
 * @property {string} [agentId]       the id by which the marker of a message from this session names it (text.js); none: nobody can tell
 * @property {boolean} [nested]       the CLI was started from inside another one's agent, whose mark is in its environment. The sutarta command then believes
 *                                    nothing about who typed what (cli.js), so with `asks` the person gets the question where it wasn't needed otherwise
 * @property {(argv: string[]) => boolean} [typedByPerson]  did the person just type this sutarta command (its arguments) into the session's own shell prompt, where it
 *                                    gets the same environment as the agent's? Without it nothing run in a session is the person's
 * @property {() => import('./judge.js').Judge[]} [judges]  who may be asked in the background whether a message holds a rule, in order; none: the check is off
 * @property {boolean} [attended]     a person is at this session (false: headless, no greeting)
 * @property {(root: string) => ScopedRule[]} [folderRules]  the instruction files that hold for some paths only
 * @property {RegExp} [agentCommit]   matches the message of a commit the agent made
 * @property {string} [pluginDir]     the folder the plugin runs from
 * @property {string} [version]       the plugin's version ('' when unknown)
 * @property {(info: HandOff) => void} handOff at session start, give the sutarta command what it needs to run
 *                                    in the agent's shell
 * @property {HostScoped} [scoped]    optional: folder rules the shell would otherwise miss
 * @property {(root: string, last: SizeState) => { text: string|null, state: SizeState }} [sizeNotice]  optional: a notice when the main file grows long
 * @property {HostWords} words        host wording in core's messages
 */

/** What a file of the project is ('env': a file meant for keys). @typedef {'always'|'scoped'|'knowledge'|'env'|'other'} FileKind */
/** @typedef {FileKind|'automem'|'outside'} WriteKind */

/**
 * The host's instruction files.
 * @typedef {object} HostFiles
 * @property {(root: string) => string[]} list   relative paths of the files the agent loads
 * @property {(rel: string, afterText?: string|null) => FileKind} kind
 * @property {(root: string) => string} main     the file a project-wide line goes in
 * @property {(root: string, glob: string) => { file: string, isNew: boolean }} folderFile  the file a rule for one folder goes in
 * @property {(glob: string, line: string) => string} folderBody   the text of a new folder file holding one line
 * @property {(root: string) => string[]} [mains]  the project-wide files it loads together (one imports or is the other): a line is
 *                                              replaced in the one it stands in
 * @property {(root: string) => { file: string, paths: string[] }[]} [unloaded]  instruction files of the other agents sutarta knows that
 *                                              this one doesn't load; paths: what a file holds for ([]: the whole project)
 * @property {(root: string, others: string[]) => string|null} [offer]  what to offer the person, once, so that these other agents (by name) read the
 *                                              same instruction files; null: nothing to offer
 * @property {string[]} ownDirs                  the host's own folders in a project (never a rule's subject)
 * @property {number} longLines                  the length past which the host says a file is followed less closely
 */

/** What saving the setting did: done, not possible from here, or an error. @typedef {{ ok?: boolean, unsupported?: boolean, error?: string }} SaveResult */
/** @typedef {{ project: import('./types.js').Project, team: import('./types.js').TeamConfig|import('./types.js').BadTeamConfig|null, sessionId: string|null }} HandOff */
/** What was last said of the main file's length ({}: nothing). @typedef {{ lines?: number }} SizeState */

/**
 * @typedef {object} HostScoped
 * @property {(command: string, opts: { root: string, cwd: string, told: string[] }) => ScopedRule[]} due  rules to hand over
 * @property {(due: ScopedRule[]) => string} text   the context to add
 * @property {(due: ScopedRule[], root: string) => string[]} [loaded]  the files of those the CLI has loaded itself in this conversation
 */
/** @typedef {{ file: string, paths: string[], body: string }} ScopedRule */

/**
 * @typedef {object} HostWords
 * @property {string} remember        how the agent records (a skill name)
 * @property {string} agent           what the person calls the agent
 * @property {string} title           the first line of `sutarta help`
 * @property {string} mainLine        a line in the main file ("a … line")
 * @property {string} agentMemory     the agent's own memory
 * @property {string} keptElsewhere   where else a recorded memory must not also go
 * @property {string} editOnce        how to make the edit sutarta place prints
 * @property {string} editLine
 * @property {string} create
 * @property {(n: number) => string} longFile      why a file past n lines is a problem
 * @property {string} noData          the error when dataRoot is unknown
 * @property {string} teamOff         how to set a shared space
 * @property {(run: string) => string} statsOn  how the person turns usage stats on, as a sentence's end; run, here and below:
 *                                        the whole command for their own terminal, which has no sutarta on its PATH
 * @property {(where: string, run: string, folder: string) => string} setByHand  the step for the person when saveShared is unsupported
 * @property {(on: boolean, run: string) => string} setStats  the same for saveStats, read after "tell the person to" ("open ….")
 * @property {string} [typedHere]     how the person runs a command themselves inside the session ("after ! in this session"), when they can
 * @property {{ where: string, again: string }} [inSandbox]  set while the command runs where it can't save: where that is, and how to run it so that it is saved ('': only the person can)
 */

/**
 * A tool call, as the engine sees it (an adapter maps its host's tools onto this).
 * @typedef {object} ToolCall
 * @property {'read'|'write'|'shell'|'other'} kind
 * @property {string} [file]          the path read or written
 * @property {{ before: string, after: string }|null} [edit]  a write's file text before and after, when known
 * @property {string} [text]          the text a write adds
 * @property {boolean} [notebook]     the write is a notebook cell
 * @property {string} [command]       a shell command
 * @property {string} [output]        a shell command's output (stdout and stderr)
 * @property {string} [error]         a failed call's error
 * @property {boolean} [interrupted]  the person stopped it
 */
export {};
