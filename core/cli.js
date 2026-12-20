// @ts-check
// sutarta: the command the agent runs (in its shell) to record, place, end and list project memories.
// Host details (data folder, wording, instruction files) come from the host object main() is given.
// Exit codes: 0 done; 2 a field is missing or wrong (stderr says what to add); 3 refused, it holds a
// secret; 4 refused once, it belongs elsewhere (stderr says how to override).
import { say as out, warn as err } from './out.js';
import fs from 'node:fs';
import path from 'node:path';
import { identify, whoami } from './project.js';
import { incomplete, watch } from './secretset.js';
import { Store, openStore, readIdentity, SecretError, shortHash, ID_RE, saveWalks, readMemory, keyOf, shownMeta } from './store.js';
import { walkSession } from './walk.js';
import { attribution, localDate } from './render.js';
import { place, resolveWho, resolveWhen, Refusal } from './place.js';
import { provenanceLines } from './lines.js';
import { findSecrets, envNamesIn } from './secrets.js';
import { TEMP, PROV, rulePart, normLine } from './text.js';
import { parseUntil, conditionMet, taskWords, noteTopics, MERGE_WORD } from './rules.js';
import { commands as shellCommands, matched as shellWords } from './shell.js';
import { canonical, tooBroad } from './rules.js';
import { teamConfig, connect, describe, otherProjects, noteHint, repoMatch, repoKey, pathsFor, parseLocation, parseLocations, mayUse, quoted, coverPattern, ownerSaid, cover, setAbout, ABOUT_MAX } from './team.js';
import { rooms, roomAccepted, planRooms, parseRepos, appliesLine, newLink, roomStore, sendRoom, rebaseGlobs, globsFor, runIn, findInRooms, siblings, linkKey, nearby, partPrint, groupSiblings, scopePrint } from './route.js';
import { sharedDelivery } from './delivery.js';
import { markRoomAccepted, removeDir, removeFile, moveDir, markHere } from './store.js';
import { unsent } from './transports/git.js';
import { README as FOLDER_README } from './transports/folder.js';
import { reposUnder, rootOf, realish } from './repos.js';
import { syncListing } from './listing.js';
import { sharedRules, reach, RULE_VERSION } from './shared-rules.js';
import { checkStaged, hookState, installHook, removeHook, hookLine } from './check.js';
import { consume } from './approval.js';
import { authority, sameCommand } from './guards.js';
import { parseArgs, needsPerson, changesRules } from './args.js';
import { whyPath } from './why.js';
import { known, quoted as quotedRemark } from './remarks.js';
import { bump, bumpSaved, statsText, summarize, projectsIn, report, sinceDay, useStats, statsKept, purgeStats, statsOff } from './stats.js';

/** @import { Host } from './host.js' */
/** @import { Memory, Meta, MetaDraft, Project, SessionState, Turn } from './types.js' */
/** @import { Options } from './place.js' */
/** @import { Plan, PlanPart, ReadableRoom, ReposSpec } from './route.js' */
/** @import { Args } from './args.js' */

// A program name that resolves: a path to a file, or a name found on PATH.
/** @param {string} prog */
function onPath(prog) {
  if (!prog || !/^[\w./+-]+$/.test(prog)) return false;
  if (prog.includes('/')) return fs.existsSync(prog);
  return String(process.env.PATH || '').split(path.delimiter).some((d) => { try { return fs.statSync(path.join(d, prog)).isFile(); } catch { return false; } });
}
import { splitGlobs, validGlob, matchesAny } from './glob.js';
import { noReason, unsaidWords, unsaidRefusal, reasonOf, LEFT_OUT } from './heard.js';

