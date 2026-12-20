// @ts-check
// The shapes of what sutarta keeps on disk and passes between modules: comments only, for
// `tsc --noEmit` and for the reader. No module loads this file (types are named as
// import('./types.js').X in comments), so it costs a hook nothing.
//
// A released stored shape changes only with a migration (docs/reference.md, "Rules for future
// releases").

// --- memories (<id>.md: frontmatter and a short body) ---------------------------------------------

/** @typedef {'hold'|'task'|'moment'|'block'|'note'|'convention'|'decision'} Kind */

/**
 * A memory's frontmatter.
 * @typedef {object} Meta
 * @property {number} format           the store's format when it was written
 * @property {string} id               20261209-1a2b3c4d
 * @property {'active'|'ended'} status
 * @property {Kind} kind
 * @property {'me'|'team'} audience
 * @property {boolean} [personal]     the person asked to keep it just for themselves (never listed in the repo)
 * @property {string} recorded_at      ISO time
 * @property {string} [recorded_by]
 * @property {string[]} [decided_by]   who said it
 * @property {string} [said_at]        YYYY-MM-DD
 * @property {string|null} [why]
 * @property {string} [host]           the agent it was recorded with
 * @property {string[]} [for]          the only agents it is for
 * @property {string[]} [paths]        a hold's globs (<repo>:<glob> for one repo of a shared space)
 * @property {string[]} [files]        a note's globs
 * @property {string|null} [until]     a hold's condition, in words
 * @property {string|null} [branch]    the branch whose merge ends a hold
 * @property {string|null} [tag]       the tag whose appearing ends a hold
 * @property {string|null} [into]      and the branch it merges into
 * @property {string|null} [base]
 * @property {string|null} [branch_tip]
 * @property {boolean} [ahead]        the branch had commits of its own when the hold was recorded
 * @property {string|null} [last_day]  a hold's last day, YYYY-MM-DD
 * @property {string|null} [ends_in]   the repo whose branch ends it
 * @property {string|null} [task]      a task rule's task, in words
 * @property {string|null} [also]      other words for it
 * @property {string|null} [trigger]   a task rule's command
 * @property {string} [before]         the command a moment rule runs before
 * @property {string|string[]} [run]   a moment rule's command; a block's patterns
 * @property {'active'|'watch'} [state]  a block's state
 * @property {number} [breaches]
 * @property {'strict'} [start]       a block said outright: in force from the start, not after a breach
 * @property {string} [active_since]
 * @property {string} [breach_host]
 * @property {string} [about]          a note's topics
 * @property {string|null} [written]   the instruction file line a block repeats, or the line to place
 * @property {string} [repo]           its home repo in a shared space
 * @property {string[]} [repos]        the repos it applies in ('*': every repo the space lists)
 * @property {string[]} [pending]      the repos a convention still has to be placed in (0.3.0 wrote it)
 * @property {string} [part_scope]     on a linked part: its own paths and files as written (scopePrint)
 * @property {string} [rule_version]   the version that wrote a rule for several repos; none: 0.3.0, which keeps its behaviour
 * @property {Record<string, string|Placed>} [placed]  where it was placed (a date, or who, when and the line's hash)
 * @property {Record<string, Declined>} [declined]
 * @property {string} [link]           the parts of one rule split over shared spaces: an end reaches them all
 * @property {string} [group]          the same as 0.3.0 wrote it; never read, its parts may be moved ones
 * @property {string} [ended_at]
 * @property {string|null} [ended_by]
 * @property {string|null} [ended_why]
 * @property {string} [ended_host]
 */
/** @typedef {{ by?: string, date?: string, hash?: string }} Placed */
/** @typedef {{ by?: string, date?: string, words?: string }} Declined */
/** What a caller gives to have a memory written: the store fills in the rest. @typedef {Partial<Meta> & { kind: Kind }} MetaDraft */

/**
 * @typedef {object} Memory
 * @property {Meta} meta
 * @property {string} body
 * @property {Meta} [printed]      an own rule's fields as they are shown, where they differ from what is stored (store.js asShown)
 * @property {Room} [room]        the shared space it came from
 * @property {string} [space]     which store's folder it is in (store.js, keyOf)
 * @property {boolean} [local]    a change kept on this machine only (no yes to sharing yet)
 * @property {boolean} [team]     just written to a shared space
 */

/** The active rules of a project, by kind. @typedef {{ hold: Memory[], moment: Memory[], task: Memory[], block: Memory[] }} Rules */

/** One entry of the scan index. @typedef {{ f: string, t: number, n: number, meta: Meta, body: string, skip?: undefined }} ScanItem */
/** An entry kept by name only (its text looked like a secret). @typedef {{ f: string, t: number, n: number, skip: true }} SkippedItem */

/** The index of a memory folder. @typedef {{ v: number, key: string, items: Array<ScanItem|SkippedItem> }} ScanFile */

// --- a session's scratch (sessions/<id>.json) ------------------------------------------------------

/**
 * The turn the person's last message started.
 * @typedef {object} Turn
 * @property {Record<string, string>} [grants]  tool call hash to approval digest, empty once spent
 * @property {string} [p]                a hash of the host's id for it
 * @property {'strong'|'soft'|'none'} [cue]
 * @property {boolean} [carried]         the cue came from the message before
 * @property {boolean} [recorded]
 * @property {boolean} [recorded_project]
 * @property {string|null} [placed]      the file sutarta place named
 * @property {string|null} [placed_line] a hash of the line it printed
 * @property {string} [placed_from]      the kept convention it was for
 * @property {boolean} [blocked]         the agent was sent back once
 * @property {boolean} [plain]           the message held only terms for this task (a brief with no decision or correction in it)
 * @property {string} [tree]             a plain turn's working tree at its start (treeKey)
 * @property {boolean} [changed]         a plain turn left the working tree different
 * @property {boolean} [asked]           sutarta said to ask the person
 * @property {boolean} [stopped]
 * @property {Failure[]} [fails]
 * @property {boolean} [lesson]          the same command failed, then worked run differently
 * @property {string|null} [failed]      a hash of the last command that failed
 * @property {boolean} [retry]           a command failed, then another one for the same thing worked
 * @property {string[]} [failedFor]      what the failed command was for, as hashes (learn.js)
 * @property {string[]} [raised]          what raised the end-of-turn ask, for the counts
 * @property {boolean} [saved]            a rule was counted as saved in this turn (since the ask, once asked)
 * @property {boolean} [had]              something was recorded or noted before the ask
 * @property {boolean} [counted]          the answer to the ask was counted
 * @property {boolean} [learned]         a lesson from a failure was recorded
 * @property {boolean} [setup]           a shared space was set up or joined in this turn: no lesson is asked about
 * @property {boolean} [typed]           false: nobody typed this turn's message (a background agent's report, another session, a schedule)
 * @property {string} [said]             the start of the message, secrets taken out (remarks.js)
 * @property {string} [saidId]           the id of the whole message
 * @property {number} [judged]           when the background check of the message began (judge.js)
 * @property {Verdict} [verdict]
 * @property {string|null} [remark]      the remark kept for this turn (remarks.js)
 * @property {boolean} [settled]         the agent's skip was counted (stats.js)
 */
/** What a judge said of a message: some of it should last, none of it, or it says remark `id` again. confidence: 0 to 1, from a judge that gives one; by: which judge; ms: how long it took. @typedef {{ v: 'lesson'|'none'|'returning'|'no answer', id?: string, confidence?: number, by?: string, ms?: number }} Verdict */
/** A failed command, as hashes. @typedef {{ k: string[], h: string, edited: boolean, steps: boolean }} Failure */
/**
 * @typedef {object} SessionState
 * @property {number} [started]
 * @property {string|null} [transcriptPath]  supplied by the session-start hook
 * @property {number} [inputAt]          latest session start, prompt or direct command, to prevent replay
 * @property {Turn} [turn]
 * @property {{ p?: string, cue: string, recorded: boolean, blocked?: boolean }} [prev]
 * @property {Turn} [last]               the last typed turn, while turns nobody typed come after it
 * @property {string[]} [crons]          hashes of the prompts this session has scheduled
 * @property {string[]} [told]           ids of task rules given
 * @property {string[]} [refused]        refuse-once keys
 * @property {string[]} [notes]          ids of notes given
 * @property {string[]} [scoped]         folder-rule files given
 * @property {string[]} [endedTold]
 * @property {string[]} [shared]         shared rules given (<rule>@<repo>, <agent>/ before it for a helper)
 * @property {string[]} [pending]        ids of 0.3.0 pending conventions given at a call into another repo
 * @property {string} [version]          the plugin version whose session start ran
 * @property {string} [restartTold]      the version a restart was asked for
 * @property {number} [skips]            asks answered with a skip
 * @property {boolean} [kept]            something was recorded in this session
 * @property {string[]} [wrote]          knowledge files this session wrote
 * @property {{ key: string, list: ReachedRepo[], more?: boolean }} [near]
 * @property {Record<string, string[]|true>} [moments]   the steps of a moment rule's command that ran
 * @property {string} [after_cleared]
 * @property {Record<string, string[]>} [lines]  hashes of the lines written this turn, by file (reverted.js)
 * @property {boolean} [counted]       this session was counted (unused.js)
 * @property {boolean} [gapTold]       told that the set of secret values is incomplete
 */