/** --since, read; a refusal when it can't be. @param {string} name @param {Record<string, unknown>} opt */
function sinceOf(name, opt) {
  try { return sinceDay(opt.since); } catch (e) { throw new Refusal(2, `sutarta ${name}: ${e instanceof Error ? e.message : e}.`); }
}
// A moment or task rule that applies only when a change touches some files.
/** @param {{ files?: string[] }} meta */
const onFiles = (meta) => ((meta.files || []).length ? `; only when it changes: ${meta.files?.join(', ')}` : '');
const HELP = (/** @type {string} */ title, /** @type {boolean} */ shared) => `${title}

  sutarta place --kind decision|convention|lesson --text '…' --who '…' [--when '…'] --why '…' --where <folder>|all
      a lesson learned from a failure: --failed '<the command that failed>' instead of --who
      Where a lasting rule goes and the exact line to write. Writes nothing itself.
  sutarta remember --kind hold|task|moment|block|note --text '…' --who '…' [--when '…'] --why '…'
      hold:   --until '<what ends it>' --paths '<glob>[,<glob>]'
      task:   --task '<the kind of task, in the words people use>' [--trigger '<command>[,<command>]'] [--files '<globs>'] [--until '<when it ends>']
      moment: --before '<command>' --run '<the command that must run first>' [--files '<globs>'] [--until '<when it ends>']
      block:  --run '<commands that break the rule, comma-separated>' and/or --paths '<files it protects>' [--written '<file that already says so>'] [--start strict: said outright, stopped from the first time]
      note:   --about '<topics, comma-separated>' [--files '<globs>']  a fact the other repos must account for
      other repos (with a shared space): --repos this|all|<names> [--room <name>]; one agent only: --for <host>
      Keeps a rule that ends or applies only at one moment. The plugin brings it up by itself.
  sutarta end <id> --why '…'        a kept rule no longer applies (--in me|<space>: when two have the id)
  sutarta list [--all] [--kind k]    what is recorded (--all includes ended ones)
  sutarta why <path>                 every rule about a file or folder: what it does there, who said it and why
  sutarta stats [--all] [--since 7d|<date>]   what sutarta did here (--all: every project on this machine); off unless the person turned usage stats on
  sutarta stats on|off               turn usage stats on or off (only when the person asks); off deletes what was kept
  sutarta report [--since 7d] [--names]   a summary to paste: numbers only, projects by number (--names: by folder name)
  sutarta check                      does what is staged break a hold or a block? Exit code 5 if it does
  sutarta hook install|remove|status   the git hook that runs the check before each commit (only when the person asks for it)
  sutarta status                     where this project's memories are kept
${shared ? `  sutarta place … --repos <names>|all   a convention or decision for several repos: one shared rule, given to each at every session start; no file is edited
  sutarta place --from <id> [--in <space>] [--decline '<their words>']   on request, write a shared one into this repo's files (or, on the person's no, decline it here)`
    : `  sutarta place … --repos <names>|all   a convention or decision for other repos: each places it at its next session
  sutarta place --from <id> [--in <space>] [--decline '<their words>']   place (or, on the person's no, decline) one kept for this repo`}
  with a shared space:
  sutarta remember … --audience me   keep it for yourself (personal, or only for today); default: the shared space
  sutarta move <id> --to shared|me   share a memory, or keep it just for yourself
  sutarta shared status|connect [--team <url>] [--as <name>]  the shared spaces, and sharing this project's memory in one (--as: this repo is the listed repo <name>, reached under another URL, such as an ssh host alias)
  sutarta shared use <folder or git URL>   keep rules in a shared space the person named: saves it in their setting and puts this project in it
  sutarta shared cover <host>/<owner>/* [--team <url>]   every repo of an owner the person named shares rules in the space
  sutarta shared about '<one line>'   what this repo is (from its README or package description), at most ${ABOUT_MAX} characters; never over a line already there
  sutarta shared show | accept <name> | remove <name>   what each holds; the person's yes to one; removing one (only on their words)
`;

// After a change to the team clone: push it now, and say what happened.
/** @param {Store} store @param {{ ended?: boolean }} [opts] */
function shareNote(store, { ended = false } = {}) {
  if (!store.team) return '';
  if (store.team.inFolder) return ended ? '' : ` Kept in the shared space in ${store.team.dir}.`;
  const c = store.team.lastCommit;
  if (c && c.error) return ` Not shared: ${c.error}.`;
  const p = store.team.transport.send({ envValues: store.envValues });
  return p.error ? ` Saved in the shared space; the push failed (${p.error}) and is retried at the next session start.` : ' Sent to the shared space.';
}

// An option's text, or undefined when it wasn't given. Given without a value, it is refused: it would
// otherwise be dropped without a word (a --trigger or an --until that never counts).
/** @param {string} cmd @param {Options} opt @param {string} key */
function textOf(cmd, opt, key) {
  const v = opt[key];
  if (v === undefined || typeof v === 'string') return v;
  throw new Refusal(2, `sutarta ${cmd}: --${key} needs a value (in quotes when it has a space). Nothing was done.`);
}

// The host this run serves and its data folder (set by main before any command runs).
/** @type {Host} */
let host;
// The person is running this exact command at a terminal or through the host's direct input.
let direct = false;
/** @type {string} */
let dataRoot;
/** @param {Project} project @param {import('./store.js').OpenOptions} [opts] */
const open = (project, opts) => {
  walkSession({ data: dataRoot, sid: process.env.SUTARTA_SESSION || null, save: saveWalks }); // the session's walks
  return openStore(project, { data: dataRoot, env: host.env, hostName: host.name, ...opts });
};

function projectHere(env = process.env) {
  const dir = env.SUTARTA_PROJECT_ROOT || process.cwd();
  return readIdentity(dataRoot, dir) || identify(dir);
}

// Mark the current turn in the session scratch (read when the turn ends).
/** @param {Store} store @param {Turn} patch */
function markTurn(store, patch) {
  const sid = process.env.SUTARTA_SESSION;
  if (!sid || direct) return;
  try { store.updateSession(sid, (cur) => { cur.turn = { ...(cur.turn || {}), ...patch }; }); } catch { /* best effort */ }
}

// When a rule with an end ends, as sutarta list shows it.
/** @param {Meta} meta */
function endsWhen(meta) {
  if (meta.status === 'ended') return `ended ${String(meta.ended_at || '').slice(0, 10)}`;
  if (meta.branch) return `ends when ${meta.branch} is merged into ${meta.into}${meta.last_day ? ` or after ${meta.last_day}` : ''}`;
  if (meta.tag) return `ends when the tag ${meta.tag} exists${meta.last_day ? ` or after ${meta.last_day}` : ''}`;
  if (meta.last_day) return `ends by itself after ${meta.last_day}`;
  return 'ends only with sutarta end';
}


/** @typedef {'hold'|'task'|'moment'|'note'|'block'} KeptKind */
/** @param {unknown} kind @returns {kind is KeptKind} */
const isKept = (kind) => typeof kind === 'string' && Object.hasOwn(KEPT, kind);
/** @type {Record<KeptKind, { need: string[], msg: string }>} */
const KEPT = {
  hold: { need: ['until', 'paths'], msg: "sutarta remember: a hold needs --until '<what ends it: a branch merged, a date, a file that appears>' and --paths '<what it covers>'" },
  task: { need: ['task'], msg: 'sutarta remember: a task rule needs --task \'<the kind of task it is for, e.g. "cutting a version">\'' },
  moment: { need: ['before', 'run'], msg: 'sutarta remember: a moment rule needs --before \'<the command it comes before, e.g. "git commit">\' and --run \'<the command that must run first>\'' },
  note: { need: ['about'], msg: "sutarta remember: a note needs --about '<the topics that bring it up in the other repos, comma-separated, in the words someone working there would use: login, logout, user session>'" },
  block: { need: [], msg: "sutarta remember: a block needs --run '<every command that breaks the rule, comma-separated, as the project spells them (package scripts too)>' and/or --paths '<the files it protects>'" },
};
const list = (/** @type {string} */ v) => v.split(',').map((x) => x.trim().replace(/^\.\//, '')).filter(Boolean);

// Who said it, in words: 'Ana and Ben' ('me' is the person here). A --who with no name in it (',') is refused, so a
// rule is never kept under nobody's name.
/** @param {string} cmd @param {string} who @param {string} root */
function whoSaid(cmd, who, root) {
  const names = resolveWho(who, root);
  if (!names) throw new Refusal(2, `sutarta ${cmd}: --who has no name in it. Give who said it (me = the person you are talking to; several: 'Ana, me').`);
  return names;
}

// --- memories for other repos ------------------------------------------------------------------------

// The agents a rule can be kept for (--for): the hosts sutarta has adapters for (host.knownHosts).
/** @param {string} cmd @param {Options} opt */
function forOption(cmd, opt) {
  if (opt.for === undefined) return null;
  const HOSTS = host.knownHosts || [host.name];
  const hosts = opt.for === true ? [] : list(String(opt.for).toLowerCase());
  const bad = hosts.find((h) => !HOSTS.includes(h));
  if (!hosts.length || bad) throw new Refusal(2, `sutarta ${cmd}: --for takes the agents it is only for: ${HOSTS.join(', ')}${bad ? ` ("${bad}" is not one)` : ''}. Leave it out for a rule every agent follows.`);
  return [...new Set(hosts)];
}
// A shared space by its name (repos.json `name`, else the last part of its location).
/** @param {{ id: string, url: string }} t */
const roomLabel = (t) => rooms(dataRoot, host.env).find((r) => r.id === t.id)?.name || t.url;
// Every file an id names, each a rule of its own: this machine's, and one per shared space that has it.
// away: kept there for other repos, so it is changed in that space only.
/** @typedef {{ space: string, own?: boolean, also: string[], m: Memory, away: ReadableRoom|null }} Named */
// raw: a room's file as written (`place`, as 0.3.0 read it).
/** @param {Store} store @param {string} id @param {{ raw?: boolean }} [opts] @returns {Named[]} */
function named(store, id, { raw = false } = {}) {
  if (!ID_RE.test(id)) return [];
  const own = readMemory(store.memDir, id, host.name);
  /** @type {Named[]} */
  const out = own ? [{ space: 'me', own: true, also: [], m: store.asShown({ ...own, space: store.space }), away: null }] : [];
  const all = rooms(dataRoot, host.env);
  for (const r of all) {
    const here = raw ? null : store.rooms.find((x) => x.id === r.id);
    let m = null;
    try { m = here ? store.readIn(here, id) : null; } catch { /* not this one */ }
    const far = m ? null : findInRooms(dataRoot, host.env, id, host.name, r.id);
    const found = m || far?.m;
    if (!found) continue;
    // Two spaces may carry one name, or one may be called "me", which means this machine's own: then
    // the address says which.
    const shared = r.name === 'me' || all.some((x) => x.id !== r.id && x.name === r.name);
    out.push({ space: shared ? r.url : r.name, also: [r.id, r.url], m: found, away: m ? null : far?.room || null });
  }
  return out;
}
// The one rule an id names for a command: the only one there is, the one --in says, or a question.
// Whatever the command does, it does to that file and no other.
/** @param {string} cmd @param {Store} store @param {string} id @param {Options} opt @param {(c: Named) => boolean} [keep] @returns {Named|null} */
function oneNamed(cmd, store, id, opt, keep = () => true) {
  const all = named(store, id, { raw: cmd === 'place' && !store.delivery }).filter(keep);
  const space = opt.in === undefined ? null : textOf(cmd, opt, 'in') || '';
  // `move` acts only on a rule this project reads.
  const reached = cmd === 'move' && space === null && all.some((c) => !c.away) ? all.filter((c) => !c.away) : all;
  const picked = space === null ? reached : all.filter((c) => c.space === space || c.also.includes(space));
  const list = () => reached.map((c) => `--in ${/\s/.test(c.space) ? `'${c.space}'` : c.space} (${c.m.meta.kind} "${c.m.body.split('\n')[0].slice(0, 80)}"${c.m.meta.status === 'ended' ? ', ended' : ''})`).join('; ');
  if (space !== null && all.length && !picked.length) throw new Refusal(2, `sutarta ${cmd}: no ${id} there, so nothing was changed. It is: ${list()}.`);
  if (picked.length > 1 && (cmd === 'place' || picked.some((c) => c.m.meta.status === 'active'))) throw new Refusal(2, `sutarta ${cmd}: ${id} names ${picked.length} rules, so nothing was changed. Ask the person which one, then run it again with: ${list()}.`);
  return picked.find((c) => c.m.meta.status === 'active') || picked[0] || null;
}
// The agent says the scope back to the person, so a wrong reading of their words is caught at once.
/** @param {Memory} m */
const homeName = (m) => String(m.meta.repo || 'the repo it was said in').split('/').pop();
// A rule against running a command or changing files, kept as a decision, stops nothing by itself.
const FORBIDS = /\b(?:never|don'?t|do not|must not|mustn'?t|no one|nobody)\b[^.]{0,40}\b(?:run|runs|running|execute|call|delete|wipe|reset|drop|touch|change|edit|modify|push|deploy)\b/i;
/** @param {Plan} plan */
const tellWhere = (plan) => ` Tell the person where it applies${plan.left.length ? ' and what was left out' : ''}.`;
// --repos / --room as given, or null for this repo only (no --repos, or --repos this).
/** @param {string} cmd @param {Options} opt */
function scopeSpec(cmd, opt) {
  if (opt.repos === undefined && opt.room === undefined) return null;
  if (opt.repos === true) throw new Refusal(2, `sutarta ${cmd}: --repos needs this, all, or repo names as the shared spaces list them (the session start lists the repos you reach).`);
  if (opt.room === true) throw new Refusal(2, `sutarta ${cmd}: --room needs the name of a shared space (sutarta shared show lists them).`);
  const spec = parseRepos(typeof opt.repos === 'string' ? opt.repos : 'this');
  if (spec.error !== undefined) throw new Refusal(2, `sutarta ${cmd}: ${spec.error}.`);
  if (spec.self && !spec.names.length && opt.room === undefined) return null;
  return spec;
}
// The name a repo has in the rooms this machine reads (the narrowest room's), or null.
/** @param {string|null} key @returns {string|null} */
function nameIn(key) {
  if (!key) return null;
  const hits = rooms(dataRoot, host.env).map((r) => repoMatch(r.dir, key)).find(Boolean);
  return hits ? hits.name : null;
}
// Whether any file of a repo matches these globs (a walk that stops at the first match, skipping
// .git and dependency and build folders, at most 20,000 entries: past that it says yes).
/** @param {string} root @param {string[]} globs */
function anyFileMatches(root, globs) {
  const SKIP = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.venv', 'venv', 'target', '.cache']);
  let seen = 0;
  /** @param {string} dir @param {string} rel @returns {boolean} */
  const walk = (dir, rel) => {
    /** @type {fs.Dirent[]} */
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return false; }
    for (const e of entries) {
      if (++seen > 20000) return true;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { if (!SKIP.has(e.name) && (matchesAny(globs, r) || walk(path.join(dir, e.name), r))) return true; }
      else if (matchesAny(globs, r)) return true;
    }
    return false;
  };
  return walk(root, '');
}
// For a rule kept for other repos: the repos on disk where its --paths match no file (each read as
// that repo reads them), as one sentence, or ''.
/** @param {Project} project @param {Plan} plan @param {string[]|undefined} globs */
function matchEcho(project, plan, globs) {
  if (!Array.isArray(globs) || !globs.length) return '';
  const names = [...new Set(plan.parts.flatMap((p) => p.names))].filter((n) => n !== '*');
  const near = nearbyNamed(project);
  const none = [];
  for (const n of names) {
    const r = near.find((x) => x.name === n);
    if (!r) continue;
    const mine = pathsFor(globs, [n]);
    if (mine.length && !anyFileMatches(r.root, mine)) none.push(`${n} (${mine.join(', ')})`);
  }
  return none.length ? ` No file matches --paths in ${none.join('; ')}: check the folder names there (a path from this repo's root is read from each repo's root), and record it again if they are wrong.` : '';
}
// The repos this session reaches, with their names in the rooms: [{ root, name }].
/** @param {Project} project @returns {{ root: string, name: string }[]} */
function nearbyNamed(project) {
  /** @type {import('./types.js').ReachedRepo[]} */
  let near = [];
  try { near = nearby(project.root, dataRoot); } catch { return []; }
  return near.flatMap((n) => { const name = nameIn(n.key); return name ? [{ root: n.root, name }] : []; });
}
// Where a memory for other repos goes; refused (and the turn marked as asking the person) when it
// can't be told, or a git room hasn't had the person's yes on this machine.
/** @param {string} cmd @param {Project} project @param {Store} store @param {ReposSpec} spec @param {Options} opt @returns {Plan} */
function planFor(cmd, project, store, spec, opt) {
  /** @type {Record<string, string>} */
  let pick = {};
  try { pick = store.getState('room-pick', pick); } catch { /* none */ }
  const plan = planRooms({ data: dataRoot, env: host.env, project, spec, room: typeof opt.room === 'string' ? opt.room : null, pick });
  if (plan.error !== undefined) {
    if (plan.tie) markTurn(store, { asked: true });
    throw new Refusal(2, `sutarta ${cmd}: ${plan.error}.`);
  }
  for (const p of plan.parts) {
    if (roomAccepted(dataRoot, p.room)) continue;
    markTurn(store, { asked: true });
    throw new Refusal(2, `sutarta ${cmd}: it would be kept in ${p.room.name} (${p.room.url}), which sends it off this machine, and the person hasn't said yes to that here. Ask them; on their yes: sutarta shared accept ${p.room.name}, then run this again.`);
  }
  // The person's pick, remembered for this set of repos (one room for all of them) or, in a split,
  // for each repo it settled.
  if (typeof opt.room === 'string' && spec.names.length) {
    const want = opt.room.split(',').map((x) => x.trim()).filter(Boolean);
    const next = { ...pick };
    if (plan.parts.length === 1) { if (want.includes(plan.parts[0].room.name)) next[spec.names.slice().sort().join(',')] = plan.parts[0].room.name; }
    else for (const p of plan.parts) if (want.includes(p.room.name)) for (const n of p.names) next[n] = p.room.name;
    try { store.setState('room-pick', next); } catch { /* asked again next time */ }
  }
  return plan;
}
// This repo's names in a room (its name there, its key), or [].
/** @param {Project} project @param {ReadableRoom} room */
function namesHere(project, room) {
  const key = repoKey(project);
  const m = key ? repoMatch(room.dir, key) : null;
  return m && key ? [...new Set([m.name, key])] : [];
}
/** @param {string[]} names the .env names (none: a key or token) */
const whatSecret = (names) => (names.length ? `the value of ${names.join(', ')} from .env, now known to be a secret` : 'what is now known to be a password, key or token');

// One memory per room of the plan, tied when there are several: by `link` (shared_delivery), else by
// `group` as 0.3.0 did. pending (shared_delivery off): a convention the named repos still have to
// place, not a rule in force there. → { ids, meta (the first one's), sent }.
/** @param {Project} project @param {Store} store @param {Plan} plan @param {MetaDraft} meta @param {string} text @param {{ pending?: boolean }} [opts] */
function writeRouted(project, store, plan, meta, text, { pending = false } = {}) {
  const tie = plan.parts.length > 1 ? newLink() : null;
  /** @type {Meta[]} */
  const metas = [];
  let sent = '';
  for (const p of plan.parts) {
    /** @type {MetaDraft} */
    const m = { ...meta, ...(p.home ? { repo: p.home } : {}), ...(pending ? { pending: p.names } : { repos: p.names }), ...(store.delivery ? { rule_version: RULE_VERSION } : {}), ...(tie ? (store.delivery ? { link: tie } : { group: tie }) : {}) };
    // A rule scoped to another repo's folders stays scoped in this room's part: with the scope emptied
    // it would apply to everything. (shared_delivery off: paths as 0.3.0 wrote them.)
    const scoped = (/** @type {string[]} */ globs, /** @type {boolean} */ keep) => { const own = globsFor(globs, p.names); return own.length || !keep ? own : globs; };
    if (meta.paths) m.paths = scoped(meta.paths, store.delivery);
    if (meta.files) m.files = scoped(meta.files, meta.kind !== 'note');
    if (store.delivery && tie) m.part_scope = scopePrint(/** @type {Meta} */ (m));
    if ((meta.branch || meta.tag) && !meta.ends_in) m.ends_in = p.home;
    const rs = roomStore(p.room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name });
    const r = rs.write(m, text);
    metas.push(r.meta);
    sent += sendRoom(p.room, `add ${r.meta.kind} ${r.meta.id}`, store.envValues);
  }
  return { ids: metas.map((m) => m.id), meta: metas[0], sent };
}

// `place --repos` with shared_delivery off, as 0.3.0: kept as pending in the rooms that list the repos,
// each to write into its own files; this repo, if named, gets the edit now.
/** @param {Project} project @param {Store} store @param {Plan} plan
 * @param {{ opt: Options, heard: (() => Set<string>|null)|undefined, kind: 'convention'|'decision', text: string, who: string, why: string, decided: string[], when: string }} said */
function placeForEach(project, store, plan, { opt, heard, kind, text, why, decided, when }) {
  let here = false;
  /** @type {PlanPart[]} */
  const parts = [];
  for (const p of plan.parts) {
    const mine = namesHere(project, p.room);
    const rest = p.names.filter((n) => !mine.includes(n));
    if (rest.length < p.names.length || (p.names.includes('*') && mine.length)) here = true;
    if (rest.length) parts.push({ ...p, names: rest });
  }
  let edit = '';
  if (here) {
    const r = place({ ...opt, repos: undefined, room: undefined }, { root: project.root, host, envValues: store.guardValues, heard });
    edit = `${r.text}\n`;
    bumpSaved(store, String(kind)); markTurn(store, { saved: true, placed: r.target, placed_line: shortHash(normLine(r.line)) });
  }
  if (!parts.length) { out(`${edit}${appliesLine(plan)}`.trim()); markTurn(store, { recorded: !here }); return 0; }
  const me = whoami(project.root);
  /** @type {MetaDraft} */
  const meta = { kind, decided_by: decided, said_at: when, recorded_by: me, why: reasonOf(why) === 'none' ? null : reasonOf(why), audience: 'team' };
  const w = writeRouted(project, store, { ...plan, parts }, meta, text.trim(), { pending: true });
  const names = parts.flatMap((p) => (p.names.includes('*') ? [`every repo ${p.room.name} lists`] : p.names));
  const stops = FORBIDS.test(text) ? ` A ${kind} stops nothing by itself: if it forbids a command or a change to files, also record a block, which stops every spelling of it there: sutarta remember --kind block --text '…' --who '…' --why '…' --run '<the commands>' and/or --paths '<the files>' --repos ${names.join(',')}.` : '';
  out(`${edit}Kept ${kind} ${w.ids.join(' and ')} for ${names.join(', ')}: each places it in its own instruction files at its next session; until then sutarta gives it to ${host.words.agent} there. ${appliesLine(plan)}${w.sent}${tellWhere(plan)}${stops}`);
  if (!here) { bumpSaved(store, String(kind)); markTurn(store, { saved: true, recorded: true }); }
  return 0;
}

// `sutarta shared use <location>`: the person named where their repos share rules. Put this project in
// it, then save it in their setting, next to what is there. Only a location from their own messages.
/** @param {Args} args */
function useSpace({ pos, opt }) {
  const opts = { dataRoot };
  const extra = Object.keys(opt).length || pos.length > 2;
  if (extra) throw new Refusal(2, 'sutarta shared use: give one location, a folder or a git URL (in quotes when it has a space)');
  const r = mayUse(direct ? [pos[1]] : host.texts ? host.texts() : null, pos[1], opts);
  if (r.no !== undefined) throw new Refusal(2, `sutarta shared use: ${r.no}`);
  const loc = parseLocation(r.where, opts);
  if (loc.warning !== undefined) throw new Refusal(2, `sutarta shared use: ${loc.warning}`);
  const saved = host.personSet ? host.personSet() : null;
  if (saved == null) throw new Refusal(1, `sutarta shared use: the person's settings can't be read, so nothing was changed. ${host.words.setByHand(r.where)}`);
  const before = (parseLocations(saved, opts) || {}).locations || [];
  const already = before.some((l) => l.id === loc.id);
  const value = already ? saved : [saved, quoted(r.where)].filter(Boolean).join(' ');
  const project = projectHere();
  const cfg = teamConfig({ SUTARTA_SHARED: value }, opts);
  if (!cfg || cfg.error !== undefined) throw new Refusal(2, `sutarta shared use: ${cfg ? cfg.error : 'give a folder or a git URL'}`);
  const store = open(project, { push: 'none' });
  // First into the space (a git URL that can't be reached is said before anything is saved).
  const c = repoKey(project) ? connect(dataRoot, cfg, project, { team: r.where, envValues: store.envValues }) : null;
  // A repo is in one shared space: one listed in another already stays there, and the new one is saved.
  if (c && c.error !== undefined && !c.listedIn) throw new Refusal(c.refused ? 2 : 1, `sutarta shared use: ${c.error} Nothing was saved.`);
  const listed = c && c.error !== undefined ? `This repo stays in ${c.listedIn} (a repo is in one shared space); the new one is for the person's other repos.` : c ? `This repo is in it as "${c.name}"${c.already ? ' (it was already)' : ''}${!c.already && !c.inFolder && !c.pushed ? `; the push failed (${c.pushError}) and is retried at the next session start` : ''}.` : "This project has no git history another checkout could know it by, so it isn't listed there; its own rules stay here.";
  if (!already) {
    /** @type {import('./host.js').SaveResult} */
    const s = host.saveShared ? host.saveShared(value) : { unsupported: true };
    if (s.unsupported) { out(`${listed} The setting isn't saved yet. ${host.words.setByHand(value)}`); return 0; }
    if (s.error) throw new Refusal(1, `sutarta shared use: ${listed} The setting could not be saved: ${s.error}. ${host.words.setByHand(value)}`);
  }
  if (loc.kind === 'git') markRoomAccepted(dataRoot, loc.id, { setting: true });
  markTurn(store, { recorded: true });
  const ask = c && c.error === undefined && needsAbout(c, repoKey(project)) ? ` ${ABOUT_ASK}` : '';
  out(`Saved: ${r.where} is ${before.length && !already ? 'now also ' : ''}the shared space. ${listed} ${loc.kind === 'git' ? 'Everyone who can read that git repo reads the rules kept there.' : 'It stays on this machine.'} Sessions started from now on keep holds, task and moment rules, blocks and notes there. In each other repo that should share them, the person asks the same, or covers every repo of an owner: sutarta shared cover <host>/<owner>/*.${ask}`);
  return 0;
}

// What a repo newly in a space is asked for: its one line there, written by the agent from what the repo says of itself.
const ABOUT_ASK = `Give this repo its one line there: read its README (or package description) and run sutarta shared about '<what it is, at most ${ABOUT_MAX} characters>'.`;
/** @param {{ dir: string }} room @param {string|null} key */
const needsAbout = (room, key) => { try { const m = repoMatch(room.dir, key); return !!m && !m.about; } catch { return false; } };

// `sutarta shared cover <host>/<owner>/*`: every repo of an owner the person named in their own words
// shares rules in the space, by one pattern entry in its repos.json.
/** @param {Args} args */
function coverOwner({ pos, opt }) {
  if (pos.length > 2) throw new Refusal(2, 'sutarta shared cover: give one owner, as <host>/<owner>/*');
  const c = coverPattern(pos[1]);
  if (c.error !== undefined) throw new Refusal(2, `sutarta shared cover: ${c.error}`);
  const cfg = teamConfig(host.env, { dataRoot });
  if (!cfg) throw new Refusal(2, `sutarta shared cover: no shared space is set. First the person names one: sutarta shared use <location>.`);
  if (cfg.error !== undefined) throw new Refusal(2, `sutarta shared cover: ${cfg.error}`);
  if (!direct && !ownerSaid(host.texts ? host.texts() : null, c.owner)) throw new Refusal(2, `sutarta shared cover: the person hasn't named "${c.owner}" in their own messages this session, so nothing is covered: a yes to a suggestion isn't enough. Ask them which owner's repos should share rules, then run this again.`);
  const project = projectHere();
  const store = open(project, { push: 'none' });
  const r = cover(dataRoot, cfg, { pattern: c.pattern, owner: c.owner, team: textOf('shared cover', opt, 'team') || null, envValues: store.envValues });
  if (r.error !== undefined) throw new Refusal(1, `sutarta shared cover: ${r.error}`);
  if (!r.inFolder) markRoomAccepted(dataRoot, r.id);
  markTurn(store, { recorded: true });
  const where = c.pattern.replace(/\/\*$/, '');
  const pushed = r.already || r.inFolder || r.pushed ? '' : ` (the push failed: ${r.pushError}; it is retried at the next session start)`;
  const here = repoKey(project) && needsAbout(r, repoKey(project)) ? ` ${ABOUT_ASK}` : '';
  out(`${r.already ? `${c.pattern} was already in ${r.url} ("${r.name}").` : `Saved: ${c.pattern} in ${r.url} as "${r.name}"${pushed}.`} Every repo in ${where} now shares rules here, including their own holds and blocks, visible to everyone with access to the space. A repo listed on its own keeps its own entry. Each repo it covers is asked for its one line at its next session.${here}`);
  return 0;
}

// `sutarta shared about '<line>'`: this repo's one line in the space that lists it.
/** @param {Args} args */
function aboutRepo({ pos }) {
  if (pos.length > 2) throw new Refusal(2, "sutarta shared about: give the line in quotes: sutarta shared about '<what this repo is>'");
  const project = projectHere();
  const store = open(project, { push: 'none' });
  const key = repoKey(project);
  if (!store.team || !key) throw new Refusal(2, 'sutarta shared about: no shared space lists this repo (sutarta shared status says why).');
  if (!store.team.accepted) throw new Refusal(2, `sutarta shared about: the person hasn't said yes to keeping this repo's memory in ${store.team.url} on this machine, so nothing is written there.`);
  const r = setAbout(store.team, key, pos[1], store.envValues);
  if (r.error !== undefined) throw new Refusal(r.refused ? 2 : 1, `sutarta shared about: ${r.error}`);
  out(`Saved this repo's line in ${store.team.url}: "${String(pos[1]).replace(/\s+/g, ' ').trim()}".${store.team.inFolder || r.pushed ? '' : ` The push failed (${r.pushError}); it is retried at the next session start.`}`);
  return 0;
}

/** The commands: each returns the exit code. @type {Record<string, (args: Args) => number>} */
const commands = {
  help() { out(HELP(host.words.title, sharedDelivery(host.env))); return 0; },

  status() {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const active = store.list().length, all = store.list({ status: null }).length;
    out(`project: ${project.root}\nstore: ${store.dir}\nmemories: ${active} active, ${all - active} ended\nnode: ${process.version}\n${describe(dataRoot, project, host.env)}`);
    return 0;
  },

  place({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    /** @type {(() => Set<string>|null)|undefined} */
    let heard = direct ? undefined : () => host.heard();
    let fromKey = '';
    let kept = false; // a rule kept earlier: its saved words and reason go into the file as they are
    // --from <id>: a convention or decision kept in a shared space for this repo, placed here now.
    if (opt.from !== undefined) {
      if (scopeSpec('place', opt)) throw new Refusal(2, 'sutarta place: --from places a kept convention in this repo; leave out --repos.');
      const from = textOf('place', opt, 'from') || '';
      // Only what is kept for this repo counts; two spaces with one id ask which.
      const roomOf = (/** @type {Named} */ c) => rooms(dataRoot, host.env).find((r) => r.id === c.also[0]);
      const forHere = (/** @type {Named} */ c) => {
        const room = c.own ? null : roomOf(c);
        const meant = store.delivery ? c.m.meta.pending || c.m.meta.repos : c.m.meta.pending;
        if (!room || !['convention', 'decision'].includes(c.m.meta.kind) || !Array.isArray(meant)) return false;
        // "every repo" is every repo that space lists.
        const names = namesHere(project, room);
        return names.length > 0 && (meant.includes('*') || meant.some((n) => names.includes(n)));
      };
      const one = oneNamed('place', store, from, opt, forHere);
      const room = one ? roomOf(one) : null;
      if (!one || !room) throw new Refusal(2, `sutarta place: --from ${from} is not a convention or decision kept for this repo (the session start names them).`);
      const found = { room, m: one.m };
      const mine = namesHere(project, room);
      if (opt.decline !== undefined) {
        if (typeof opt.decline !== 'string' || noReason(opt.decline) || (heard && unsaidWords(opt.decline, heard).length)) throw new Refusal(2, "sutarta place: --decline takes the person's own words for not wanting it in this repo; ask them first.");
        if (!roomAccepted(dataRoot, found.room)) throw new Refusal(2, `sutarta place: ${found.room.name} hasn't had the person's yes on this machine (sutarta shared accept ${found.room.name}).`);
        const rs = roomStore(found.room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name });
        // Declined in this checkout; the repo where it was said hears of it at its next session.
        // By id alone, as 0.3.0 marked it, while no other space has a rule of this id.
        const twin = store.delivery || store.rooms.filter((r) => r.store.hasOwn(from)).length > 1;
        markHere(store, project.root, twin ? `${from}@${found.room.id}` : from, { declined: String(opt.decline).slice(0, 200) });
        rs.update(from, (m) => ({ declined: { ...(m.declined || {}), [mine[0]]: { by: whoami(project.root), date: localDate(new Date()), words: String(opt.decline).slice(0, 200) } } }));
        out(`Declined here: "${found.m.body.split('\n')[0]}" won't be asked about in this checkout again; ${homeName(found.m)} is told at its next session.${sendRoom(found.room, `decline ${from} for ${mine[0]}`, store.envValues)}`);
        markTurn(store, { recorded: true });
        return 0;
      }
      const secret = store.storedSecret(from, path.join(found.room.dir, 'memories'));
      if (secret) throw new Refusal(3, `sutarta place: ${from} holds ${whatSecret(secret)}, so nothing was placed, and it stays as it is. Tell the person; if the rule still holds without that value, record it again with the value left out.`);
      const m = found.m.meta;
      fromKey = `${from}@${found.room.id}`;
      opt = { ...opt, kind: m.kind, text: found.m.body.split('\n')[0], who: (m.decided_by || [m.recorded_by || 'unknown']).join(', '), when: m.said_at || 'today', why: m.why || 'none' };
      heard = undefined; // the reason was heard where it was said
      kept = true;
    }
    const spec = scopeSpec('place', opt);
    const paused = incomplete();
    if (paused) throw new Refusal(3, `sutarta place: not saved. sutarta ${paused}. Tell the person.`);
    if (spec && opt.kind === 'lesson') throw new Refusal(2, 'sutarta place: a lesson belongs to a command in one repo; --repos is for a convention or decision.');
    if (!spec) {
      const r = place(opt, { root: project.root, host, envValues: store.guardValues, heard, kept });
      let hint = '';
      if (store.team && opt.from === undefined) {
        const others = otherProjects(store.team.dir, store.team.names);
        if (others.length) hint = store.team.accepted
          ? `\nShared space: ${noteHint(others, store.delivery)} If it is one, run that instead of the edit above; if it only concerns this repo, make the edit. ${store.delivery ? 'If they said the shared space, the team or all repos: run sutarta place … --repos all instead (one shared rule, no file edit).' : 'A convention for other repos too: sutarta place … --repos <names>.'}`
          : `\nShared space: ${store.team.url} also lists ${others.join(', ')}. If this is something those repos must account for, the person has to say yes to that shared space first (sutarta shared accept); then record it as a note (sutarta remember --kind note) instead of the edit above.`;
      }
      out(r.text + hint);
      bumpSaved(store, String(opt.kind || 'convention')); markTurn(store, { saved: true, placed: r.target, placed_line: shortHash(normLine(r.line)), ...(fromKey ? { placed_from: fromKey } : {}) });
      return 0;
    }
    // For several repos: one rule in the shared spaces that list them, in force there. Nothing is written
    // into any repo's files: sutarta gives it to the agent in each.
    const { kind } = opt;
    if (kind !== 'convention' && kind !== 'decision') throw new Refusal(2, 'sutarta place: --kind must be decision or convention for other repos.');
    const need = (/** @type {string} */ k) => { const v = opt[k]; if (typeof v === 'string' && v) return v; throw new Refusal(2, `sutarta place: add --${k} '…'`); };
    const text = need('text'), who = need('who'), why = need('why');
    if (heard && unsaidWords(why, heard).length) throw new Refusal(2, unsaidRefusal('sutarta place', why));
    const decided = whoSaid('place', who, project.root).split(/, | and /);
    const when = resolveWhen(opt.when ?? 'today');
    if (!when) throw new Refusal(2, `sutarta place: --when '${opt.when}' is not a day I can resolve. Use today, yesterday, 'N days ago', a weekday name, or YYYY-MM-DD.`);
    if (findSecrets([text, who, why].join('\n'), { envValues: store.envValues }).length) throw new Refusal(3, "sutarta place: the text holds what looks like a secret. Memories never hold a secret: run it again with the value left out, and tell the person it isn't kept.");
    const plan = planFor('place', project, store, spec, opt);
    if (!store.delivery) return placeForEach(project, store, plan, { opt, heard, kind, text, who, why, decided, when });
    const me = whoami(project.root);
    /** @type {MetaDraft} */
    const meta = { kind, decided_by: decided, said_at: when, recorded_by: me, why: reasonOf(why) === 'none' ? null : reasonOf(why), audience: 'team' };
    const folder = typeof opt.where === 'string' && !/^(?:all|\.)$/i.test(opt.where) ? opt.where.replace(/\/+(?:\*\*)?$/, '') : '';
    if (folder) {
      const names = [...new Set(plan.parts.flatMap((p) => p.names))];
      const r = rebaseGlobs([`${folder}/**`], { root: project.root, names, nameOf: (k) => nameIn(k), data: dataRoot });
      if (r.error !== undefined) throw new Refusal(2, `sutarta place: --where ${r.error}.`);
      meta.paths = r.globs;
    }
    const w = writeRouted(project, store, plan, meta, text.trim());
    const every = [...new Set(plan.parts.flatMap((p) => (p.names.includes('*') ? ['all'] : p.names)))].join(',');
    const stops = FORBIDS.test(text) ? ` A ${kind} stops nothing by itself: if it forbids a command or a change to files, also record a block, which stops every spelling of it there: sutarta remember --kind block --text '…' --who '…' --why '…' --run '<the commands>' and/or --paths '<the files>' --repos ${every}.` : '';
    out(`Kept ${kind} ${w.ids.join(' and ')} (${attribution(w.meta, { me })}) as one shared rule. ${appliesLine(plan)}${w.sent}${tellWhere(plan)} sutarta gives it to ${host.words.agent} in those repos at every session start, so don't write it into ${host.words.keptElsewhere}, and open no pull request for it.${stops}`);
    bumpSaved(store, String(kind)); markTurn(store, { saved: true, recorded: true, recorded_project: true });
    return 0;
  },

  remember({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const { kind, text, who, why } = opt;
    if (typeof kind === 'string' && ['decision', 'convention', 'lesson'].includes(kind)) throw new Refusal(2, `sutarta remember: --kind ${kind} lives in the project's files. Use: sutarta place --kind ${kind} …${kind !== 'lesson' ? ' (for other repos too: --repos <names>)' : ''}`);
    if (!isKept(kind)) throw new Refusal(2, 'sutarta remember: --kind must be hold, task, moment, block or note. For a decision, convention or lesson use: sutarta place');
    const spec = scopeSpec('remember', opt);
    if (kind === 'note' && !spec && !store.team) throw new Refusal(2, "sutarta remember: a note reaches the other repos of a shared space, and this project isn't in one. For other repos it reaches: --repos <names> (the start of the session lists them). A decision for this project goes to its files: sutarta place --kind decision …");
    if (kind === 'note' && !spec && store.team && !store.team.accepted) throw new Refusal(2, `sutarta remember: a note is shared with every repo ${store.team.url} lists, and the person hasn't said yes to it on this machine. Ask them; on their yes: sutarta shared accept ${roomLabel(store.team)}, then this again. Otherwise record it for this project only: sutarta place --kind decision …`);
    if (!text || typeof text !== 'string') throw new Refusal(2, "sutarta remember: add --text '<the rule in one sentence, in the person's words>'");
    if (!who || typeof who !== 'string') throw new Refusal(2, "sutarta remember: add --who '<who said it>' (me = the person you are talking to)");
    if (!why || typeof why !== 'string') throw new Refusal(2, "sutarta remember: add --why '<the reason they gave>', or --why none if they gave none");
    if (!direct && unsaidWords(why, () => host.heard()).length) throw new Refusal(2, unsaidRefusal('sutarta remember', why));
    if (KEPT[kind].need.some((k) => !opt[k] || opt[k] === true)) throw new Refusal(2, KEPT[kind].msg);
    // A task or moment rule said for a while ("just for today") ends like a hold does.
    if ((kind === 'task' || kind === 'moment') && (!opt.until || opt.until === true)) {
      const t = TEMP.exec(text);
      if (t) throw new Refusal(2, `sutarta remember: this ${kind} rule reads as temporary ("${t[0]}"). Add --until '<when it ends: today, Friday, a branch merged>' so it ends by itself. If it lasts after all, say so in --text.`);
    }
    if (kind === 'block' && typeof opt.run !== 'string' && typeof opt.paths !== 'string') throw new Refusal(2, KEPT.block.msg);
    // From here every option is its text, or wasn't given.
    const value = (/** @type {string} */ k) => textOf('remember', opt, k);
    const until = value('until'), run = value('run'), paths = value('paths'), trigger = value('trigger'), also = value('also'), writtenIn = value('written'), start = value('start');
    const task = value('task') || '', before = value('before') || '', about = value('about') || '';
    if (start !== undefined && (kind !== 'block' || !/^(?:strict|watch)$/.test(start))) throw new Refusal(2, `sutarta remember: --start is for a block, and is strict (stopped from the first time: the person said never, outright) or watch (held back once, then stopped).`);
    const bad = paths !== undefined ? splitGlobs(paths).find((g) => !validGlob(g.replace(/^[a-z0-9._-]{1,40}:/, ''))) : null;
    if (bad) throw new Refusal(2, `sutarta remember: --paths '${bad}' is not a glob I can read. Use folder/**, a file, or {a,b} with both braces.`);
    const all = paths !== undefined ? splitGlobs(paths).find((g) => /^(?:\.\/?|\*+(?:\/\*+)*)$/.test(g.replace(/^[a-z0-9._-]{1,40}:/, '').trim())) : null;
    if (all) throw new Refusal(2, `sutarta remember: --paths '${all}' covers every file, so it would stop all work. A ${kind} covers the folders or files it is about; a habit or preference ("keep commits to one file") is not a ${kind}. If it applies to one kind of task, it is a task rule (sutarta remember --kind task --task '<e.g. commit>', with --until '<when it ends>' if it is only for a while); if it lasts and applies to all work, it is a convention (sutarta place).`);
    if (opt.files !== undefined && kind !== 'note' && kind !== 'moment' && kind !== 'task') throw new Refusal(2, 'sutarta remember: --files is for a note (the files in the other repos it concerns), or a moment or task rule that applies only when a change touches them. A hold or block covers files with --paths.');
    if (opt.files === true) throw new Refusal(2, "sutarta remember: --files needs globs, e.g. --files '**/values*.yaml, **/*.env*'");
    const files = typeof opt.files === 'string' ? splitGlobs(opt.files) : null;
    if (files) {
      const f = files.find((g) => !validGlob(g.replace(/^[a-z0-9._-]{1,40}:/, '')) || /^(?:\*\*\/)?\*(?:\.[\w*]+)?$|^\*\*(?:\/\*+)?$/.test(g.replace(/^[a-z0-9._-]{1,40}:/, '')));
      if (f) throw new Refusal(2, `sutarta remember: --files '${f}' ${validGlob(f.replace(/^[a-z0-9._-]{1,40}:/, '')) ? 'covers every file (or every file of one type), so the ${kind} would apply all the time' : 'is not a glob I can read'}. Name the files it concerns: '**/backend/**/values*.yaml', '**/api/**'.`);
    }
    const forHosts = forOption('remember', opt);
    const said = resolveWhen(opt.when ?? 'today');
    if (!said) throw new Refusal(2, `sutarta remember: --when '${opt.when}' is not a day I can resolve. Use today, yesterday, 'N days ago', a weekday name, or YYYY-MM-DD.`);
    const fields = [text, who, why, until, paths, task, also, before, run, trigger, writtenIn, about, opt.files].filter((x) => typeof x === 'string');
    if (findSecrets(fields.join('\n'), { envValues: store.envValues }).length) {
      const names = envNamesIn(fields.join('\n'), store.envValues);
      throw new Refusal(3, `sutarta remember: the text holds what looks like a secret (${names.length ? `the value of ${names.join(', ')} from .env` : 'a password, key or token'}). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.`);
    }
    const me = whoami(project.root);
    /** @type {MetaDraft} */
    const meta = { kind, decided_by: whoSaid('remember', who, project.root).split(/, | and /), said_at: said, recorded_by: me, why: reasonOf(why) === 'none' ? null : reasonOf(why) };
    if (forHosts) meta.for = forHosts;
    if (opt.audience === 'shared') opt.audience = 'team';
    if (opt.audience !== undefined && opt.audience !== 'me' && opt.audience !== 'team') throw new Refusal(2, "sutarta remember: --audience is me (just for the person) or shared.");
    // Where it goes: this repo (its own shared space, or this machine), or the rooms that list the repos named.
    const plan = spec ? planFor('remember', project, store, spec, opt) : null;
    if (plan && opt.audience === 'me' && plan.parts.some((p) => p.room.transport.leavesMachine)) throw new Refusal(2, 'sutarta remember: a rule for other repos is kept in the shared space that lists them, so it is never just for the person. For them only: leave out --repos (it then applies in this repo).');
    if (!plan) {
      // In a shared space a kept rule is for everyone unless it is personal; elsewhere every memory is personal.
      if (opt.audience === 'team' && store.team && !store.team.accepted) throw new Refusal(2, `sutarta remember: ${store.team.url} lists this project, but the person hasn't said yes to it on this machine. Ask them; on their yes: sutarta shared accept ${roomLabel(store.team)}. Or record it with --audience me.`);
      meta.audience = store.team && store.team.accepted && opt.audience !== 'me' ? 'team' : 'me';
      if (opt.audience === 'me') meta.personal = true;
    }
    const names = plan ? [...new Set(plan.parts.flatMap((p) => p.names))] : [];
    const rebased = (/** @type {string[]} */ globs, /** @type {string} */ flag) => {
      if (!plan) return globs;
      const r = rebaseGlobs(globs, { root: project.root, names, nameOf: (k) => nameIn(k), data: dataRoot });
      if (r.error !== undefined) throw new Refusal(2, `sutarta remember: ${flag} ${r.error}.`);
      return r.globs;
    };
    let ends = '';
    if (kind === 'hold') meta.paths = rebased(splitGlobs(paths || ''), '--paths');
    if (files) meta.files = rebased(files, '--files');
    /** @type {string|null} */
    let endsIn = null;
    let endRoot = project.root;
    if ((kind === 'hold' || kind === 'task' || kind === 'moment') && until !== undefined) {
      meta.until = until;
      let parsed = parseUntil(until, { root: project.root });
      // Whether the rule applies in a repo of that name: listed, and with --files some of them there.
      const appliesIn = (/** @type {string} */ name) => (names.includes('*') || names.includes(name)) && (!meta.files || kind === 'hold' || pathsFor(meta.files, [name]).length > 0);
      // A branch of another repo in scope: its end is checked there (ends_in). One the rule applies in
      // is looked at first.
      if (plan && !parsed.branch && /\bmerg/i.test(until)) {
        for (const n of nearbyNamed(project).sort((a, b) => Number(appliesIn(b.name)) - Number(appliesIn(a.name)))) {
          if (!names.includes('*') && !names.includes(n.name)) continue;
          const p = parseUntil(until, { root: n.root });
          if (p.branch) { parsed = p; endsIn = n.name; endRoot = n.root; break; }
        }
      }
      if (parsed.invalid) throw new Refusal(2, `sutarta remember: ${parsed.invalid} is not a date. Write it as YYYY-MM-DD.`);
      Object.assign(meta, parsed);
      // An end that names a merge, with no branch git can check and no day: it could never be seen to happen.
      if (!parsed.branch && !parsed.tag && !parsed.last_day) {
        if (MERGE_WORD.test(until)) throw new Refusal(2, `sutarta remember: "${until}" names no branch this repo has, so its merge could never be seen. Give the branch as git knows it (git branch -a) in --until, e.g. 'the new-header branch is merged'. If it doesn't exist yet, or the person will say when, leave the merge out of --until ('someone lifts it') and lift the rule later with sutarta end.`);
      }
      ends = meta.branch ? ` It ends by itself once ${meta.branch} is merged into ${meta.into}${endsIn ? ` in ${endsIn}` : ''}${meta.last_day ? ` or after ${meta.last_day}` : ''}.`
        : meta.tag ? ` It ends by itself once the tag ${meta.tag} exists${meta.last_day ? ` or after ${meta.last_day}` : ''}.`
        : meta.last_day ? ` It ends by itself after ${meta.last_day}.`
        : ` I can't tell when "${until}" is over, so it stays until: sutarta end <id> --why '…'.`;
      // The branch or tag is looked for in this repo (in the repo itself when a folder that is none
      // said it, for a tag), but no repo the rule applies in is that one: nothing would ever see it.
      const appliesHere = (/** @type {PlanPart} */ p) => {
        if (p.home === null) return !!meta.tag;
        const here = namesHere(project, p.room); // listed by name, or covered by a pattern
        if (meta.files && kind !== 'hold' && !pathsFor(globsFor(meta.files, p.names), here).length) return false; // skipped here
        return p.names.includes('*') ? here.length > 0 || Object.hasOwn(p.room.repos, p.home) : p.names.includes(p.home) || here.some((n) => p.names.includes(n));
      };
      const seen = !plan || (endsIn ? appliesIn(endsIn) : plan.parts.some(appliesHere));
      if (!seen && (meta.branch || meta.tag)) {
        const what = meta.branch ? `${meta.branch} is a branch of ${endsIn || 'this repo'}` : `The tag ${meta.tag} would be looked for in this repo`;
        ends = ` ${what}, which is not one of the repos it applies in, so they can't see ${meta.branch ? 'when it is merged' : 'it'}${meta.last_day ? `: it ends by itself after ${meta.last_day}, or` : ':'} it stays until: sutarta end <id> --why '…'.`;
      }
      if (conditionMet(meta, { root: endRoot })) throw new Refusal(2, `sutarta remember: "${until}" is already the case, so the ${kind} rule would end at once. Check the condition (a branch name as git knows it, a day still to come).`);
      // Nothing would look for it: not kept, so no listing promises it either.
      if (!seen) for (const k of /** @type {const} */ (['branch', 'into', 'branch_tip', 'base', 'ahead', 'tag'])) delete meta[k];
    }
    if (kind === 'task') {
      if (!taskWords(task).length) throw new Refusal(2, `sutarta remember: --task '${task}' has no word I can match a request against. Name the task as people ask for it, e.g. --task 'cut a release' --also 'ship, publish a version'.`);
      meta.task = task;
      if (trigger !== undefined) meta.trigger = trigger;
      if (also !== undefined) meta.also = also;
    }
    if (kind === 'note') {
      const topics = noteTopics(about);
      if (!topics.length) throw new Refusal(2, `sutarta remember: --about '${about}' has only everyday words (user, server, test, page…), so it would come up in every session. Name the topics as specifically as someone working on them would: --about 'login, logout, user session' or 'horizon, queue workers'.`);
      meta.about = topics.join(', ');
      if (opt.audience === 'me') throw new Refusal(2, 'sutarta remember: a note is for the other repos; for yourself, record nothing or a decision in this project (sutarta place).');
      ends = ` It comes up, for ${host.words.agent}, in ${plan ? 'those repos' : 'every repo the shared space lists'} when the work touches: ${meta.about}${meta.files ? ` or the files ${meta.files.join(', ')}` : ''}.`;
    }
    if (kind === 'moment') {
      const prog = shellCommands(before)[0]?.argv[0] || '';
      if (!onPath(prog)) throw new Refusal(2, `sutarta remember: --before '${before}' doesn't start with a program I can find, so the rule could never fire. Give the command itself, e.g. --before 'git commit'.`);
      meta.before = before; meta.run = run;
    }
    if (kind === 'block') {
      const runs = run !== undefined ? list(run).map((r) => (plan ? runIn(r, project.root) : r)) : [];
      meta.run = runs;
      const broad = runs.find((r) => { const c = shellCommands(r); return c.length === 1 && tooBroad(canonical(shellWords(c[0]))); });
      if (broad) throw new Refusal(2, `sutarta remember: --run '${broad}' would stop every use of that program. Give the command that breaks the rule, with its arguments (e.g. '${broad} <what it was run with>').`);
      meta.paths = paths !== undefined ? rebased(splitGlobs(paths), '--paths') : [];
      // A rule that was already written down was the reminder, and it failed: it blocks at once.
      // An unwritten one is watched: the next attempt is held back once, and a second breach blocks.
      const written = writtenIn !== undefined && fs.existsSync(path.resolve(project.root, writtenIn)) ? writtenIn : null;
      meta.written = written;
      // Said outright ("never run …") and checkable: strict from the start, when the agent says so.
      const strict = !!written || start === 'strict';
      meta.state = strict ? 'active' : 'watch';
      meta.breaches = 1;
      if (strict && !written) meta.start = 'strict';
      ends = strict
        ? ' It is in force now: what it covers is stopped before it runs. Only the person can approve lifting it.'
        : ' Next time, what it covers is held back once as a reminder; if it is broken again it is blocked.';
    }
    if (plan) {
      const r = writeRouted(project, store, plan, { ...meta, ...(meta.branch || meta.tag ? { ends_in: endsIn } : {}), audience: opt.audience === 'me' ? 'me' : 'team' }, text);
      if (kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
      const echo = kind === 'hold' || kind === 'block' ? (() => { try { return matchEcho(project, plan, meta.paths); } catch { return ''; } })() : '';
      out(`Recorded ${kind} ${r.ids.join(' and ')} (${attribution(r.meta, { me })}). ${appliesLine(plan)}${echo}${ends.replace('<id>', r.ids[0])}${r.sent} It is kept by the plugin and comes up by itself there; don't also write it to ${host.words.keptElsewhere}.${!noReason(why) && reasonOf(why) !== why ? LEFT_OUT : ''}${tellWhere(plan)}`);
      bumpSaved(store, String(kind)); markTurn(store, { saved: true, recorded: true });
      return 0;
    }
    const saved_ = store.write(meta, text);
    const saved = saved_.meta;
    if (kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
    const shared = saved_.team ? shareNote(store) : store.team && !store.team.accepted ? ` Kept on this machine: ${store.team.url} needs the person's yes on this machine first (sutarta shared accept ${roomLabel(store.team)}).` : store.team ? ' Kept for you only, not in the shared space.' : '';
    const only = store.team || nearbyNamed(project).length > 1 ? ` Applies in: this repo only (${store.delivery ? 'for every repo of the shared space: --repos all; for some' : 'for other repos'}: --repos <names>).` : '';
    out(`Recorded ${kind} ${saved.id} (${attribution(saved, { me })}).${ends.replace('<id>', saved.id)}${shared}${only} It is kept by the plugin and comes up by itself; don't also write it to ${host.words.keptElsewhere}.${!noReason(why) && reasonOf(why) !== why ? LEFT_OUT : ''}`);
    bumpSaved(store, String(kind)); markTurn(store, { saved: true, recorded: true });
    return 0;
  },

  end({ pos, opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const id = pos[0], { why } = opt;
    const active = store.list();
    const listing = active.map(({ meta, body }) => `${meta.id} ${meta.kind} "${body.split('\n')[0].slice(0, 40)}"`).join('; ') || 'none';
    if (!id) throw new Refusal(2, `sutarta end: add the id. Active: ${listing}`);
    // A rule kept for other repos (said here, or in a repo this session reaches) is found in any room.
    const one = oneNamed('end', store, id, opt);
    const away = one?.away ? { room: one.away, m: one.m } : null;
    const own = one && !away ? one.m : null;
    const cur = one?.m;
    if (!cur) throw new Refusal(2, `sutarta end: no memory ${id}. Active: ${listing}`);
    if (cur.meta.status === 'ended') { out(`Already ended on ${String(cur.meta.ended_at || '').slice(0, 10)}.`); return 0; }
    if (!why || typeof why !== 'string') throw new Refusal(2, "sutarta end: add --why '<what ended it>'");
    if (findSecrets(why, { envValues: store.envValues }).length) throw new Refusal(3, 'sutarta end: the reason holds what looks like a secret. Run it again without the value.');
    const who = textOf('end', opt, 'who');
    const by = who ? whoSaid('end', who, project.root) : whoami(project.root);
    /** @param {ReadableRoom} room @param {string} mid @returns {{ error: string } | { note: string, error?: undefined }} */
    const endIn = (room, mid) => {
      if (!roomAccepted(dataRoot, room)) return { error: `${room.name} hasn't had the person's yes on this machine` };
      roomStore(room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name }).end(mid, { by, why });
      return { note: sendRoom(room, `end ${cur.meta.kind} ${mid}`, store.envValues) };
    };
    let note = '';
    if (away) {
      const e = endIn(away.room, id);
      if (e.error !== undefined) throw new Refusal(2, `sutarta end: ${id} is kept in ${away.room.name}, and ${e.error}. Ask them; on their yes: sutarta shared accept ${away.room.name}, then this again.`);
      note = e.note;
    } else {
      const r = store.endMemory(/** @type {Memory} */ (own), { by, why });
      note = r.team ? (r.room && r.room !== store.team ? sendRoom(r.room, `end ${cur.meta.kind} ${id}`, store.envValues) : shareNote(store, { ended: true }).replace('Sent to', 'Ended in')) : r.local ? ' Ended on this machine only: this project isn\'t shared from here, so the shared space still has it (to share: sutarta shared connect).' : '';
    }
    // A rule split over rooms ends as a whole: its other parts too, where this machine can.
    /** @type {string[]} */
    const also = [];
    /** @type {string[]} */
    const kept = [];
    const inRoom = away ? away.room.id : own?.room?.id;
    const said = store.delivery && cur.meta.link && inRoom ? findInRooms(dataRoot, host.env, id, host.name, inRoom) : null;
    // shared_delivery off: the parts 0.3.0 tied by `group`.
    for (const sib of store.delivery ? [] : groupSiblings(dataRoot, host.env, cur.meta.group, id)) {
      const e = endIn(sib.room, sib.m.meta.id);
      if (e.error !== undefined) kept.push(`${sib.room.name} (${e.error})`); else { also.push(`${sib.m.meta.id} in ${sib.room.name}`); note += e.note; }
    }
    for (const sib of said ? siblings(dataRoot, host.env, cur.meta.link, id, host.name, inRoom) : []) {
      if (linkKey(sib.m.meta) !== linkKey(cur.meta)) continue;
      // A file that says something else is another rule, whatever it is linked to.
      if (partPrint(sib.m) !== partPrint(/** @type {NonNullable<typeof said>} */ (said).m)) { kept.push(`${sib.room.name} (${sib.m.meta.id} doesn't match this rule's text, so it was left as it is)`); continue; }
      const e = endIn(sib.room, sib.m.meta.id);
      if (e.error !== undefined) kept.push(`${sib.room.name} (${e.error})`); else { also.push(`${sib.m.meta.id} in ${sib.room.name}`); note += e.note; }
    }
    if (cur.meta.kind === 'block') bump(store, 'blockLifted');
    try { const told = store.getState('unused', /** @type {{ told?: string[] }} */ ({})).told || []; if (told.includes(keyOf(cur)) || told.includes(id)) bump(store, 'retired'); } catch { /* not counted */ }
    const written = store.delivery && ['convention', 'decision'].includes(cur.meta.kind) ? ' A line already written in an instruction file stays there: change it too if the rule is gone.' : '';
    out(`Ended ${id} (${cur.meta.kind}): "${cur.body.split('\n')[0]}". Reason: ${why}.${note}${written}${also.length ? ` Also ended its other part${also.length > 1 ? 's' : ''}: ${also.join(', ')}.` : ''}${kept.length ? ` Still in force in ${kept.join(', ')}: tell the person.` : ''}`);
    markTurn(store, { recorded: true });
    return 0;
  },

  move({ pos, opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const id = pos[0], to = opt.to === 'shared' ? 'team' : opt.to;
    if (!store.team) throw new Refusal(2, 'sutarta move: no shared space lists this project, so every memory is already just yours. (sutarta shared status says why.)');
    if (!id || (to !== 'team' && to !== 'me')) throw new Refusal(2, 'sutarta move: give the id and --to shared or --to me (sutarta list shows the ids).');
    const one = oneNamed('move', store, id, opt);
    const cur = one && !one.away ? one.m : null;
    if (!cur || cur.meta.status !== 'active') throw new Refusal(2, `sutarta move: no active memory ${id} (sutarta list shows the ids).`);
    if (store.team.inFolder && (to === 'me' || !one?.own)) { out(`${id} is already in the shared space in ${store.team.dir}: with a folder, every memory of this project is kept there, for every agent on this machine. There is nothing to move.`); return 0; }
    if (store.delivery && to === 'team' && cur.room && cur.meta.audience !== 'me') { out(`${id} is already in a shared space (${one?.space}). There is nothing to move.`); return 0; }
    if ((cur.meta.audience === 'team') === (to === 'team')) { out(`${id} is already ${to === 'team' ? 'in the shared space' : 'just yours'}.`); return 0; }
    const dest = store.team;
    if (to === 'team' && !dest.accepted) throw new Refusal(2, `sutarta move: the person hasn't said yes to ${dest.url} on this machine. If they want it shared: sutarta shared accept ${roomLabel(dest)}, then move it.`);
    const secret = store.storedSecret(id, cur.room ? cur.room.store.memDir : store.memDir);
    if (secret && !cur.room) { try { store.keptFromMoving(id); } catch { /* shown as stored */ } }
    if (secret) throw new Refusal(3, `sutarta move: ${id} holds ${whatSecret(secret)}, so nothing was moved, and it stays as it is. Tell the person; if the rule still holds without that value, end it and record it again with the value left out.`);
    const { id: _id, status: _s, audience: _a, repo: _r, ...rest } = cur.meta;
    if (to === 'team' && cur.room?.id === store.team.id) {
      // In this project's space already, marked as the person's own: shared where it is, in that file.
      store.updateMemory(cur, { audience: 'team' });
      out(`Moved ${id} to the shared space (${cur.meta.kind}: "${cur.body.split('\n')[0]}"): shared where it is, in ${cur.room.name}.${sendRoom(cur.room, `share ${cur.meta.kind} ${id}`, store.envValues)}`);
    } else if (to === 'team') {
      if (store.team.store.hasOwn(id)) throw new Refusal(2, `sutarta move: the shared space already has another rule under ${id}, so nothing was moved. Tell the person.`);
      // A rule of another space is copied: its file there stays, and only this store's own is taken out.
      const r = store.write({ ...rest, id: cur.meta.id, audience: 'team' }, cur.body);
      if (one?.own) store.remove(cur.meta.id);
      out(`Moved ${id} to the shared space (${cur.meta.kind}: "${cur.body.split('\n')[0]}").${r.team ? shareNote(store) : ''}`);
    } else {
      const by = whoami(project.root);
      // A part of a split rule is unlinked as it leaves: a move says nothing about the other parts.
      const { group: _group, link: _link, ...alone } = rest;
      const { meta: mine } = store.write({ ...(store.delivery ? alone : rest), audience: 'me' }, cur.body);
      const ended = store.updateMemory(cur, { ...store.ending({ by, why: 'moved to personal' }), ...(store.delivery ? { group: undefined, link: undefined } : {}) });
      const note = ended.room && ended.room !== store.team ? sendRoom(ended.room, `end ${cur.meta.kind} ${id}`, store.envValues) : shareNote(store).replace('Sent to', 'Ended in');
      out(`Kept just for you as ${mine.id}; ended in the shared space.${note}`);
    }
    if (cur.meta.kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
    markTurn(store, { recorded: true });
    return 0;
  },

  team({ pos, opt }) {
    const project = projectHere();
    const sub = pos[0] || 'status';
    if (sub === 'status') {
      let text = describe(dataRoot, project, host.env);
      // A folder that isn't a repo (a workspace of checkouts): the repos in it, each with its own memory.
      if (!project.git) { const under = reposUnder(project.root); if (under.length) text += `\nthis folder is not a git repo; the repos in it: ${under.map((r) => path.relative(project.root, r)).join(', ')} (each is matched on its own)`; }
      out(text);
      return 0;
    }
    if (sub === 'connect') {
      const cfg = teamConfig(host.env, { dataRoot });
      if (!cfg) throw new Refusal(2, `sutarta shared connect: no shared space is set. ${host.words.teamOff}`);
      if (cfg.error !== undefined) throw new Refusal(2, `sutarta shared connect: ${cfg.error}`);
      const value = (/** @type {string} */ k) => textOf('shared connect', opt, k) || null;
      const store = open(project, { push: 'none' });
      const r = connect(dataRoot, cfg, project, { name: value('name'), join: value('join'), as: value('as'), team: value('team'), envValues: store.envValues });
      if (r.error !== undefined) throw new Refusal(r.refused ? 2 : 1, `sutarta shared connect: ${r.error}`);
      const others = otherProjects(r.dir, [r.name]);
      const ask = needsAbout(r, repoKey(project)) ? ` ${ABOUT_ASK}` : '';
      if (r.inFolder) {
        out(`This project now uses the shared space in ${r.dir} as "${r.name}"${r.already ? ' (it was already listed)' : ''}. Holds, task and moment rules, blocks and notes recorded from now on are kept there, where every agent on this machine reads them, and notes reach the other repos it lists. It stays on this machine. To move one recorded earlier: sutarta move <id> --to shared.${others.length ? ` ${noteHint(others, store.delivery)}` : ''}${ask}`);
        return 0;
      }
      markRoomAccepted(dataRoot, r.id);
      out(`This project is now shared as "${r.name}" with ${r.url}${r.already ? ' (it was already listed; from now on this machine shares too)' : ''}. Holds, task and moment rules and blocks recorded from now on are shared${r.already || r.pushed ? '' : ` (the push failed: ${r.pushError}; it is retried at the next session start)`}. To share one recorded earlier: sutarta move <id> --to shared. Everyone with access to that repo reads them, also people who can't open this project's own repo.${others.length ? ` ${noteHint(others, store.delivery)}` : ''}${ask}`);
      return 0;
    }
    throw new Refusal(2, 'sutarta shared: use <location>, cover <host>/<owner>/*, about <line>, status, connect, show, accept <name> or remove <name>');
  },

  // sutarta shared status|connect (as team), show, accept <room>, remove <room>.
  shared(args) {
    const sub = args.pos[0] || 'status';
    if (sub === 'status' || sub === 'connect') return commands.team(args);
    if (sub === 'use') return useSpace(args);
    if (sub === 'cover') return coverOwner(args);
    if (sub === 'about') return aboutRepo(args);
    const all = rooms(dataRoot, host.env);
    const cfg = teamConfig(host.env, { dataRoot });
    if (!cfg || cfg.error !== undefined) throw new Refusal(2, `sutarta shared ${sub}: no shared space is set. ${host.words.teamOff}`);
    const pick = (/** @type {string|undefined} */ want) => {
      const r = all.filter((x) => x.name === want || x.url === want || x.dir === want);
      if (r.length !== 1) throw new Refusal(2, `sutarta shared ${sub}: give one of: ${all.map((x) => x.name).join(', ') || 'none readable'}`);
      return r[0];
    };
    const project = projectHere();
    if (sub === 'show') {
      const lines = [];
      for (const r of (args.pos[1] ? [pick(args.pos[1])] : all)) {
        const { active, ended, removable } = roomStore(r, { data: dataRoot, project, hostName: host.name }).roomSummary();
        const leaves = r.transport.leavesMachine;
        lines.push(`${r.name}: ${r.url} (${leaves ? 'git; this machine keeps a copy in ' + r.dir : 'a folder on this machine'})`, `  repos: ${Object.keys(r.repos).join(', ') || 'none yet'}`, `  memories: ${active} in force, ${ended} ended`, `  this machine: ${roomAccepted(dataRoot, r) ? (leaves ? 'the person said yes to keeping memories there' : 'listed repos keep their memories there') : "the person hasn't said yes to keeping memories there"}`);
        if (!removable) lines.push('  removal refused: this space contains rules for another agent or rules whose scope cannot be verified.');
        else if (!leaves) lines.push('  removing the plugin leaves this folder: to delete what sutarta keeps there, sutarta shared remove ' + r.name);
      }
      const unread = cfg.teams.filter((t) => !all.some((r) => r.id === t.id));
      if (unread.length) lines.push(`not readable here: ${unread.map((t) => t.url).join(', ')}`);
      out(lines.join('\n') || 'No shared space can be read on this machine yet.');
      return 0;
    }
    if (sub === 'accept') {
      const r = pick(args.pos[1]);
      if (!r.transport.leavesMachine) { out(`${r.name} is a folder on this machine: it needs no yes.`); return 0; }
      markRoomAccepted(dataRoot, r.id);
      out(`This machine now keeps memories for other repos in ${r.name} (${r.url}) when they are for repos it lists. Everyone who can read ${r.url} reads them.`);
      return 0;
    }
    if (sub === 'remove') {
      const r = pick(args.pos[1]);
      // Removal affects the whole space, including ended rules and rules for other repos.
      // Check the files under the same lock as writers, without exposing their contents.
      const space = roomStore(r, { data: dataRoot, project, hostName: host.name });
      space.withLock(() => {
        if (!space.roomSummary().removable) throw new Refusal(4, `sutarta shared remove: ${r.name} contains rules for another agent or rules whose scope cannot be verified. The space was left in place.`);
        if (r.transport.leavesMachine) {
          // What this clone recorded but never pushed would be lost with it: push first.
          const waiting = (() => { try { return unsent(r.transport.dir); } catch { return null; } })();
          if (waiting === null) throw new Refusal(4, `sutarta shared remove: git can't say whether this machine's copy of ${r.name} (${r.transport.dir}) holds memories that never reached ${r.url}, so it isn't removed. Check it with git status and git log there, then ask the person again.`);
          if (waiting) throw new Refusal(4, `sutarta shared remove: this machine's copy of ${r.name} has memories that never reached ${r.url} (a push that failed). Removing it now loses them. Get the push through first (sutarta shared status says what failed), then remove it.`);
          removeDir(path.join(dataRoot, 'shared', r.id));
          out(`Removed this machine's copy of ${r.name} (${r.url}); the repo itself and what others read there are unchanged. The Shared space setting still names it, so the next session copies it again: take it out of the setting to stop that.`);
        } else {
          // Nothing is deleted: repos.json and memories/ move to the data folder, where they can be put back.
          const to = path.join(dataRoot, 'removed', `${r.name}-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}`);
          /** @type {string[]} */
          const moved = [];
          /** @type {string[]} */
          const failed = [];
          for (const f of ['memories', 'repos.json']) {
            if (!fs.existsSync(path.join(r.dir, f))) continue;
            if (failed.length) { failed.push(f); continue; }
            (moveDir(path.join(r.dir, f), path.join(to, f)) ? moved : failed).push(f);
          }
          if (failed.length) throw new Refusal(1, `sutarta shared remove: couldn't move ${failed.join(' and ')} out of ${r.dir}${moved.length ? ` (${moved.join(' and ')} went to ${to}; move it back to undo)` : ''}. ${r.name} is still in use; nothing else was removed.`);
          // The README only if it is the one sutarta wrote; a person's own stays.
          /** @type {string|null} */
          let readme = null;
          try { readme = fs.readFileSync(path.join(r.dir, 'README'), 'utf8'); } catch { /* none */ }
          const ours = readme !== null && readme === FOLDER_README;
          if (ours) removeFile(path.join(r.dir, 'README'));
          out(`Moved what sutarta kept in ${r.dir} (repos.json, memories/) to ${to}${ours ? ', and removed its README' : readme !== null ? '; the README there is not sutarta\'s, so it stays' : ''}. To undo, move them back. The Shared space setting still names it: take it out of the setting, or the next connect starts it again.`);
        }
      });
      return 0;
    }
    throw new Refusal(2, 'sutarta shared: use <location>, cover <host>/<owner>/*, about <line>, status, connect, show, accept <name> or remove <name>');
  },

  why({ pos }) {
    if (!pos[0]) throw new Refusal(2, 'sutarta why: name the file or folder, e.g. sutarta why src/billing/invoice.js');
    const project = projectHere();
    const { lines, shown } = whyPath(path.resolve(pos[0]), { host, own: project.root });
    out(lines.length ? `Rules about ${shown}:\n${lines.join('\n')}` : `No rule sutarta knows is about ${shown}, or about the whole project.`);
    return 0;
  },

  check() {
    const root = rootOf(realish(process.cwd()));
    if (!root) { err('sutarta check: not in a git repo.'); return 2; }
    /** @type {Store|null} */
    let store = null;
    try { if (dataRoot) store = openStore(identify(root), { data: dataRoot, env: host.env, push: 'none', hostName: host.name }); } catch { /* the index alone */ }
    const r = checkStaged({ root, store, host });
    if (!r) { err('sutarta check: git could not list what is staged.'); return 2; }
    for (const m of r.own) out(`sutarta check: "${m.body.split('\n')[0]}" doesn't stop you: it waits for the branch you are on (${shownMeta(m).branch}).`);
    if (!r.broken.length) { out(r.files.length ? 'sutarta check: nothing staged breaks a rule.' : 'sutarta check: nothing is staged.'); return 0; }
    /** @type {Map<Memory, string[]>} */
    const by = new Map();
    for (const b of r.broken) by.set(b.rule, [...(by.get(b.rule) || []), b.file]);
    err(`sutarta check: what is staged breaks ${by.size > 1 ? `${by.size} rules` : 'a rule'} of this repo.`);
    for (const [m, files] of by) {
      err(`\n  ${m.meta.kind === 'hold' ? 'On hold' : 'Never'}: "${m.body.split('\n')[0]}"\n  Who: ${attribution(shownMeta(m))}\n  Why: ${shownMeta(m).why || 'no reason was given'}${m.meta.kind === 'hold' ? `\n  Until: ${shownMeta(m).until || 'someone lifts it'}` : ''}\n  Staged: ${files.slice(0, 10).join(', ')}${files.length > 10 ? ` and ${files.length - 10} more` : ''}`);
    }
    err('\nTake it out of the commit with: git restore --staged <file>. If the rule no longer holds, have it lifted. Committing anyway is a person\'s decision: git commit --no-verify.');
    return 5;
  },

  hook({ pos }) {
    const what = pos[0] || 'status';
    const root = rootOf(realish(process.cwd()));
    if (!root) throw new Refusal(2, 'sutarta hook: not in a git repo.');
    const s = hookState(root);
    if (!s) throw new Refusal(2, 'sutarta hook: git could not say where this repo keeps its hooks.');
    const plugin = host.pluginDir || '';
    const at = path.relative(root, s.file).startsWith('..') ? s.file : path.relative(root, s.file);
    if (what === 'status') { out(s.state === 'ours' ? `The check runs before each commit in this checkout (${at}).` : s.state === 'other' ? `There is a pre-commit hook that isn't sutarta's (${at}).` : 'No pre-commit hook in this checkout.'); return 0; }
    if (what !== 'install' && what !== 'remove') throw new Refusal(2, 'sutarta hook: install, remove or status.');
    if (what === 'remove') {
      if (s.state !== 'ours') { out(s.state === 'none' ? 'There is no hook to take out.' : `${at} isn't sutarta's, so it was left alone.`); return 0; }
      removeHook(root);
      out(`Taken out: ${at}. Commits are no longer checked in this checkout.`);
      return 0;
    }
    if (s.state === 'other') throw new Refusal(2, `sutarta hook: there is a pre-commit hook already (${at}), and it was left as it is. To run the check from it too, add this line to it (ask the person first):\n  ${hookLine(plugin)}`);
    if (s.set) throw new Refusal(2, `sutarta hook: this repo keeps its hooks in a folder of its own (core.hooksPath = ${s.set}), which others may share. Nothing was written. To run the check there, add this line to its pre-commit (ask the person first):\n  ${hookLine(plugin)}`);
    installHook(root, { plugin, data: dataRoot || null });
    out(`Installed: ${at}. Before each commit in this checkout, what is staged is checked against the holds and blocks; a commit that breaks one is stopped, with the rule, who and why. git doesn't share hooks: a teammate can ask for the same check in their own session. Skip it once: git commit --no-verify.`);
    return 0;
  },

  stats({ pos, opt }) {
    const what = pos[0];
    if (what === 'on' || what === 'off') {
      const on = what === 'on';
      const r = host.saveStats ? host.saveStats(on) : { unsupported: true };
      if (!on) purgeStats(dataRoot);
      if (r.ok) { out(on ? 'Usage stats are on: from now on sutarta counts what it does here, on this machine only (sutarta stats, sutarta report).' : 'Usage stats are off, and the counts kept so far are deleted.'); return 0; }
      if (r.unsupported) { out(`${on ? 'Not turned on' : 'The counts kept so far are deleted, but the setting isn\'t saved'} from here: ${on ? 'tell the person to' : 'to keep it off,'} open /config → sutarta → Keep usage stats.`); return on ? 1 : 0; }
      throw new Refusal(1, `sutarta stats ${what}: ${r.error}.${on ? '' : ' The counts kept so far are deleted.'}`);
    }
    if (what !== undefined) throw new Refusal(2, `sutarta stats: "${what}" isn't on, off or nothing.`);
    if (!statsKept()) { out(statsOff(host.words.statsOn)); return 0; }
    const since = sinceOf('stats', opt);
    const from = since ? `since ${since}` : 'since counting began';
    if (opt.all !== undefined) {
      const all = projectsIn(dataRoot, host.name);
      if (!all.length) { out('No projects on this machine yet.'); return 0; }
      out(all.map((p) => statsText(summarize(p.store, since), { title: `${p.name} (${from}, counted on this machine, never sent):` })).join('\n\n'));
      return 0;
    }
    const store = open(projectHere(), { push: 'none' });
    out(statsText(summarize(store, since), { title: `This project (${from}, counted on this machine, never sent):` }));
    return 0;
  },

  report({ opt }) {
    if (!statsKept()) { out(statsOff(host.words.statsOn)); return 0; }
    out(report(dataRoot, { hostName: host.name, since: sinceOf('report', opt), names: opt.names !== undefined, version: host.version || '' }));
    return 0;
  },

  list({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const kind = textOf('list', opt, 'kind');
    const items = store.list({ status: opt.all ? null : 'active', kind: kind || null });
    // One listing per rule: by id as 0.3.0, or by space and file with shared_delivery.
    const same = (/** @type {Memory} */ m) => (store.delivery ? keyOf(m) : m.meta.id);
    // Team notes from the team's other repos (active ones), after this project's own.
    if (!kind || kind === 'note') { try { const have = new Set(items.map(same)); items.push(...store.notes().filter((m) => !have.has(same(m)))); } catch { /* none */ } }
    // Shared rules an earlier version left to be placed here are in force without that.
    if (!kind || kind === 'convention' || kind === 'decision') { try { const have = new Set(items.map(same)); items.push(...sharedRules(store, project.root, host).filter((m) => !have.has(same(m)) && (!kind || m.meta.kind === kind))); } catch { /* none */ } }
    // The kept rules of the other repos this session reaches (a submodule, a linked checkout), marked.
    const where = new Map();
    for (const n of (() => { try { return nearby(project.root, dataRoot); } catch { return []; } })()) {
      if (n.root === project.root) continue;
      try {
        const p = readIdentity(dataRoot, n.root) || identify(n.root);
        const other = open(p, { push: 'none' });
        const name = other.team?.name || path.basename(n.root);
        const have = new Set(items.map(same));
        const pending = !kind || kind === 'convention' || kind === 'decision' ? sharedRules(other, n.root, host).filter((m) => !kind || m.meta.kind === kind) : [];
        for (const m of [...other.list({ status: opt.all ? null : 'active', kind: kind || ['hold', 'task', 'moment', 'block'] }), ...pending]) {
          if (!have.has(same(m))) { items.push(m); where.set(same(m), name); }
        }
      } catch { /* the next repo */ }
    }
    const native = kind ? [] : provenanceLines(project.root, host.files);
    // Remarks that seemed to hold a rule and were neither saved nor skipped (remarks.js); --all: the skipped too.
    const drafts = kind ? [] : (() => { try { return known(store).filter((r) => r.s === 'draft' || opt.all); } catch { return []; } })();
    if (!items.length && !native.length && !drafts.length) { out('No memories recorded for this project.'); return 0; }
    const me = whoami(project.root);
    for (const item of items) {
      const { body, room } = item;
      // Printed throughout: kind, status and audience are the same in both.
      const meta = shownMeta(item);
      const until = meta.until ? `; until: ${meta.until} (${endsWhen(meta)})` : '';
      const extra = meta.kind === 'hold' ? ` covers ${(meta.paths || []).join(', ')}${until}`
        : meta.kind === 'task' ? ` for: ${meta.task}${onFiles(meta)}${until}`
        : meta.kind === 'moment' ? ` before: ${meta.before}${onFiles(meta)}${until}`
        : meta.kind === 'note' ? ` about: ${meta.about}${!store.delivery && meta.repo ? `; from ${meta.repo}` : ''}`
        : meta.kind === 'block' ? ` ${meta.state === 'active' ? 'blocks' : 'watches'}: ${[...(meta.run || []), ...(meta.paths || [])].join(', ')}` : '';
      const who = store.team ? (meta.audience === 'team' ? '  [team]' : '  [just you]') : '';
      // In a shared space, where it applies and where it was said are both meta.
      const { applies, said } = reach(meta);
      const kept = room || Array.isArray(meta.repos) || Array.isArray(meta.pending) || (store.team && meta.audience === 'team');
      const scope = where.has(same(item)) ? `  (in ${where.get(same(item))})`
        : !store.delivery ? (Array.isArray(meta.repos) ? `  (applies in ${meta.repos.join(', ')})` : '')
        : kept && applies ? `  (applies in ${applies}${said ? `; said in ${said}` : ''})` : '';
      out(`${meta.id}  ${meta.kind}${meta.status === 'ended' ? ' (ended)' : ''}${who}${scope}  ${attribution(meta, { me })}${extra}\n  ${body.split('\n')[0]}`);
    }
    if (native.length) {
      out('Recorded in project files:');
      for (const n of native) {
        const m = PROV.exec(n.text) || [];
        out(`  ${n.file}:${n.line}  ${rulePart(n.text).slice(0, 80)}  (${m[1]}, ${m[2]})`);
      }
    }
    if (drafts.length) {
      out(`Drafts: said, maybe a rule, not saved (${host.words.remember} saves one; they go after 90 days):`);
      for (const r of drafts) out(`  ${r.id}  ${r.s === 'skipped' ? `skipped${r.why ? ` (${r.why})` : ''}  ` : ''}${quotedRemark(r)}`);
    }
    return 0;
  },
};

// The options each command takes. Any other is refused (exit 2), so a flag this version doesn't know
// is never silently dropped (a hold given --repos by a newer skill would otherwise apply everywhere).
/** @type {Record<string, string[]>} */
const FLAGS = {
  help: [], status: [], stats: ['all', 'since'], report: ['since', 'names'],
  place: ['kind', 'text', 'who', 'when', 'why', 'where', 'failed', 'as-is', 'repos', 'room', 'from', 'decline', 'in'],
  remember: ['kind', 'text', 'who', 'when', 'why', 'until', 'paths', 'task', 'trigger', 'before', 'run', 'written', 'start', 'about', 'also', 'audience', 'repos', 'room', 'files', 'for'],
  end: ['who', 'why', 'in'],
  move: ['to', 'why', 'in'],
  team: ['team', 'as', 'join', 'name'],
  shared: ['team', 'as', 'join', 'name'],
  list: ['all', 'kind', 'json'],
  why: [], check: ['staged'], hook: [],
};

// After a command that can change a rule: the index in the data folder follows (listing.js).
function relist() {
  syncListing(open(projectHere(), { push: 'none' }), host);
}

// Only the CLI can consume a pending direct command. It authorizes one invocation,
// never a tool approval or the next command in the session.
/** @param {string} sid @param {string[]} argv */
function sessionActor(sid, argv) {
  if (!dataRoot || !sid.trim() || (host.hostSessionId !== undefined && host.hostSessionId !== sid)) return null;
  const store = new Store({ data: dataRoot, project: projectHere(), hostName: host.name });
  const session = store.getSession(sid);
  if (!session.started) return null;
  const pending = host.pendingCommand?.(sid);
  if (pending) {
    if (!sameCommand(pending.command, argv)) return null;
  } else {
    const actor = authority(host, session, sid, argv);
    if (actor === 'agent') {
      return consume(store, sid, session.turn?.p, argv, host.env.SUTARTA_TOKEN) ? 'agent' : null;
    }
    if (actor !== 'person') return null;
  }
  if (store.readOnly) return null;
  let claimed = false;
  store.updateSession(sid, (cur) => {
    if (!cur.started) return;
    if (pending) {
      if (pending.timestamp <= (cur.inputAt || cur.started)) return;
      cur.inputAt = pending.timestamp;
    } else if (!cur.turn || cur.turn.stopped || cur.turn.p !== session.turn?.p) return;
    if (cur.turn) cur.turn.stopped = true;
    claimed = true;
  });
  return claimed ? 'person' : null;
}

// host: the host object (core/host.js) the adapter built for this run.
/** @param {string[]} argv @param {{ host: Host }} run */
export async function main(argv, { host: h }) {
  host = h;
  useStats(h.env);
  const { pos, opt } = parseArgs(argv);
  let name = pos.shift() || 'help';
  if (name === '--help' || name === '-h') name = 'help';
  // --help on any subcommand: the help, not an "unknown option".
  if (opt.help !== undefined || pos.includes('-h')) return commands.help({ pos: [], opt: {} });
  const cmd = Object.hasOwn(commands, name) ? commands[name] : null;
  if (!cmd) { err(`sutarta: unknown command "${name}". Run: sutarta help`); return 2; }
  watch(h.dataRoot, process.env.SUTARTA_PROJECT_ROOT || process.cwd()); // before any command writes
  const unknown = Object.keys(opt).filter((k) => !(FLAGS[name] || []).includes(k));
  if (unknown.length) { err(`sutarta ${name}: unknown option${unknown.length > 1 ? 's' : ''} ${unknown.map((k) => `--${k}`).join(', ')}: nothing was done. Run: sutarta help`); return 2; }
  dataRoot = h.dataRoot || '';
  try {
    direct = false;
    if (needsPerson(name, pos[0])) {
      const sid = process.env.SUTARTA_SESSION;
      if (!sid) {
        if (host.inHost || !process.stdin.isTTY || !process.stdout.isTTY) throw new Refusal(4, `sutarta ${name}: this change needs a session or an interactive terminal on both input and output.`);
        direct = true;
      } else {
        const actor = sessionActor(sid, argv);
        if (!actor) throw new Refusal(4, `sutarta ${name}: cannot verify the current turn and approval for this call. Ask the person again or run sutarta plainly.`);
        direct = actor === 'person';
      }
    }
    // The staged check and hook status can run with just the plugin folder.
    if (!dataRoot && !['help', 'check', 'hook'].includes(name)) throw new Refusal(1, `sutarta: ${host.words.noData}`);
    const code = cmd({ pos, opt });
    if (code === 0 && changesRules(name, pos[0])) relist();
    return code;
  } catch (e) {
    if (e instanceof Refusal) { err(e.message); return e.code; }
    // Nothing is saved while some secret may be unknown: say that, not that this text holds one.
    const paused = e instanceof SecretError ? incomplete() : null;
    if (paused) { err(`sutarta ${name}: not saved. sutarta ${paused}. Tell the person.`); return 3; }
    if (e instanceof SecretError) { err(`sutarta ${name}: the text holds what looks like a secret (a password, key, token or .env value). Memories never hold a secret. Tell the person that value can't be kept. If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. \"the staging DB password\"); if it doesn't, record nothing. Either way, say in one line what was saved and what wasn't.`); return 3; }
    throw e;
  }
}

export { localDate, parseArgs };