/** A repo a session reaches, and the path it reaches it by. @typedef {RepoFacts & { via: string }} ReachedRepo */
/** A knowledge file as last seen: mtime, size and line hashes. @typedef {{ m: number, s: number, h: string[] }} BaselineFile */
/** By a hash of the file's path; _t: when it was taken. @typedef {{ _t?: number, [hash: string]: BaselineFile|number|undefined }} Baseline */

// --- projects and repos ---------------------------------------------------------------------------

/**
 * @typedef {object} Project
 * @property {string} key               a hash: the store folder's name
 * @property {string} root
 * @property {boolean} git
 * @property {string|null} origin       host/owner/name
 * @property {string|null} rootCommit
 * @property {boolean} [shallow]
 */
/** project.json @typedef {Partial<Project> & { format?: number, first_seen?: string, last_seen?: string, roots?: string[] }} ProjectFile */
/**
 * What git says of a repo.
 * @typedef {object} RepoFacts
 * @property {string} root
 * @property {string|null} origin       host/owner/name
 * @property {string|null} rawOrigin    the URL, without its user part
 * @property {boolean} shallow
 * @property {string|null} rootCommit
 * @property {string|null} key          origin, or root:<commit>
 */
/** @typedef {{ name: string, path: string, url: string|null, key: string|null, initialised: boolean }} Submodule */

// --- shared spaces --------------------------------------------------------------------------------

/** One repo a shared space covers (or a pattern, with a line per repo it covers in abouts). @typedef {{ match: string[], about?: string, abouts?: Record<string, string> }} ReposEntry */
/** repos.json @typedef {{ version: number, name?: string, repos: Record<string, ReposEntry> }} ReposJson */

/** @typedef {{ kind: 'folder', location: string, path: string, id: string, url: string, warning?: undefined }} FolderLocation */
/** @typedef {{ kind: 'git', url: string, id: string, warning?: undefined }} GitLocation */
/** @typedef {FolderLocation | GitLocation} Location */
/** A location that can't be used. @typedef {{ warning: string, kind?: undefined, id?: undefined }} BadLocation */
/** @typedef {{ teams: Location[], url: string, warning?: string, error?: undefined }} TeamConfig */
/** @typedef {{ error: string, teams?: undefined, url?: undefined, warning?: undefined }} BadTeamConfig */

/**
 * A shared space that lists a project.
 * @typedef {object} TeamMatch
 * @property {string} dir
 * @property {string} id
 * @property {string} name          what this project is called there
 * @property {string[]} names       that, and its key
 * @property {string} url
 * @property {'git'|'folder'} kind
 * @property {import('./transports/index.js').Transport} transport
 */
/**
 * The same, opened by a store.
 * @typedef {object} RoomState
 * @property {'later'|'none'} push
 * @property {import('./store.js').Store} store
 * @property {boolean} accepted     the person said yes to it on this machine
 * @property {boolean} inFolder
 * @property {import('./transports/index.js').SendResult} [lastCommit]
 */
/** @typedef {TeamMatch & RoomState} Room */

// --- secrets --------------------------------------------------------------------------------------

/** A value of a project's .env. @typedef {{ value: string, strong: boolean, firm: boolean, key?: string }} EnvEntry */
/** What the filter looks for; a plain string is a strong value. @typedef {string | EnvEntry} EnvValue */
/** @typedef {'env'|'shape'|'said'|'assignment'|'random'} SecretKind */
/** @typedef {{ start: number, end: number, kind: SecretKind }} SecretSpan */

// --- shell ----------------------------------------------------------------------------------------

/**
 * One simple command of a command line.
 * @typedef {object} Command
 * @property {string[]} wrappers
 * @property {string[]} tokens             parsed words before removing wrappers, assignments and redirects
 * @property {{ op: string, target: string, body?: string, fd?: string }[]} redirects
 * @property {string[]} argv
 * @property {Record<string, string>} env   its leading VAR=value
 * @property {string} text
 * @property {string|null} op               what joined it to the one before
 * @property {string} [viaScript]           the package.json script it came from
 */

export {};
