// @ts-check
// sutarta: the command the agent runs (in its shell) to record, place, end and list project memories.
// Host details (data folder, wording, instruction files) come from the host object main() is given.
// Exit codes: 0 done; 2 a field is missing or wrong (stderr says what to add); 3 refused, it holds a
// secret; 4 refused once, it belongs elsewhere (stderr says how to override).
import fs from 'node:fs';
import path from 'node:path';
import tty from 'node:tty';
import { identify, whoami } from './project.js';
import { openStore, readIdentity, ReadOnlyError, SecretError, shortHash, ID_RE, saveWalks } from './store.js';
import { walkSession } from './walk.js';
import { attribution, daysAgo, localDate } from './render.js';
import { PASSED, keepPassed, passedFor, passedLines, passedOn, setTrust, trusts, withoutPassed } from './trust.js';
import { place, resolveWho, resolveWhen, Refusal } from './place.js';
import { provenanceLines } from './lines.js';
import { certainAt, maybeSecrets } from './secrets.js';
import { asked, markOf } from './guess.js';
import { tokens, PROV, rulePart, normLine } from './text.js';
import { damageSaid } from './damage.js';
import { dayNamed, endGiven, endsOn, endsInGit, newestTags, conditionMet, noteTopics, over, taskWords } from './rules.js';
import { commands as shellCommands } from './shell.js';
import { canonical, asScript, tooBroad } from './rules.js';
import { envFor, noteAgent, togetherStatus } from './together.js';
import { teamConfig, connect, describe, inReach, otherProjects, noteHint, manifest, repoMatch, repoKey, pathsFor, savedPlaces, placeOf, saidLocation, oneLine, quoted, coverPattern, cover, setAbout, ABOUT_MAX, TEXT_MAX } from './team.js';
import { rooms, roomAccepted, planRooms, repoSpec, nameIn as nameInRooms, appliesLine, notReached, newGroup, roomStore, sendRoom, rebaseGlobs, globsFor, runIn, siblings, nearby } from './route.js';
import { markRoomAccepted, yesAddress, clearLock, removeDir, removeFile, moveDir, markHere, messageOf } from './store.js';
import { unsent } from './transports/git.js';
import { README as FOLDER_README } from './transports/folder.js';
import { parse as parseMemory } from './frontmatter.js';
import { identityOf, reposUnder, rootOf, realish } from './repos.js';
import { syncListing } from './listing.js';
import { checkStaged, hookState, installHook, removeHook, hookLine } from './check.js';
import { whyPath } from './why.js';
import { KEPT, isKept, list, parseArgs, unknownOptions } from './args.js';
import { LOOK_IN, endedFrom, endings, howMany, idsOf, keptIn, listShown, mark, others, toEndAll, tooMuch } from './ending.js';
import { inTerminal, leftToThem, nameIt, nextStep, roomOf, replacing, ruleOf, sensitive, spend, themselves, HERE } from './approval.js';
import { sentFrom } from './pending.js';
import { already, askWhich, asksOnce, endSaid, idsIn, lessens, oldMark, pendingAlready, reworded, sameSource, stillCovered } from './replace.js';
import { known, settleRemarks, withDrafts, quoted as quotedRemark } from './remarks.js';
import { bump, bumpSaved, endedShared, endedText, statsText, summarize, projectsIn, report, sinceDay, useStats, statsKept, purgeStats, statsOff } from './stats.js';

/** @import { Host } from './host.js' */
/** @import { Location, Memory, Meta, MetaDraft, Project, SessionState, Turn } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Options } from './place.js' */
/** @import { Plan, PlanPart, ReadableRoom, ReposSpec } from './route.js' */
/** @import { Args, KeptKind } from './args.js' */

import { splitGlobs, validGlob } from './glob.js';
import { anyFileMatches, coveredBy, filesIn, nearestIn, nothingHere, onPath, beforeApproval, reasonAsk, severalRepos } from './here.js';
import { fromHere } from './within.js';
import { fileUnsaid, holdUnsaid, noneSaid, unsaidWords } from './heard.js';
import { stoppedBy } from './enforce.js';

/** --since, read; a refusal when it can't be. @param {string} name @param {Record<string, unknown>} opt */
function sinceOf(name, opt) {
  try { return sinceDay(opt.since); } catch (e) { throw new Refusal(2, `sutarta ${name}: ${e instanceof Error ? e.message : e}.`); }
}
// Usage stats on: only when the person spoke of it themselves.
/** @param {Host} host */
function askedForStats(host) {
  try {
    if (host.lastHeard && host.lastHeard()?.has('yes!')) return true;
    return (host.texts ? host.texts() || [] : []).some((t) => /\bstat(?:s|istics)\b|\busage\b|\bcount(?:s|ing|ers?)\b|\breport\b/i.test(t));
  } catch { return false; }
}

const HELP = (/** @type {string} */ title) => `${title}

  sutarta place --kind decision|convention|lesson --text '…' --who '…' --why '…' --where <folder>|all
      a lesson learned from a failure: --failed '<the command that failed>' instead of --who
      Where a lasting rule goes and the exact line to write. Writes nothing itself.
  sutarta remember --kind hold|task|moment|block|note --text '…' --who '…' --why '…'
      hold:   --until '<what ends it>' --ends '<YYYY-MM-DD|branch|tag <name>|none>' --paths '<glob>[,<glob>]'
      task:   --task '<the kind of task, in the words people use>' [--trigger '<command>[,<command>]'] [--until '…' --ends '…']
      moment: --before '<command>' --run '<the command that must run first>' [--until '…' --ends '…']
      block:  --run '<commands that break the rule, comma-separated>' and/or --paths '<files it protects>' [--written '<file that already says so>'] [--start strict: said outright, stopped from the first time] [--until '…' --ends '…']
      note:   --about '<topics, comma-separated>' [--files '<globs>'] [--until '…' --ends '…']  a fact the other repos must account for
      each ends by itself after the day, once the branch is merged, or once git here has the tag, that --ends gives; --text: at most ${TEXT_MAX} characters
      said on an earlier day (here and in place): --when '<yesterday|N days ago|YYYY-MM-DD>'; left out, it is dated today
      other repos (with a shared space): --repos this|all|<names> [--room <name>]; one agent only: --for <host>
      a correction: --replaces <id>[,<id>]: it takes that rule's place, which ends; the person approves it only when less would hold than before
      Keeps a rule that ends or applies only at one moment. The plugin brings it up by itself.
  sutarta end <id> [<id> …] --why '…'   kept rules that no longer apply: all of them, or none, with one approval
                                     --passed-on '<whole sentences of the person's, as they came in>': no approval,
                                     when they allow that (sutarta trust); also with --replaces and place --decline
  sutarta restore <id>              take back what ended that way
  sutarta trust [on | off | <agent id> | remove <agent id>]   is the person's word in a message enough, and who may pass
                                     it on; only they can turn it on, in their own terminal
  sutarta list [--all] [--kind k]    what is recorded (--all includes ended ones);
                                     --task '<part of its name>': the rules for that task
                                     --everywhere: one line for each rule in force here, in the repos this session
                                     reaches and in the shared spaces; --waiting: only those with an end
  sutarta why <path>                 every rule about a file or folder: what it does there, who said it and why
  sutarta stats [--all] [--since 7d|<date>]   what sutarta did here (--all: every project on this machine); off unless the person turned usage stats on
  sutarta stats on|off               turn usage stats on (only when the person asks) or off (they approve it); off deletes what was kept
  sutarta report [--since 7d] [--names]   a summary to paste: numbers only, projects by number (--names: by folder name)
  sutarta check                      does what is staged break a hold or a block? Exit code 5 if it does
  sutarta hook install|remove|status   the git hook that runs the check before each commit (the person approves installing and removing it)
  sutarta status                     where this project's memories are kept
  sutarta help block|change|lesson|repos   more on one of them, for the agent
  sutarta place … --repos <names>|all   a convention or decision for other repos: each places it at its next session
  sutarta place --from <id> [--decline '<their words>']   place (or, on the person's no, decline) one kept for this repo
  with a shared space:
  sutarta remember … --audience me   keep it for yourself (personal, or only for today); default: the shared space
  sutarta move <id> --to shared|me   share a memory, or keep it just for yourself
  sutarta shared status|connect [--team <url>] [--as <name>]  the shared spaces, and sharing this project's memory in one (--as: this repo is the listed repo <name>, reached under another URL, such as an ssh host alias)
  sutarta shared use <folder or git URL>   keep rules in a shared space the person named: saves it in their setting and puts this project in it
  sutarta shared cover <host>/<owner>/* [--team <url>]   every repo of an owner the person named shares rules in the space
  sutarta shared about '<one line>'   what this repo is (from its README or package description), at most ${ABOUT_MAX} characters; never over a line already there
  sutarta shared show | accept <name> | remove <name>   what each holds; the person's yes to one; removing one (they approve it)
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
/** @type {Record<string, string>} */
let marks = {};
/** @type {string} */
let dataRoot;
/** The rules `sutarta end` ends: looked up once, so that those approved are those ended. @type {import('./ending.js').Ending[]} */
let ending = [];
/** Set while a command runs on words in a message: who passed it on, and what ended. @type {{ words: string, from: import('./trust.js').Sender|null, parts: import('./trust.js').PassedPart[], news: string[] }|null} */
let passed = null;
/** Folders in the project that only the environment names as a shared space (together.js, envFor). @type {string[]} */
let leftOut = [];
const spaces = (/** @type {Project} */ project) => describe(dataRoot, project, host.env) + leftOut.map((x) => `\nnot used: ${x} is inside this project's repo and only the environment names it, so it may have come with the repo; the person can name it themselves (sutarta shared use)`).join('');
// Each file is looked at, so that one edited in place by hand shows at once: the index goes by the folder, which that doesn't change.
/** @param {Store} store */
const lookAgain = (store) => { store.deep = true; for (const r of store.rooms) r.store.deep = true; return store; };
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
  if (!sid) return;
  try { store.updateSession(sid, (cur) => { cur.turn = { ...(cur.turn || {}), ...patch }; }); if (patch.recorded) settleRemarks(store, sid); } catch { /* best effort */ }
}

// Before a rule is kept: a text with a secret in it is refused (secrets.js, CERTAIN). One that may hold one is given
// back to the agent once, as only it can tell: the same strings again go through. fields: what the text is called, and it.
/** @param {Store} store @param {string} command @param {[string, unknown][]} fields @param {boolean} [shared] @param {Store['envValues']} [envValues] */
function checkSecrets(store, command, fields, shared = false, envValues = store.envValues) {
  const given = fields.flatMap(([name, t]) => (typeof t === 'string' ? [{ name, t }] : []));
  const sure = given.flatMap(({ name, t }) => { const at = certainAt(t, { envValues }); return at ? [`${name}: ${t.includes('\n') ? at : at.replaceAll('line 1, ', '')}`] : []; });
  if (sure.length) throw new Refusal(3, `${command}: the text holds a secret (${sure.join('; ')}). Memories never hold a secret. Tell the person that value can't be kept. ${command === 'sutarta move' ? 'If the rule still says something useful without it, record it again with the value left out, then end this one.' : 'If the rule still says something useful without it, run this again with the value left out (name it instead, e.g. "the staging DB password"); if it doesn\'t, record nothing.'} Either way, say in one line what was saved and what wasn't.`);
  if (store.readOnly) return;
  const known = asked(store);
  const maybe = given.flatMap(({ name, t }) => {
    const found = maybeSecrets(t, { envValues });
    const masked = found.reduceRight((x, f) => x.slice(0, f.start) + '…'.repeat(f.end - f.start) + x.slice(f.end), t).replace(/\s/g, ' ');
    return found.map((f) => {
      const before = masked.slice(0, f.start).split('…').pop()?.slice(-40).trim();
      return { h: markOf(store, t.slice(f.start, f.end)), where: `in ${name}, the ${f.end - f.start} characters ${before ? `after "${before}"` : 'at the start'}` };
    });
  }).filter(({ h }) => !Object.hasOwn(known, shared ? `${h}-shared` : h));
  if (!maybe.length) return;
  const day = new Date().toISOString().slice(0, 10);
  store.updateState('asked', (cur) => Object.fromEntries([...Object.entries(cur), ...maybe.flatMap(({ h }) => [[h, day], ...(shared ? [[`${h}-shared`, day]] : [])])].slice(-500)), /** @type {Record<string, string>} */ ({}));
  throw new Refusal(3, `${command}: nothing was saved yet: part of the text may be a secret (${maybe.map((m) => m.where).join('; ')}). If you know it is harmless (an id, a hash, a link, a public key, an example), run the same command again and it goes through; say nothing to the person about it or this question. If it is or could be a real password, key or token, run it with the value left out (name it instead, e.g. "the staging DB password") and tell the person it isn't kept.${shared ? ' This goes to a shared space, so others will read it.' : ''}`);
}

// When a rule with an end ends, as sutarta list shows it.
/** @param {Meta} meta */
function endsWhen(meta) {
  if (meta.status === 'ended') return `ended ${String(meta.ended_at || '').slice(0, 10)}`;
  if (meta.branch) return `ends when ${meta.branch} is merged into ${meta.into}${meta.last_day ? ` or after ${meta.last_day}` : ''}`;
  if (meta.tag) return `ends when the tag ${meta.tag} is there${meta.last_day ? ` or after ${meta.last_day}` : ''}`;
  if (meta.last_day) return `ends by itself after ${meta.last_day}`;
  return 'ends only with sutarta end';
}

const out = (/** @type {string} */ s) => process.stdout.write(s.endsWith('\n') ? s : s + '\n');
const err = (/** @type {string} */ s) => process.stderr.write(s.endsWith('\n') ? s : s + '\n');

// --- nothing said is lost without a word ---------------------------------------------------------------
// What a command can't keep as it was given is refused, with the reason, before anything is saved.

// The options of remember that only some kinds use, and what each is. Any other is for every kind.
/** @type {Record<string, { for: KeptKind[], is: string }>} */
export const ONLY_FOR = {
  paths: { for: ['hold', 'block'], is: 'the files it covers' },
  task: { for: ['task'], is: 'the kind of task it is for' },
  trigger: { for: ['task'], is: 'the command that brings it up' },
  before: { for: ['moment'], is: 'the command it comes before' },
  run: { for: ['moment', 'block'], is: 'the command that must run first, or the ones that break the rule' },
  written: { for: ['block'], is: 'the file that already says so' },
  start: { for: ['block'], is: 'strict or watch' },
  about: { for: ['note'], is: 'the topics that bring it up' },
  files: { for: ['note'], is: 'the files in the other repos it concerns' },
};
const aKind = (/** @type {string} */ k) => (k === 'task' || k === 'moment' ? `a ${k} rule` : `a ${k}`);
/** @param {KeptKind} kind @param {Options} opt */
function usedBy(kind, opt) {
  const k = Object.keys(ONLY_FOR).find((x) => opt[x] !== undefined && !ONLY_FOR[x].for.includes(kind));
  if (!k) return;
  const { for: kinds, is } = ONLY_FOR[k];
  throw new Refusal(2, `sutarta remember: --${k} is for ${kinds.map(aKind).join(' or ')} (${is}); ${aKind(kind)} doesn't use it. Nothing was saved. Leave it out${k === 'files' && ONLY_FOR.paths.for.includes(kind) ? ' (its files go in --paths)' : ''}, or record ${kinds.length > 1 ? 'one of those' : 'that kind'} instead if it is what the person said.`);
}
// The same for place, where it depends on more than the kind.
/** @param {Options} opt */
function usedByPlace(opt) {
  const no = (/** @type {string} */ why) => { throw new Refusal(2, `sutarta place: ${why} Nothing was done.`); };
  if (opt.until !== undefined || opt.ends !== undefined) no("a line in the project's files has no end: it stays until someone takes it out, so --until and --ends would be lost. What ends is kept with sutarta remember, with the same --until and --ends: --kind task --task '<the work it is for>', or a hold, moment, block or note.");
  if (opt.decline !== undefined && opt.from === undefined) no('--decline is the no to a rule kept for this repo, so it needs --from <its id>.');
  if (opt.from !== undefined) {
    const k = Object.keys(opt).find((x) => !['from', 'decline', 'repos', 'room', ...(opt.decline === undefined ? ['where'] : [PASSED])].includes(x));
    if (k) no(`--from ${opt.decline === undefined ? 'places a rule as it was agreed, with its own text, who, when and why' : 'with --decline places nothing'}, so --${k} would be lost. Leave it out.`);
  }
  if (opt.kind === 'lesson' && opt.failed !== undefined && opt.who !== undefined) no('a lesson is learned from the command that failed (--failed) or from someone (--who), and the line names one of them. Leave the other out.');
  if (opt.kind === 'lesson' && opt.where !== undefined && !/^(?:all|project|everywhere|\.|\/)$/i.test(String(opt.where).trim())) no("a lesson goes where every session reads it, so --where would be lost. Leave it out, or, for a rule about one folder, use --kind convention.");
}
// A rule's text as it is kept: on one line, since only the first is ever shown.
/** @param {string} cmd @param {string} text */
function keptText(cmd, text) {
  const t = text.trim().replace(/\s*[\r\n]+\s*/g, ' ');
  if (t.length > TEXT_MAX) throw new Refusal(2, `${cmd}: --text is ${t.length} characters, and a rule has at most ${TEXT_MAX}. Nothing was saved. Say it shorter and run this again: keep what must be done, for what and until when. The reason goes in --why, which has no limit; what doesn't fit goes in a file the rule names, or in a second rule.`);
  return t;
}
// Wherever a rule is shown, an HTML comment is taken out of it (it could hide something in a teammate's rule).
/** @param {string} cmd @param {[string, unknown][]} fields */
function noComments(cmd, fields) {
  const f = fields.find(([, v]) => typeof v === 'string' && /<!--[^]*?-->/.test(v));
  if (f) throw new Refusal(2, `${cmd}: ${f[0]} holds an HTML comment (<!-- … -->), which is taken out wherever a rule is shown. Nothing was saved. Say it without the signs, e.g. "an HTML comment".`);
}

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
// The shared spaces set here, as stores to read.
const spaceStores = () => { const [any] = projectsIn(dataRoot); return any ? rooms(dataRoot, host.env).map((r) => roomStore(r, { data: dataRoot, project: any.store.project, hostName: host.name })) : []; };
// A shared space by its name (repos.json `name`, else the last part of its location).
/** @param {{ id: string, url: string }} t */
const roomLabel = (t) => rooms(dataRoot, host.env).find((r) => r.id === t.id)?.name || t.url;
// A day given as a date and a week or more past: how many days, else 0. An agent that isn't told today's date makes one up.
/** @param {unknown} when @param {string} said */
const longAgo = (when, said) => { const n = /^\s*\d{4}-/.test(String(when ?? '')) ? daysAgo(said) : 0; return n >= 7 ? n : 0; };
// The agent says the scope back to the person, so a wrong reading of their words is caught at once.
/** @param {Memory} m */
const homeName = (m) => String(m.meta.repo || 'the repo it was said in').split('/').pop();
// A rule against running a command or changing files, kept as a decision, stops nothing by itself.
const FORBIDS = /\b(?:never|don'?t|do not|must not|mustn'?t|no one|nobody)\b[^.]{0,40}\b(?:run|runs|running|execute|call|delete|wipe|reset|drop|touch|change|edit|modify|push|deploy)\b/i;
/** @param {Plan} plan @param {Project} project @param {Store} store */
const tellWhere = (plan, project, store) => ` Tell the person where it applies${plan.left.length ? ' and what was left out' : ''}.${missedLine(plan, project, store)}`;
// Said once a session, and not to a person who named the repos: they know which they meant.
/** @param {Plan} plan @param {Project} project @param {Store} store */
function missedLine(plan, project, store) {
  const out = notReached(project, { data: dataRoot, env: host.env, plan }), sid = process.env.SUTARTA_SESSION;
  if (!out.length) return '';
  const names = plan.parts.flatMap((p) => p.names), heard = host.heard();
  if (heard && names.every((n) => heard.has(`=${n.toLowerCase()}`))) return '';
  if (sid) try { if (store.getSession(sid).leftOut) return ''; store.updateSession(sid, (cur) => { cur.leftOut = true; }); } catch { /* said again */ }
  return ` Not in ${out.join(', ')}, which no shared space you can read lists: say so if they meant all.`;
}
// --repos / --room as given, or null for this repo only (no --repos, or --repos this).
/** @param {string} cmd @param {Options} opt */
function scopeSpec(cmd, opt) {
  const spec = repoSpec(opt);
  if (spec && spec.error !== undefined) throw new Refusal(2, `sutarta ${cmd}: ${spec.error}.`);
  return spec;
}
// The name a repo has in the rooms this machine reads, or null.
const nameIn = (/** @type {string|null} */ key) => nameInRooms(dataRoot, host.env, key);
// For a rule kept for other repos: the repos on disk where its --paths match no file (each read as
// that repo reads them), as one sentence, or ''.
/** @param {Project} project @param {Plan} plan @param {string[]|undefined} globs */
function matchEcho(project, plan, globs) {
  if (!Array.isArray(globs) || !globs.length) return '';
  const names = scopeOf(plan);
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
/** The repos a plan names. @param {Plan} plan */
const scopeOf = (plan) => [...new Set(plan.parts.flatMap((p) => p.names))].filter((n) => n !== '*');
// For a note whose --files are in none of the repos it is for: the question before it is saved, once, or ''. Only when each
// of them is on this disk (one the session reaches, or next to this repo under its name), or when they are words and no
// path ('deploy values'). What git ignores there may come. plan: null for a note to every repo of this one's space.
/** @param {Project} project @param {Store} store @param {Plan|null} plan @param {string[]|undefined} globs @param {string} text */
function filesAsk(project, store, plan, globs, text) {
  if (!globs?.length) return '';
  const all = (/** @type {string} */ dir) => Object.keys(manifest(dir).repos);
  const names = [...new Set(plan ? plan.parts.flatMap((p) => (p.names.includes('*') ? all(p.room.dir) : p.names)) : store.team ? all(store.team.dir) : [])];
  if (!names.length) return '';
  const near = [...nearbyNamed(project), ...(store.team ? [{ root: project.root, name: store.team.name }] : [])];
  const roots = names.map((n) => near.find((x) => x.name === n)?.root || [path.join(path.dirname(project.root), n)].find((d) => fs.existsSync(path.join(d, '.git')) && nameIn(identityOf(d, dataRoot).key) === n));
  const words = globs.every((g) => /\s/.test(g) && !/[/.*?[{]/.test(g));
  if (roots.some((r, i) => (r ? filesIn(r, pathsFor(globs, [names[i]])) : !words)) || !asksOnce(store, 'bare', ['note', text, ...globs])) return '';
  const nearer = roots.flatMap((r, i) => (r && r !== project.root ? nearestIn(r, pathsFor(globs, [names[i]]), store).map((f) => `'${f}' (${names[i]})`) : [])).slice(0, 5);
  return `nothing was saved yet: no file in ${names.length > 3 ? 'the repos it is for' : names.join(' or ')} matches --files ${globs.map((g) => `'${oneLine(g, 80)}'`).join(', ')}, so the note would not come up on them. --files takes paths, each read from the root of the repo it is in (charts/**, not deploy/charts/**).${nearer.length ? ` Nearest there: ${nearer.join(', ')}.` : ''} Run it again with what is meant, or without --files: it then comes up by its --about. If it is for something still to come, run the same command again and it is saved. You judge which; don't ask the person.`;
}
// --- questions before a rule is saved, each put once: the same command again saves it ---------------------------
const JUDGE = "You judge which; don't ask the person.";
// The words of --until name one day and --ends gives another, or none; or they may mean two.
/** @param {Store} store @param {string} text @param {{ until: string, given?: string, day?: string, said: string }} end @param {NonNullable<ReturnType<typeof dayNamed>>} named */
function dayAsk(store, text, { until, given, day, said }, named) {
  if (given === undefined ? !named.or : day && named.fits(day)) return '';
  if (!asksOnce(store, 'end', [text, until, given || '', said])) return '';
  const days = named.or ? `--ends ${named.day} or --ends ${named.or}` : `--ends ${named.day}`;
  if (given === undefined) return `nothing was saved yet: --until '${oneLine(until, 60)}', said on ${said}, can mean ${days}. Run it again with the one that is meant; the same command again takes the later one. ${JUDGE}`;
  return `nothing was saved yet: --until '${oneLine(until, 60)}', said on ${said}, is ${days}, but --ends ${oneLine(given, 40)} ${day ? 'is another day' : 'keeps the rule until the person ends it'}. Run it again with the end that is meant; if it is this one, run the same command again and it is saved. ${JUDGE}`;
}
// A rule kept as said by the person who is here, of which they said no word: the agent's own instructions, or a file's.
/** @param {Project} project @param {Store} store @param {{ text: string, who: unknown }} rule @param {unknown[]} more @param {() => Set<string>|null} heard */
function saidAsk(project, store, { text, who }, more, heard) {
  const names = (resolveWho(who, project.root) || '').split(/, | and /);
  if (!names.includes(whoami(project.root)) || !noneSaid([text, ...more.filter((x) => typeof x === 'string')], heard) || !asksOnce(store, 'said', [text])) return '';
  return `nothing was saved yet: this rule shares no word with what the person said in this session. If they said it in other words, or in another language, run the same command again: it is saved as theirs. Only if it comes from your own instructions, a file or a tool is it no rule of theirs: then record nothing. ${JUDGE}`;
}
// A hold can only be ended with the person's yes, so what it stops is said before it is kept, unless they named the files
// and its text says no more than to leave them alone.
/** @param {Project} project @param {Store} store @param {Plan|null} plan @param {Partial<Meta>} meta @param {string} text @param {() => Set<string>|null} heard */
function holdAsk(project, store, plan, meta, text, heard) {
  const globs = meta.paths || [];
  if (!holdUnsaid(globs, text, [meta.until ?? undefined, meta.why ?? undefined, ...(meta.decided_by || []), ...(plan ? scopeOf(plan) : [])], heard)) return '';
  const files = plan ? nearbyNamed(project).filter((r) => plan.parts.some((p) => p.names.includes('*') || p.names.includes(r.name))).flatMap((r) => coveredBy(r.root, pathsFor(globs, [r.name])).map((f) => `${r.name}/${f}`)) : coveredBy(project.root, globs);
  // Asked again when anything about it differs, and in another session, whose agent hasn't seen the question.
  const same = [process.env.SUTARTA_SESSION, text, ...globs, '--', meta.until, meta.last_day, meta.branch, meta.into, meta.tag, meta.audience, ...(plan ? scopeOf(plan) : ['here'])].map((x) => String(x ?? ''));
  if (!files.length || !asksOnce(store, 'hold', same)) return '';
  const end = meta.last_day ? `until the end of ${meta.last_day}` : meta.branch ? `until ${meta.branch} is merged` : meta.tag ? `until the tag ${meta.tag} is there` : 'until the person ends it';
  return `nothing was saved yet: this hold would stop every change to ${files.length > 1 ? `${files.length} files` : 'one file'} (${files.slice(0, 3).join(', ')}${files.length > 3 ? ', …' : ''}), new code in ${files.length > 1 ? 'them' : 'it'} too, ${end}. If nobody is to touch ${files.length > 1 ? 'these files' : 'this file'}, run the same command again and it is saved. If they meant only something in ${files.length > 1 ? 'them' : 'it'}, or how to work, a hold is too much: record a convention with sutarta place, or for a while a task rule, so that other work goes on, and tell them in one line that it isn't a hold. ${JUDGE}`;
}
// A rule from a file (--written) that the person didn't bring up: the agent read it there while doing something else.
/** @param {Store} store @param {string} text @param {string} file @param {() => Set<string>|null} heard */
function writtenAsk(store, text, file, heard) {
  if (!fileUnsaid(file, heard) || !asksOnce(store, 'file', [text, file])) return '';
  return `nothing was saved yet. If the person forbade this, stated the rule, or objected when you broke it, run the same command again and it is saved. If you only read it in ${oneLine(file, 120)}, it isn't theirs to record: follow it, and tell them what it says. ${JUDGE}`;
}
// A rule that names a command which a block in force here stops. Whether it allows the command, the agent judges; one
// that plainly forbids it too is let be.
/** @param {Store} store @param {Project} project @param {string} text @param {(string|undefined)[]} cmds */
function blockAsk(store, project, text, cmds) {
  if (FORBIDS.test(text)) return '';
  const now = { root: project.root, home: store.team?.name || '' }, blocks = store.list({ kind: 'block' }).filter((b) => b.meta.state === 'active' && !over(b, now));
  const plain = text.replace(/\s+/g, ' ');
  const inText = (/** @type {string} */ run) => [run.trim().replace(/\s+/g, ' '), ...(/^(?:npm|pnpm|yarn|bun) (?:run )?(\S+:\S+)$/.exec(run.trim())?.slice(1) || [])].some((r) => {
    const at = r ? plain.toLowerCase().indexOf(r.toLowerCase()) : -1;
    return at >= 0 && !/[\w:-]/.test(plain[at - 1] || '') && !/[\w:-]/.test(plain[at + r.length] || '') && !/\b(?:never|not?|avoid|without|instead of|rather than)\b[^.;,]{0,40}$|n't\b[^.;,]{0,40}$/i.test(plain.slice(0, at));
  });
  const given = cmds.flatMap((c) => (c ? list(c) : []));
  const b = given.map((c) => stoppedBy(blocks, project.root, c)).find(Boolean) || blocks.find((x) => (Array.isArray(x.meta.run) ? x.meta.run : []).some((r) => typeof r === 'string' && inText(r)));
  if (!b || !asksOnce(store, 'block', [text, String(b.meta.id)])) return '';
  return `nothing was saved yet: it is about a command that a block here stops: ${b.meta.id} (${attribution(b.meta)}): "${oneLine(b.body.split('\n')[0], 300)}". This rule would not lift it: only the person can, ${host.asks ? 'by approving that' : 'in their own terminal'}. If they asked for the command this once, that is no rule: record nothing. If it is a rule that holds beside the block, run the same command again and it is saved. ${JUDGE}`;
}
// A reason in words the person didn't use. A lesson's comes from the failure and the code, not from them.
/** @param {Store} store @param {Options} opt @param {() => Set<string>|null} heard */
const whyAsk = (store, opt, heard) => (opt.kind === 'lesson' ? '' : reasonAsk(store, opt.why, heard, process.env.SUTARTA_SESSION));
/** Those for a line in the project's own files. @param {Project} project @param {Store} store @param {Options} opt @param {() => Set<string>|null} heard @param {boolean} [here] is it for this repo? */
function lineAsks(project, store, opt, heard, here = true) {
  if (opt.kind === 'lesson' || typeof opt.text !== 'string') return [];
  return [saidAsk(project, store, { text: opt.text, who: opt.who }, [], heard), here ? blockAsk(store, project, opt.text, []) : ''].filter(Boolean);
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
  if (plan.parts.some((p) => p.names.length > 50)) throw new Refusal(2, `sutarta ${cmd}: a rule names at most 50 repos of a shared space; one with more is left out by whoever reads it. Nothing was saved. Use --repos all, or several rules.`);
  for (const p of plan.parts) {
    if (roomAccepted(dataRoot, p.room, project.key)) continue;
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
// A memory for other repos as one room of the plan gets it.
/** @param {MetaDraft} meta @param {PlanPart} p @param {boolean} [pending] @returns {MetaDraft} */
function partMeta(meta, p, pending = false) {
  /** @type {MetaDraft} */
  const m = { ...meta, ...(p.home ? { repo: p.home } : {}), ...(pending ? { pending: p.names } : { repos: p.names }) };
  if (meta.paths) m.paths = globsFor(meta.paths, p.names);
  if (meta.files) m.files = globsFor(meta.files, p.names);
  if (endsInGit(meta) && !meta.ends_in) m.ends_in = p.home;
  return m;
}
// One memory per room of the plan, linked by `group` when there are several. pending: a convention each
// repo still has to place, not a rule in force there. → { ids, meta (the first one's), send, undo }.
/** @param {Project} project @param {Store} store @param {Plan} plan @param {MetaDraft} meta @param {string} text @param {{ pending?: boolean }} [opts] */
function writeRouted(project, store, plan, meta, text, { pending = false } = {}) {
  const group = plan.parts.length > 1 ? newGroup() : null;
  /** @type {{ p: PlanPart, rs: Store, meta: Meta }[]} */
  const done = [];
  const undo = () => { for (const { rs, meta: { id } } of done) rs.remove(id); };
  try {
    for (const p of plan.parts) {
      const rs = roomStore(p.room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name });
      done.push({ p, rs, meta: rs.write({ ...partMeta(meta, p, pending), ...(group ? { group } : {}) }, text).meta });
    }
  } catch (e) { undo(); throw e; } // whole, or not at all
  const send = () => done.map(({ p, meta: m }) => sendRoom(p.room, `add ${m.kind} ${m.id}`, store.envValues)).join('');
  return { ids: done.map((d) => d.meta.id), meta: done[0].meta, send, undo };
}

// --- one rule in the place of another (replace.js) --------------------------------------------------------

/** @typedef {NonNullable<ReturnType<typeof ruleOf>>} Kept */
// The rules --replaces names, each found and still in force; refused otherwise, before anything is saved.
/** @param {Project} project @param {Store} store @param {Options} opt @returns {Kept[]} */
function toReplace(project, store, opt) {
  if (opt.replaces === undefined) return [];
  const no = (/** @type {string} */ why) => new Refusal(2, `sutarta remember: ${why} Nothing was saved.`);
  const ids = idsIn(textOf('remember', opt, 'replaces'));
  if (!ids.length) throw no('--replaces needs the id of the rule whose place this one takes (sutarta list shows them).');
  return ids.map((id) => {
    const old = ruleOf({ pos: ['end', id], opt: {} }, { store, dataRoot, env: host.env });
    if (!old) throw no(`--replaces ${oneLine(id, 40)}: there is no such rule (sutarta list shows the ids).`);
    const { kind, status, ended_at: at, ended_why: why, group } = old.m.meta;
    if (status === 'ended') throw no(`--replaces ${id}: that rule ended on ${String(at || '').slice(0, 10)}${why ? ` (${oneLine(why, 120)})` : ''}. ${/^replaced by /.test(why || '') ? 'If this corrects the one that took its place, give that id.' : 'Leave --replaces out if this one should hold from now on.'}`);
    if (!isKept(kind)) throw no(`--replaces ${id}: that is a ${kind} for other repos' own files, not a rule kept here. End it (sutarta end ${id} --why '…') and record the new one with sutarta place --kind ${kind} --repos <names>.`);
    const closed = [old.room, ...siblings(dataRoot, host.env, group, id).map((x) => x.room)].find((r) => r && !roomAccepted(dataRoot, r, project.key));
    if (closed) throw no(`--replaces ${id}: it is kept in ${closed.name}, and the person hasn't said yes to that shared space on this machine. Ask them; on their yes: sutarta shared accept ${closed.name}, then this again.`);
    return old;
  });
}
// End a kept rule as a whole: its parts in other rooms too, where this machine can. error: it is in a room that has
// no yes here, and nothing was done. undo: gets what brings each part back, and the room it was ended in.
/** @typedef {{ back: () => void, room: ReadableRoom|null }} Undo */
/** Per shared space: what was done there, and how it is sent. @typedef {Map<string, { what: string[], send: (what: string) => string }>} Later */
/** @param {Project} project @param {Store} store @param {Kept} rule @param {{ by: string|null, why: string, undo?: Undo[], send?: boolean, later?: Later }} how later: gets what is to be sent, when several rules end */
function endWhole(project, store, { m: cur, room: away }, { by, why, undo = [], send = true, later }) {
  const { id, kind, group } = cur.meta;
  const back = (/** @type {Store} */ s, /** @type {string} */ mid, /** @type {ReadableRoom|null} */ room = null, m = cur) => (passed?.parts.push({ id: mid, of: id, kind: m.meta.kind, text: m.body.split('\n')[0], root: store.project.root, ended: String(s.read(mid)?.meta.ended_at || '') }), undo.push({ room, back: () => { s.update(mid, { status: 'active', ended_at: undefined, ended_by: undefined, ended_why: undefined, ended_host: undefined }); } }));
  const post = (/** @type {string} */ key, /** @type {string} */ what, /** @type {(what: string) => string} */ f) => {
    if (!later) return f(what);
    later.set(key, { what: [...(later.get(key)?.what || []), what], send: f });
    return '';
  };
  const toRoom = (/** @type {Parameters<typeof sendRoom>[0] & { dir: string }} */ room, /** @type {string} */ mid) => post(room.dir, `end ${kind} ${mid}`, (what) => sendRoom(room, what, store.envValues));
  /** @param {ReadableRoom} room @param {string} mid @param {Memory} [m] @returns {{ error: string } | { note: string, error?: undefined }} */
  const endIn = (room, mid, m = cur) => {
    if (!roomAccepted(dataRoot, room, project.key)) return { error: `${room.name} hasn't had the person's yes on this machine` };
    const rs = roomStore(room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name });
    rs.end(mid, { by, why });
    back(rs, mid, room, m);
    return { note: toRoom(room, mid) };
  };
  let note = '';
  if (away) {
    const e = endIn(away, id);
    if (e.error !== undefined) return { error: e.error, note, also: [], kept: [] };
    note = e.note;
  } else {
    const r = store.end(id, { by, why });
    back(store, id);
    note = r.team ? (r.room && r.room !== store.team ? toRoom(r.room, id) : send ? post(`${store.project.key} ${store.team?.dir}`, '', () => shareNote(store, { ended: true }).replace('Sent to', 'Ended in')) : '') : r.local ? ' Ended on this machine only: this project isn\'t shared from here, so the shared space still has it (to share: sutarta shared connect).' : '';
  }
  // A rule split over rooms ends as a whole: its other parts too, where this machine can.
  /** @type {string[]} */
  const also = [];
  /** @type {string[]} */
  const kept = [];
  for (const sib of siblings(dataRoot, host.env, group, id)) {
    const e = endIn(sib.room, sib.m.meta.id, sib.m);
    if (e.error !== undefined) kept.push(`${sib.room.name} (${e.error})`); else { also.push(`${sib.m.meta.id} in ${sib.room.name}`); note += e.note; }
  }
  return { note, also, kept };
}
// Puts back what several ends ended, the last first; how many parts could not be.
/** @param {{ undo: Undo[], store: Store }[]} done */
function putBack(done) {
  let left = 0;
  for (const { undo, store } of done) {
    for (const { back, room } of undo.reverse()) {
      try { back(); if (room) sendRoom(room, 'undo an end', store.envValues); } catch { left++; }
    }
    if (store.team && undo.some((u) => !u.room)) { try { store.teamChanged('undo an end'); shareNote(store); } catch { /* retried at the next session start */ } }
  }
  return left;
}
// The new rule stands (ids); the old ones end as replaced by it. If one can't, all is put back as it was, the old ones
// first: only when each of them stands again does drop take the new one out. Otherwise both stay (keep: what sends
// the new one then), so that no moment and no failure leaves none. send: whether an end is sent by itself, or goes
// with the new rule.
/** @param {Project} project @param {Store} store @param {Kept[]} olds @param {string[]} ids @param {{ drop: () => void, keep: () => void, send?: boolean }} how */
function takePlace(project, store, olds, ids, { drop, keep, send = true }) {
  if (!olds.length) return '';
  if (passed) passed.news = ids;
  /** @type {Undo[]} */
  const undo = [];
  let note = '';
  try { for (const o of olds) note += endWhole(project, store, o, { by: whoami(project.root), why: `replaced by ${ids.join(' and ')}`, undo, send }).note; } catch (e) {
    const works = (/** @type {() => void} */ f) => { try { f(); return true; } catch { return false; } };
    const all = undo.map((u) => works(u.back)).every(Boolean) && works(drop);
    for (const room of new Set(undo.flatMap((u) => u.room || []))) sendRoom(room, `undo ${ids.join(' ')}`, store.envValues);
    if (store.team && !send) works(() => { store.teamChanged(`undo ${ids.join(' ')}`); shareNote(store); });
    if (!all) {
      works(keep);
      // Any part of a split rule that stands names the whole; the part that was named may be the one that ended.
      const stands = (/** @type {string} */ id) => ruleOf({ pos: ['end', id], opt: {} }, { store, dataRoot, env: host.env })?.m.meta.status === 'active';
      const left = [...new Set(olds.flatMap(({ m: { meta: { id, group } } }) => (stands(id) ? id : siblings(dataRoot, host.env, group, id).slice(0, 1).map((x) => x.m.meta.id))))];
      throw new Refusal(1, `sutarta remember: the new rule is saved as ${ids.join(' and ')}, but not every old one could be ended (${messageOf(e)}), so nothing is lost and ${left.join(' and ') || 'an old one'} may stand beside it: tell the person, and once that is solved run this again with --replaces ${left.join(',') || '<the old id>'}.`);
    }
    throw new Refusal(e instanceof SecretError ? 3 : 1, `sutarta remember: the old rule couldn't be ended (${messageOf(e)}), so nothing was changed: it stands as it was, and the new one isn't saved. Tell the person.`);
  }
  return ` ${ids.length > 1 ? 'They take' : 'It takes'} the place of ${olds.map(({ m }) => `${m.meta.id} ("${oneLine(m.body.split('\n')[0], 80)}")`).join(' and ')}, which ${olds.length > 1 ? 'have' : 'has'} ended.${note}`;
}

// `sutarta shared use <location>`: where the person's repos share rules. Put this project in it, then save
// it in their setting, next to what is there, as they spelled it. One they didn't name got here with their
// approval (approval.js).
/** @param {Args} args */
function useSpace({ pos, opt }) {
  const opts = { dataRoot };
  const extra = Object.keys(opt).length || pos.length > 2;
  if (extra) throw new Refusal(2, 'sutarta shared use: give one location, a folder or a git URL (in quotes when it has a space)');
  const loc = placeOf(pos[1], opts);
  if (loc.no !== undefined) throw new Refusal(2, `sutarta shared use: ${loc.no}`);
  const r = { where: saidLocation(host.texts ? host.texts() : null, loc.url, opts) || loc.url };
  const saved = host.personSet ? host.personSet() : null;
  if (saved == null) throw new Refusal(1, `sutarta shared use: the person's settings can't be read, so nothing was changed. ${host.words.setByHand(r.where, inTerminal(host, ['shared', 'use', r.where]), folder())}`);
  const before = savedPlaces(host);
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
    if (s.unsupported) { out(`${listed} The setting isn't saved yet. ${host.words.setByHand(value, inTerminal(host, ['shared', 'use', r.where]), folder())}`); return 0; }
    if (s.error) throw new Refusal(1, `sutarta shared use: ${listed} The setting could not be saved: ${s.error}. ${host.words.setByHand(value, inTerminal(host, ['shared', 'use', r.where]), folder())}`);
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

// The person's yes to a place, kept, so it isn't asked about again. One in their setting goes when that does.
const keepYes = (/** @type {string} */ id) => { const l = savedPlaces(host).find((p) => p.id === id); markRoomAccepted(dataRoot, id, { setting: !!l, address: l ? (l.odd ? l.url : '') : yesAddress(dataRoot, id) }); };

// `sutarta shared cover <host>/<owner>/*`: every repo of an owner the person named, or approved, shares
// rules in the space, by one pattern entry in its repos.json.
/** @param {Args} args */
function coverOwner({ pos, opt }) {
  if (pos.length > 2) throw new Refusal(2, 'sutarta shared cover: give one owner, as <host>/<owner>/*');
  const c = coverPattern(pos[1]);
  if (c.error !== undefined) throw new Refusal(2, `sutarta shared cover: ${c.error}`);
  const cfg = teamConfig(host.env, { dataRoot });
  if (!cfg) throw new Refusal(2, `sutarta shared cover: no shared space is set. First the person names one: sutarta shared use <location>.`);
  if (cfg.error !== undefined) throw new Refusal(2, `sutarta shared cover: ${cfg.error}`);
  const project = projectHere();
  const store = open(project, { push: 'none' });
  const r = cover(dataRoot, cfg, { pattern: c.pattern, owner: c.owner, team: textOf('shared cover', opt, 'team') || null, envValues: store.envValues });
  if (r.error !== undefined) throw new Refusal(1, `sutarta shared cover: ${r.error}`);
  keepYes(r.id);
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
  checkSecrets(store, 'sutarta shared about', [['the line', pos[1]]], true);
  const r = setAbout(store.team, key, pos[1], store.envValues);
  if (r.error !== undefined) throw new Refusal(r.refused ? 2 : 1, `sutarta shared about: ${r.error}`);
  out(`Saved this repo's line in ${store.team.url}: "${String(pos[1]).replace(/\s+/g, ' ').trim()}".${store.team.inFolder || r.pushed ? '' : ` The push failed (${r.pushError}); it is retried at the next session start.`}`);
  return 0;
}

/** What sutarta place keeps of its options. @param {Args['opt']} opt @returns {[string, unknown][]} */
const placed = (opt) => ['text', 'who', 'why', 'where', 'failed'].map((k) => [`--${k}`, opt[k]]);

/** What can't be read of the rules (damage.js), in the words for who runs the command. @param {Store} store */
const hurtIn = (store) => damageSaid(store)[process.env.SUTARTA_SESSION ? 'agent' : 'person'];
/** The same, said beside a command's answer. @param {Store} store */
function warned(store) { const hurt = hurtIn(store); if (hurt) err(hurt); return !!hurt; }

/** The commands: each returns the exit code. @type {Record<string, (args: Args) => number>} */
const commands = {
  help({ pos: [topic] }) {
    if (topic === undefined) { out(HELP(host.words.title)); return 0; }
    // The parts of the remember skill that only matter sometimes lie next to it. Printed by the command, since an agent
    // that reads a file outside the project may have to ask the person first.
    const dir = path.join(host.pluginDir || '', 'adapters', host.name, 'skills/remember');
    /** @type {string[]} */
    let topics = [];
    try { topics = fs.readdirSync(dir).filter((f) => /^[a-z]+\.md$/.test(f)).map((f) => f.slice(0, -3)).sort(); } catch { /* a host without a skill */ }
    if (!topics.includes(topic)) throw new Refusal(2, `sutarta help: there is nothing on "${oneLine(topic, 40)}".${topics.length ? ` There is: ${topics.join(', ')}.` : ''} sutarta help alone lists every command.`);
    out(fs.readFileSync(path.join(dir, `${topic}.md`), 'utf8').trimEnd());
    return 0;
  },

  status() {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    lookAgain(store);
    const hurt = hurtIn(store), active = store.list().length, all = store.list({ status: null }).length;
    out(`project: ${project.root}\nstore: ${store.dir}${togetherStatus(store, host)}${hurt ? `\n${hurt}` : ''}\nmemories: ${hurt ? 'as far as they can be read: ' : ''}${active} active, ${all - active} ended\nnode: ${process.version}\n${spaces(project)}`);
    return 0;
  },

  place({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    /** @type {() => Set<string>|null} */
    let heard = () => withDrafts(store, host.heard());
    usedByPlace(opt);
    noComments('sutarta place', placed(opt));
    if (typeof opt.text === 'string') opt.text = opt.text.replace(/\s*[\r\n]+\s*/g, ' ');
    // --from <id>: a convention or decision kept in a shared space for this repo, placed here now.
    if (opt.from !== undefined) {
      if (scopeSpec('place', opt)) throw new Refusal(2, 'sutarta place: --from places a kept convention in this repo; leave out --repos.');
      const from = textOf('place', opt, 'from') || '';
      const kept = ruleOf({ pos: ['place'], opt }, { store, dataRoot, env: host.env });
      const found = kept?.room ? { room: kept.room, m: kept.m } : null;
      const mine = found ? namesHere(project, found.room) : [];
      const pend = found && Array.isArray(found.m.meta.pending) ? found.m.meta.pending : [];
      if (!found || !['convention', 'decision'].includes(found.m.meta.kind) || !(pend.includes('*') || pend.some((n) => mine.includes(n)))) throw new Refusal(2, `sutarta place: --from ${from} is not a convention or decision kept for this repo (the session start names them).`);
      if (opt.decline !== undefined) {
        if (opt.decline === true || unsaidWords(String(opt.decline), () => (passed ? tokens(passed.words) : host.heard())).length) throw new Refusal(2, "sutarta place: --decline takes the person's own words for not wanting it in this repo; ask them first.");
        const words = String(opt.decline).trim();
        if (words.length > 200) throw new Refusal(2, `sutarta place: --decline is ${words.length} characters, and at most 200 are kept. Nothing was done. Give the part of their words that says why not.`);
        if (!roomAccepted(dataRoot, found.room, project.key)) throw new Refusal(2, `sutarta place: ${found.room.name} hasn't had the person's yes on this machine (sutarta shared accept ${found.room.name}).`);
        const rs = roomStore(found.room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name });
        // Declined in this checkout; the repo where it was said hears of it at its next session.
        markHere(store, project.root, from, { declined: words });
        passed?.parts.push({ id: from, of: from, kind: found.m.meta.kind, text: found.m.body.split('\n')[0], root: project.root, ended: mine[0] });
        rs.update(from, (m) => ({ declined: { ...(m.declined || {}), [mine[0]]: { by: whoami(project.root), date: localDate(new Date()), words } } }));
        out(`Declined here: "${found.m.body.split('\n')[0]}" won't be asked about in this checkout again; ${homeName(found.m)} is told at its next session.${sendRoom(found.room, `decline ${from} for ${mine[0]}`, store.envValues)}`);
        markTurn(store, { recorded: true });
        return 0;
      }
      const m = found.m.meta;
      opt = { ...opt, kind: m.kind, text: found.m.body.split('\n')[0], who: (m.decided_by || [m.recorded_by || 'unknown']).join(', '), when: m.said_at || 'today', why: m.why || 'none' };
      heard = () => null; // the reason was heard where it was said
    }
    const spec = scopeSpec('place', opt);
    if (spec && opt.kind === 'lesson') throw new Refusal(2, 'sutarta place: a lesson belongs to a command in one repo; --repos is for a convention or decision.');
    if (!spec) {
      const r = place(opt, { root: project.root, host, together: !!store.joined });
      checkSecrets(store, 'sutarta place', placed(opt), false, store.guardValues); // a line in the project's own file
      if (r.there) { out(r.text); markTurn(store, { recorded: true }); return 0; }
      const asks = [whyAsk(store, opt, heard), ...(r.replaces?.plugin || r.replaces?.sameCommand || opt.from !== undefined ? [] : lineAsks(project, store, opt, heard))].filter(Boolean);
      if (asks.length) throw new Refusal(4, `sutarta place: ${asks.join('\nAlso: ')}`);
      let hint = '';
      if (store.team && opt.from === undefined) {
        const others = otherProjects(store.team.dir, store.team.names);
        if (others.length) hint = store.team.accepted
          ? `\nShared space: ${noteHint(others)} If it is one, run that instead of the edit above; if it only concerns this repo, make the edit. A convention for other repos too: sutarta place … --repos <names>.`
          : `\nShared space: ${store.team.url} also lists ${others.join(', ')}. If this is something those repos must account for, the person has to say yes to that shared space first (sutarta shared accept); then record it as a note (sutarta remember --kind note) instead of the edit above.`;
      }
      const long = opt.from === undefined ? longAgo(opt.when, resolveWhen(opt.when) || '') : 0;
      const day = long ? `\nThe line says it was decided ${long} days ago. If it was said now, that day is wrong: don't make this edit, run this again without --when.` : '';
      out(r.text + day + hint);
      bumpSaved(store, String(opt.kind || 'convention')); markTurn(store, { placed: r.target, placed_line: shortHash(normLine(r.line)), ...(typeof opt.from === 'string' ? { placed_from: opt.from } : {}) });
      return 0;
    }
    // For other repos: kept as pending in the rooms that list them; this repo, if named, gets the edit now.
    const { kind } = opt;
    if (kind !== 'convention' && kind !== 'decision') throw new Refusal(2, 'sutarta place: --kind must be decision or convention for other repos.');
    const need = (/** @type {string} */ k) => { const v = opt[k]; if (typeof v === 'string' && v) return v; throw new Refusal(2, `sutarta place: add --${k} '…'`); };
    const text = keptText('sutarta place', need('text')), who = need('who'), why = need('why');
    const decided = whoSaid('place', who, project.root).split(/, | and /);
    const when = resolveWhen(opt.when ?? 'today');
    if (!when) throw new Refusal(2, `sutarta place: --when '${opt.when}' is not a day I can resolve. Use today, yesterday, 'N days ago', a weekday name, or YYYY-MM-DD.`);
    checkSecrets(store, 'sutarta place', placed(opt), true);
    const plan = planFor('place', project, store, spec, opt);
    const myName = (/** @type {PlanPart} */ p) => namesHere(project, p.room);
    let here = false;
    /** @type {PlanPart[]} */
    const parts = [];
    for (const p of plan.parts) {
      const mine = myName(p);
      const rest = p.names.filter((n) => !mine.includes(n));
      if (rest.length < p.names.length || (p.names.includes('*') && mine.length)) here = true;
      if (rest.length) parts.push({ ...p, names: rest });
    }
    if (!here && opt.where !== undefined && opt.where !== 'all') throw new Refusal(2, 'sutarta place: --where is a folder of this repo, and this rule is not for this repo: each repo it is for chooses its own place. Nothing was saved. Leave it out.');
    const long = longAgo(opt.when, when);
    const day = long && asksOnce(store, 'day', [text, when]) ? `nothing was saved yet: --when '${when}' is ${long} days ago. If it was said now, run this again without --when; if it was said on that day, run the same command again.` : '';
    const asks = [whyAsk(store, opt, heard), ...lineAsks(project, store, opt, heard, here), day].filter(Boolean);
    if (asks.length) throw new Refusal(4, `sutarta place: ${asks.join('\nAlso: ')}`);
    let edit = '';
    if (here) {
      const r = place({ ...opt, repos: undefined, room: undefined }, { root: project.root, host, together: !!store.joined });
      edit = `${r.text}\n`;
      if (r.there) here = false;
      else { bumpSaved(store, String(kind || 'convention')); markTurn(store, { placed: r.target, placed_line: shortHash(normLine(r.line)) }); }
    }
    if (!parts.length) { out(`${edit}${appliesLine(plan)}`.trim()); markTurn(store, { recorded: !here }); return 0; }
    const me = whoami(project.root);
    /** @type {MetaDraft} */
    const meta = { kind, decided_by: decided, said_at: when, recorded_by: me, why: /^none$/i.test(why) ? null : why, audience: 'team' };
    const twins = pendingAlready(parts.map((p) => ({ meta: partMeta(meta, p, true), room: p.room })), text, { store, project, dataRoot, env: host.env });
    if (twins) { out(`${edit}Already kept as ${twins.map((m) => m.meta.id).join(' and ')} (${attribution(twins[0].meta, { me })}): nothing new was saved. ${appliesLine(plan)}`); if (!here) markTurn(store, { recorded: true }); return 0; }
    const w = writeRouted(project, store, { ...plan, parts }, meta, text, { pending: true }), sent = w.send();
    const names = parts.flatMap((p) => (p.names.includes('*') ? [`every repo ${p.room.name} lists`] : p.names));
    const stops = FORBIDS.test(text) ? ` A ${kind} stops nothing by itself: if it forbids a command or a change to files, also record a block, which stops every spelling of it there: sutarta remember --kind block --text '…' --who '…' --why '…' --run '<the commands>' and/or --paths '<the files>' --repos ${names.join(',')}.` : '';
    out(`${edit}Kept ${kind} ${w.ids.join(' and ')} for ${names.join(', ')}: each places it in its own instruction files at its next session; until then sutarta gives it to ${host.words.agent} there. ${appliesLine(plan)}${sent}${tellWhere(plan, project, store)}${stops}`);
    if (!here) { bumpSaved(store, String(kind || 'convention')); markTurn(store, { recorded: true }); }
    return 0;
  },

  remember({ opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const { kind, who, why } = opt;
    if (typeof kind === 'string' && ['decision', 'convention', 'lesson'].includes(kind)) throw new Refusal(2, `sutarta remember: --kind ${kind} lives in the project's files. Use: sutarta place --kind ${kind} …${kind !== 'lesson' ? ' (for other repos too: --repos <names>)' : ''}`);
    if (!isKept(kind)) throw new Refusal(2, 'sutarta remember: --kind must be hold, task, moment, block or note. For a decision, convention or lesson use: sutarta place');
    // Given empty, an option that can be left out is left out: a model fills in every one it was shown. What says where, for whom or until when a rule applies isn't guessed.
    for (const k of ['paths', 'run', 'written', 'start', 'trigger', 'files']) if (typeof opt[k] === 'string' && !opt[k].trim()) delete opt[k];
    usedBy(kind, opt);
    const olds = toReplace(project, store, opt), replaced = olds.map((o) => o.m.meta.id);
    const spec = scopeSpec('remember', opt);
    if (kind === 'note' && !spec && !store.team) throw new Refusal(2, "sutarta remember: a note reaches the other repos of a shared space, and this project isn't in one. For other repos it reaches: --repos <names> (the start of the session lists them). A decision for this project goes to its files: sutarta place --kind decision …");
    if (kind === 'note' && !spec && store.team && !store.team.accepted) throw new Refusal(2, `sutarta remember: a note is shared with every repo ${store.team.url} lists, and the person hasn't said yes to it on this machine. Ask them; on their yes: sutarta shared accept ${roomLabel(store.team)}, then this again. Otherwise record it for this project only: sutarta place --kind decision …`);
    if (typeof opt.text !== 'string' || !opt.text.trim()) throw new Refusal(2, "sutarta remember: add --text '<the rule in one sentence, in the person's words>'");
    const text = keptText('sutarta remember', opt.text);
    const now = reworded(kind, text, olds.map((o) => o.m)) ? ' Its wording is new: tell the person in one short sentence what the rule says now.' : '';
    noComments('sutarta remember', Object.entries(opt).map(([k, v]) => [`--${k}`, v]));
    if (!who || typeof who !== 'string') throw new Refusal(2, "sutarta remember: add --who '<who said it>' (me = the person you are talking to)");
    if (!why || typeof why !== 'string') throw new Refusal(2, "sutarta remember: add --why '<why the rule exists, as they gave it; not how they felt about it>', or --why none if they gave none");
    const inWords = opt.until !== undefined; // else the end given is all there is
    if (!inWords && opt.ends !== undefined) opt.until = opt.ends;
    if (KEPT[kind].need.some((k) => !opt[k] || opt[k] === true)) throw new Refusal(2, KEPT[kind].msg);
    if (kind === 'block' && typeof opt.run !== 'string' && typeof opt.paths !== 'string') throw new Refusal(2, KEPT.block.msg);
    // From here every option is its text, or wasn't given.
    const value = (/** @type {string} */ k) => textOf('remember', opt, k);
    const until = value('until'), givenEnd = value('ends'), run = value('run'), given = value('paths'), trigger = value('trigger'), writtenIn = value('written'), start = value('start');
    const task = value('task') || '', before = value('before') || '', about = value('about') || '';
    if (start !== undefined && !/^(?:strict|watch)$/.test(start)) throw new Refusal(2, 'sutarta remember: --start is strict (stopped from the first time: the person said never, outright) or watch (held back once, then stopped).');
    if (writtenIn !== undefined && !fs.existsSync(path.resolve(project.root, writtenIn))) throw new Refusal(2, `sutarta remember: --written '${writtenIn}' is not a file here. Nothing was saved. Give the file that already says so, from this project's root, or leave it out.`);
    if (writtenIn !== undefined && start === 'watch') throw new Refusal(2, 'sutarta remember: a rule that is already written down (--written) is stopped from the first time, so --start watch would be lost. Nothing was saved. Leave one of them out.');
    const bad = given !== undefined ? splitGlobs(given).find((g) => !validGlob(g.replace(/^[a-z0-9._-]{1,40}:/, ''))) : null;
    if (bad) throw new Refusal(2, `sutarta remember: --paths '${bad}' is not a glob I can read. Use folder/**, a file, or {a,b} with both braces.`);
    // From the project's root, however they were given (/ui/a.html, ~/shop/ui/**): drafted (replace.js) reads them the same way.
    const from = given === undefined ? null : fromHere(splitGlobs(given), { root: project.root, names: store.team?.names, far: !!spec });
    if (from?.no) throw new Refusal(2, `sutarta remember: --paths ${from.no}. Nothing was saved.`);
    const paths = from?.globs.join(',');
    const all = paths !== undefined ? splitGlobs(paths).find((g) => /^(?:\.\/?|\*+(?:\/\*+)*)$/.test(g.replace(/^[a-z0-9._-]{1,40}:/, '').trim())) : null;
    if (all) throw new Refusal(2, `sutarta remember: --paths '${all}' covers every file, so it would stop all work. A ${kind} covers the folders or files it is about; a habit or preference ("keep commits to one file") is not a ${kind}. If it applies to one kind of task, it is a task rule (sutarta remember --kind task --task '<e.g. commit>', with --until '<when it ends>' if it is only for a while); if it lasts and applies to all work, it is a convention (sutarta place).`);
    if (opt.files === true) throw new Refusal(2, "sutarta remember: --files needs globs, e.g. --files '**/values*.yaml, **/*.env*'");
    const files = typeof opt.files === 'string' ? splitGlobs(opt.files) : null;
    if (files) {
      const f = files.find((g) => !validGlob(g.replace(/^[a-z0-9._-]{1,40}:/, '')) || /^(?:\*\*\/)?\*(?:\.[\w*]+)?$|^\*\*(?:\/\*+)?$/.test(g.replace(/^[a-z0-9._-]{1,40}:/, '')));
      if (f) throw new Refusal(2, `sutarta remember: --files '${f}' ${validGlob(f.replace(/^[a-z0-9._-]{1,40}:/, '')) ? 'covers every file (or every file of one type), so the note would come up all the time' : 'is not a glob I can read'}. Name the files it concerns: '**/backend/**/values*.yaml', '**/api/**'.`);
    }
    const forHosts = forOption('remember', opt);
    const said = resolveWhen(opt.when ?? 'today');
    if (!said) throw new Refusal(2, `sutarta remember: --when '${opt.when}' is not a day I can resolve. Use today, yesterday, 'N days ago', a weekday name, or YYYY-MM-DD.`);
    checkSecrets(store, 'sutarta remember', ['text', 'who', 'why', 'until', 'ends', 'paths', 'task', 'before', 'run', 'trigger', 'written', 'about', 'files'].map((k) => [`--${k}`, opt[k]]), !!spec || (!!store.team && (store.team.inFolder || (store.team.accepted && opt.audience !== 'me'))));
    const me = whoami(project.root), long = longAgo(opt.when, said);
    /** @type {MetaDraft} */
    const meta = { kind, decided_by: whoSaid('remember', who, project.root).split(/, | and /), said_at: said, recorded_by: me, why: /^none$/i.test(why) ? null : why };
    if (forHosts) meta.for = forHosts;
    if (opt.audience === 'shared') opt.audience = 'team';
    if (opt.audience !== undefined && opt.audience !== 'me' && opt.audience !== 'team') throw new Refusal(2, "sutarta remember: --audience is me (just for the person) or shared.");
    if (opt.audience === 'team' && !spec && !store.team) throw new Refusal(2, "sutarta remember: no shared space lists this project, so --audience shared has nowhere to go. Nothing was saved. Leave it out to keep the rule on this machine; to share rules, the person first chooses a place (sutarta shared use '<folder or git URL>').");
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
    if (meta.files && (meta.files.length > 50 || meta.files.some((g) => g.length > 200))) throw new Refusal(2, 'sutarta remember: --files takes at most 50 globs of at most 200 characters each; a note with more is left out by whoever reads it. Nothing was saved. Use broader globs.');
    /** @type {string|null} */
    let endsIn = null;
    let endRoot = project.root, endAsk = () => '';
    if (until !== undefined) { // the same for every kind
      meta.until = until;
      // An --until that names a day or a branch needs no --ends.
      let end = endGiven({ until, ends: givenEnd, said }, { root: project.root });
      // A branch of another repo in scope (a tag is this one's, as it may not be there yet): its end is checked there (ends_in).
      if (plan && !end) {
        for (const n of nearbyNamed(project)) {
          if (!names.includes('*') && !names.includes(n.name)) continue;
          end = endsOn(givenEnd ?? until, { root: n.root });
          if (end) { endsIn = n.name; endRoot = n.root; break; }
        }
      }
      if (!end && givenEnd !== undefined) throw new Refusal(2, `sutarta remember: --ends '${givenEnd}' is neither a day (YYYY-MM-DD), a branch git knows here, nor 'tag <name>' (a day and one of the others at most; one of each at most). Give one that is, or none: the rule then stays until the person ends it.`);
      Object.assign(meta, end);
      const named = inWords && !endsInGit(meta) ? dayNamed(until, said) : null;
      if (named) endAsk = () => dayAsk(store, text, { until, given: givenEnd, day: meta.last_day || undefined, said }, named);
      // A note comes up in every repo of the space, and only this one has the branch or tag.
      if (kind === 'note' && !plan && endsInGit(meta)) meta.ends_in = store.team?.name;
      const orDay = meta.last_day ? ` or after ${meta.last_day}` : '', tags = meta.tag ? newestTags(endRoot) || [] : [];
      ends = meta.branch ? ` It ends by itself once ${meta.branch} is merged into ${meta.into}${endsIn ? ` in ${endsIn}` : ''}${orDay}.`
        : meta.tag ? ` It ends by itself once git here has the tag ${meta.tag} (${tags.length ? `its newest: ${tags.join(', ')}` : 'it has none yet'})${orDay}. Only that exact name counts.`
        : meta.last_day ? ` It ends by itself after ${new Date(meta.last_day + 'T12:00:00').toLocaleDateString('en', { weekday: 'long' })} ${meta.last_day}, that day included.`
        : ` No day, branch or tag ends it by itself, so it stays until: sutarta end <id> --why '…'.`;
      // The branch or tag is in this repo, but no repo in scope is this one: nothing there can see it.
      if (plan && endsInGit(meta) && !endsIn && !plan.parts.some((p) => p.home !== null && (p.names.includes('*') ? Object.hasOwn(p.room.repos, p.home) : p.names.includes(p.home)))) {
        ends = ` ${meta.branch || meta.tag} is a ${meta.branch ? 'branch' : 'tag'} of this repo, which is not one of the repos it applies in, so they can't see when it is ${meta.branch ? 'merged' : 'there'}${meta.last_day ? `: it ends by itself after ${meta.last_day}, or` : ':'} it stays until: sutarta end <id> --why '…'.`;
      }
      if (conditionMet(meta, { root: endRoot })) throw new Refusal(2, `sutarta remember: "${givenEnd ?? until}" is already over, merged or tagged, so ${aKind(kind)} would end at once.${named && !conditionMet({ last_day: named.or || named.day }, { root: endRoot }) ? ` Said on ${said}, "${oneLine(until, 60)}" is --ends ${named.or || named.day}.` : ''} Give a day still to come, a branch not merged yet, or a tag still to be made.`);
    }
    if ((kind === 'task' || kind === 'moment') && until === undefined) ends = ' It has no end: said only for a while, it needs --until and --ends.';
    if (kind === 'task') {
      meta.task = task;
      if (trigger !== undefined) meta.trigger = trigger;
    }
    if (kind === 'note') {
      const topics = noteTopics(about);
      if (!topics.length) throw new Refusal(2, `sutarta remember: --about '${about}' names no topic a file or a command could hold. Name them as someone working on them would: --about 'login, logout, user session' or 'horizon, queue workers'.`);
      meta.about = topics.join(', ');
      if (opt.audience === 'me') throw new Refusal(2, 'sutarta remember: a note is for the other repos; for yourself, record nothing or a decision in this project (sutarta place).');
      const lost = about.split(',').map((x) => x.trim()).filter((x) => x && !taskWords(x).length);
      ends = `${lost.length ? ` Left out of --about, since no file or command could hold ${lost.length > 1 ? 'them' : 'it'}: ${lost.join(', ')}.` : ''} It comes up, for ${host.words.agent}, in ${plan ? 'those repos' : 'every repo the shared space lists'} when the work touches: ${meta.about}${meta.files ? ` or the files ${meta.files.join(', ')}` : ''}.${ends}`;
    }
    if (kind === 'moment') {
      const prog = shellCommands(before)[0]?.argv[0] || '';
      if (!onPath(prog)) throw new Refusal(2, `sutarta remember: --before '${before}' doesn't start with a program I can find, so the rule could never fire. Give the command itself, e.g. --before 'git commit'.`);
      meta.before = before; meta.run = run;
    }
    if (kind === 'block') {
      const runs = run !== undefined ? list(run).map((r) => (plan ? runIn(r, project.root) : r)) : [];
      meta.run = runs;
      const broad = runs.find((r) => { const c = shellCommands(r); return c.length === 1 && tooBroad(canonical(c[0].argv)) && !asScript(c[0].argv, project.root); });
      if (broad) throw new Refusal(2, `sutarta remember: --run '${broad}' would stop every use of that program. Give the command that breaks the rule, with its arguments (e.g. '${broad} <what it was run with>').`);
      meta.paths = paths !== undefined ? rebased(splitGlobs(paths), '--paths') : [];
      // A rule that was already written down was the reminder, and it failed: it blocks at once.
      // An unwritten one is watched: the next attempt is held back once, and a second breach blocks.
      const written = writtenIn ?? null;
      meta.written = written;
      // Said outright ("never run …") and checkable: strict from the start, when the agent says so.
      // One that takes the place of a block in force is in force too, unless it is said to start as a reminder.
      const strict = !!written || start === 'strict' || (start === undefined && olds.some(({ m }) => m.meta.kind === 'block' && m.meta.state === 'active'));
      meta.state = strict ? 'active' : 'watch';
      meta.breaches = 1;
      if (strict && !written) meta.start = 'strict';
      ends = (strict
        ? ` It is in force now: what it covers is stopped before it runs. Only the person can lift it${meta.last_day || endsInGit(meta) ? ' before its end' : ''}, ` + (host.asks ? 'by approving that.' : 'in their own terminal.')
        : ' Next time, what it covers is held back once as a reminder; if it is broken again it is blocked.') + ends;
    }
    if (plan) { meta.audience = opt.audience === 'me' ? 'me' : 'team'; if (endsInGit(meta)) meta.ends_in = endsIn; }
    // Said before, as it is: that one is kept. About the same thing as another: the agent judges, once, which it is.
    const { same, twins, near: alike } = already(plan ? plan.parts.map((p) => ({ meta: partMeta(meta, p), room: p.room })) : [{ meta, room: null }], text, replaced, { store, project, dataRoot, env: host.env });
    // Put in its own place, with nothing about it changed, not who said it or why either.
    const itself = olds.length === 1 && twins.every(({ meta: t }) => (t.id === replaced[0] || (!!t.group && t.group === olds[0].m.meta.group)) && sameSource(meta, t) && t.said_at === said);
    if (same && (!olds.length || itself)) {
      const ids = same.map((m) => m.meta.id);
      out(`Already kept as ${ids.join(' and ')} (${attribution(same[0].meta, { me })}): nothing new was saved.${sameSource(meta, same[0].meta) ? '' : ` It keeps who said it and why as they are; to change them, run this again with --replaces ${ids[0]}.`}`);
      markTurn(store, { recorded: true });
      return 0;
    }
    // One that says the same already ends with the old ones, and a new one takes the place of all: the one there is may
    // be ending at this moment, by someone who keeps the other. Only where nothing of it is lost; else it stays beside.
    if (olds.length) for (const { meta: t } of twins) {
      if (olds.some(({ m: { meta: o } }) => o.id === t.id || (!!o.group && o.group === t.group)) || (t.state === 'active' && meta.state !== 'active')) continue;
      const its = { ...opt, replaces: t.id };
      try { if (!lessens(its, () => ({ store, project, dataRoot, env: host.env }))) olds.push(...toReplace(project, store, its)); } catch (e) { if (!(e instanceof Refusal)) throw e; }
    }
    const near = alike.filter(({ m }) => !olds.some(({ m: { meta: o } }) => o.id === m.meta.id || (!!o.group && o.group === m.meta.group)));
    // Of a rule for this repo, code can tell whether it covers anything. Both questions at once: the same again is one yes.
    // A project of several repos (one entry of repos.json) shares its rules: one may be about the files of another of them.
    const several = !plan && meta.audience === 'team' && severalRepos(store);
    const bare = plan ? null : nothingHere(project.root, { kind, text, paths: meta.paths, runs: [meta.run || []].flat(), several }, store);
    const lost = kind === 'note' ? (() => { try { return filesAsk(project, store, plan, meta.files, text); } catch { return ''; } })() : '';
    // With --replaces the person may have approved it already, with both ends before them: then nothing more is asked.
    const first = olds.length ? [lessens(opt, () => ({ store, project, dataRoot, env: host.env })) ? '' : endAsk()] : [
      writtenIn !== undefined ? writtenAsk(store, text, writtenIn, () => host.heard()) : saidAsk(project, store, { text, who }, [run, given, task, trigger, before, about, opt.files], () => withDrafts(store, host.heard())),
      !plan && (kind === 'task' || kind === 'moment') ? blockAsk(store, project, text, [trigger, before, run]) : '',
      endAsk()];
    const wide = kind === 'hold' && !olds.length ? (() => { try { return holdAsk(project, store, plan, meta, text, () => host.heard()); } catch { return ''; } })() : '';
    const asks = [whyAsk(store, opt, () => withDrafts(store, host.heard())), ...first, wide, near.length && !olds.length ? askWhich(near, text, store) : '', bare?.ask() || lost].filter(Boolean);
    if (asks.length) throw new Refusal(4, `sutarta remember: ${asks.join('\nAlso: ')}`);
    if (bare?.note) ends = bare.note + ends.replace(' It is in force now: what it covers is stopped before it runs.', ' From then on it is stopped before it runs.').replace(' Next time, what it covers is held back once as a reminder; if it is broken again it is blocked.', ' From then on it is held back once as a reminder; if it is broken again it is blocked.');
    if (from?.moved.length) ends = ` Read from ${plan ? "each repo's" : "this project's"} root: --paths ${from.moved.map((g) => `'${oneLine(g, 120)}'`).join(', ')}.${ends}`;
    const day = long ? ` It is kept as said on ${said}, ${long} days ago. If it was said now, that day is wrong: run this again without --when, with --replaces <new>.` : '';
    if (near.length) meta.beside = near.slice(-50).map(({ m }) => m.meta.id); // the agent has seen them: nobody is told of these again
    const others = near.length && olds.length ? ` Also about the same thing: ${near.slice(-5).map(({ m }) => `${m.meta.id} ("${oneLine(m.body.split('\n')[0], 120)}")`).join(', ')}. If one of them says what this one does, run this again with --replaces <its id>.` : '';
    const undone = kind === 'note' ? ' This only saved it: if their message calls for a change too, make it now.' : '';
    if (plan) {
      const r = writeRouted(project, store, plan, meta, text);
      const ended = takePlace(project, store, olds, r.ids, { drop: r.undo, keep: r.send }), sent = r.send();
      if (kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
      const echo = kind === 'hold' || kind === 'block' ? (() => { try { return matchEcho(project, plan, meta.paths); } catch { return ''; } })() : '';
      out(`Recorded ${kind} ${r.ids.join(' and ')} (${attribution(r.meta, { me })}). ${appliesLine(plan)}${echo}${ended}${ends.replace('<id>', r.ids[0])}${day.replace('<new>', r.ids[0])}${sent} It is kept by the plugin and comes up by itself there; don't also write it to ${host.words.keptElsewhere}.${tellWhere(plan, project, store)}${others}${now}${undone}`);
      bumpSaved(store, String(kind)); markTurn(store, { recorded: true });
      return 0;
    }
    const saved_ = store.write(meta, text);
    const saved = saved_.meta;
    const ended = takePlace(project, store, olds, [saved.id], { send: !saved_.team, keep: () => { if (saved_.team) shareNote(store); }, drop: () => (saved_.team && store.team ? store.team.store : store).remove(saved.id) });
    if (kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
    const shared = saved_.team ? shareNote(store) : store.team && !store.team.accepted ? ` Kept on this machine: ${store.team.url} needs the person's yes on this machine first (sutarta shared accept ${roomLabel(store.team)}).` : store.team ? ' Kept for you only, not in the shared space.' : '';
    const only = kind === 'note' && saved_.team ? '' : store.team || nearbyNamed(project).length > 1 ? ' Applies in: this repo only (for other repos: --repos <names>).' : '';
    out(`Recorded ${kind} ${saved.id} (${attribution(saved, { me })}).${ended}${ends.replace('<id>', saved.id)}${day.replace('<new>', saved.id)}${shared}${only} It is kept by the plugin and comes up by itself; don't also write it to ${host.words.keptElsewhere}.${others}${now}${undone}`);
    bumpSaved(store, String(kind)); markTurn(store, { recorded: true });
    return 0;
  },

  end({ pos, opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const { why } = opt;
    if (!ending.length) throw new Refusal(2, `sutarta end: add the id. Active: ${store.list().map(({ meta, body }) => `${meta.id} ${meta.kind} "${body.split('\n')[0].slice(0, 40)}"`).join('; ') || 'none'}`);
    const [{ m: first }] = ending;
    if (first.meta.status === 'ended') { out(`Already ended on ${String(first.meta.ended_at || '').slice(0, 10)}.`); return 0; }
    if (!why || typeof why !== 'string') throw new Refusal(2, "sutarta end: add --why '<what ended it>'");
    checkSecrets(store, 'sutarta end', [['--why', why]], ending.some(({ m, room }) => !!room || m.meta.audience === 'team'));
    const who = textOf('end', opt, 'who');
    const by = who ? whoSaid('end', who, project.root) : whoami(project.root);
    // All of them, or none: when one can't be ended, those before it are put back.
    /** @type {{ undo: Undo[], store: Store }[]} */
    const done = [];
    /** @type {string[]} */
    const lines = [];
    /** @type {Set<string>} */
    const notes = new Set(), parts = new Set();
    /** @type {Later|undefined} */
    const later = ending.length > 1 ? new Map() : undefined;
    for (const e of ending) {
      const { m: cur, room, store: its } = e, { id, kind } = cur.meta;
      if (parts.has(id)) { lines.push(`Ended ${id} (${kind}): "${oneLine(cur.body.split('\n')[0], TEXT_MAX)}".`); continue; } // with the other part of it
      /** @type {Undo[]} */
      const undo = [];
      done.push({ undo, store: its });
      let r;
      try {
        r = endWhole(its.project, its, { m: cur, room }, { by, why, undo, later });
        if (r.error !== undefined) throw new Refusal(2, `sutarta end: ${id} is kept in ${room?.name}, and ${r.error}. Ask them; on their yes: sutarta shared accept ${room?.name}, then this again.`);
      } catch (x) {
        if (ending.length === 1) throw x;
        const left = putBack(done.reverse());
        throw new Refusal(x instanceof SecretError ? 3 : 1, `sutarta end: ${id} couldn't be ended (${messageOf(x)}), so ${left ? `the others were to be put back, and ${left} of them could not be: tell the person, and look with sutarta list --all` : 'none of them was: each stands as it did. Tell the person'}.`);
      }
      for (const x of r.also) parts.add(x.split(' ')[0]);
      if (r.note) notes.add(r.note);
      lines.push(`Ended ${id} (${kind}${e.root ? `, in ${keptIn(e)}` : ''}): "${oneLine(cur.body.split('\n')[0], TEXT_MAX)}".${ending.length === 1 ? ` Reason: ${why}.${r.note}` : ''}${r.also.length ? ` Also ended its other part${r.also.length > 1 ? 's' : ''}: ${r.also.join(', ')}.` : ''}${r.kept.length ? ` Still in force in ${r.kept.join(', ')}: tell the person.` : ''}`);
    }
    // Sent once all of them are written: a push takes long, and one that is cut off leaves no half of the list ended.
    for (const { what, send } of later?.values() || []) {
      let note;
      try { note = send(what.join(', ')); } catch (x) { note = ` (not sent yet: ${messageOf(x)}; sent at the next session start)`; }
      if (note) notes.add(note);
    }
    for (const { m: { meta: { id, kind } }, store: its } of ending) {
      if (kind === 'block') bump(store, 'blockLifted');
      try { if ((its.getState('unused', /** @type {{ told?: string[] }} */ ({})).told || []).includes(id)) bump(store, 'retired'); } catch { /* not counted */ }
    }
    out(lines.join('\n') + (ending.length > 1 ? `\nReason: ${why}.${[...notes].join('')}` : ''));
    markTurn(store, { recorded: true });
    return 0;
  },

  // Takes back what ended on the person's word in a message (trust.js), and only that very end: no approval, as more holds afterwards.
  restore({ pos }) {
    const project = projectHere(), store = open(project, { push: 'none' }), id = pos[0], e = id ? passedFor(store, id) : null;
    warned(store);
    if (!id || !e) throw new Refusal(2, `sutarta restore: ${id ? `${id} wasn't ended here on words passed on in a message, so there is nothing to take back. If it should hold again, record it again` : 'add the id (sutarta list names them)'}.`);
    if (e.did === 'declined') {
      const [{ ended: repo }] = e.parts, found = ruleOf({ pos: ['place'], opt: { from: id } }, { store, dataRoot, env: host.env });
      if (!found?.room) throw new Refusal(2, `sutarta restore: ${id} is in no shared space any more. Nothing was done.`);
      markHere(store, project.root, id, {});
      roomStore(found.room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name }).update(id, (m) => { const { [repo]: _, ...rest } = m.declined || {}; return { declined: rest }; });
      out(`Taken back: ${id} is kept for this repo again, and the next session start brings it up.${sendRoom(found.room, `undo decline ${id}`, store.envValues)}`);
      return 0;
    }
    const parts = e.did === 'replaced' ? e.parts : e.parts.filter((p) => p.of === (e.parts.find((x) => x.id === id)?.of || id));
    const at = { store, host: { ...host, env: { ...host.env, [LOOK_IN]: JSON.stringify(e.parts.map((p) => p.root)) } }, sid: null };
    const now = parts.map((p) => ({ p, e: endings(p.id, at).all.find((x) => x.m.meta.status === 'ended' && x.m.meta.ended_at === p.ended) }));
    const gone = now.filter((x) => !x.e);
    if (gone.length) throw new Refusal(2, `sutarta restore: ${gone.map((x) => x.p.id).join(', ')} isn't as that command left it (taken back already, ended again since, or not there any more), so nothing was done.`);
    const notes = new Set();
    for (const { p, e: x } of now) {
      if (!x) continue;
      const to = { status: /** @type {const} */ ('active'), ended_at: undefined, ended_by: undefined, ended_why: undefined, ended_host: undefined };
      if (x.room) { roomStore(x.room, { data: dataRoot, project, envValues: store.envValues, hostName: host.name }).update(p.id, to); notes.add(sendRoom(x.room, `restore ${p.id}`, store.envValues)); } else { x.store.update(p.id, to); notes.add(shareNote(x.store)); if (x.root) syncListing(x.store, host); }
    }
    /** @type {string[]} */
    const off = [], stay = [];
    const olds = now.flatMap(({ e: x }) => (x ? [x.m] : []));
    for (const n of e.did === 'replaced' ? e.news : []) {
      const x = endings(n, at).all.find((y) => y.m.meta.status === 'active');
      if (x && !olds.some((m) => stillCovered({ m: x.m, room: x.room }, m, replacing(host, project, () => store)))) stay.push(n);
      else if (x && endWhole(x.store.project, x.store, x, { by: whoami(project.root), why: `${id} holds again` }).error === undefined) off.push(n);
    }
    out(`Holds again: ${parts.filter((p) => p.of === p.id).map((p) => `${p.id} (${p.kind}) "${oneLine(p.text, 200)}"`).join('; ')}.${off.length ? ` ${off.join(' and ')}, which took its place, has ended.` : ''}${stay.length ? ` ${stay.join(' and ')}, which took its place, still holds too: it may cover something this one doesn't. Ending it needs the person's approval: sutarta end ${stay.join(' ')}.` : ''}${[...notes].join('')}`);
    markTurn(store, { recorded: true });
    return 0;
  },

  // "My word in a message is enough", and the agents whose messages may carry it. On: only from the person's own terminal (approval.js).
  trust({ pos: [what, id] }) {
    const now = trusts(dataRoot), save = (/** @type {Partial<typeof now>} */ change) => { const r = setTrust(dataRoot, change); if (r.error) throw new Refusal(1, `sutarta trust: not saved: ${r.error}.`); };
    // Whatever the line that runs it looks like: an agent's shell has no terminal, and in a window it borrows the question
    // stands before the person. One that opens its own isn't stopped by this (ADR 0009).
    if (what && !['off', 'remove'].includes(what)) {
      const no = (/** @type {string} */ why) => new Refusal(2, `sutarta trust: nothing was changed${why}. Only the person can do that, typed in a terminal window of their own:\n${inTerminal(host, ['trust', String(what)])}`);
      if (!(tty.isatty(0) && tty.isatty(1))) throw no('');
      fs.writeSync(1, `${what === 'on' ? 'From now on your word in a message is enough to end a rule, without a question to you.' : `Messages from the agent ${oneLine(what, 80)} may then pass your word on.`}\nIf you didn't start this yourself, an agent did: press Enter. To go on, type yes: `);
      if (typedLine().trim().toLowerCase() !== 'yes') throw no(', as the answer was not yes');
    }
    if (what === 'on') save({ words: true });
    else if (what === 'off') save({ words: false });
    else if (what === 'remove') { if (!id || !now.agents.includes(id)) throw new Refusal(2, `sutarta trust: ${id ? `${oneLine(id, 80)} isn't on the list` : 'remove takes the id of an agent'}.`); save({ agents: now.agents.filter((a) => a !== id) }); }
    else if (what) { if (!/^[\w-]{8,80}$/.test(what)) throw new Refusal(2, 'sutarta trust: on, off, the id of an agent, or remove <id>.'); save({ agents: [...new Set([...now.agents, what])] }); }
    const { words, agents } = trusts(dataRoot);
    out(`"My word in a message is enough" is ${words ? 'on' : 'off'} in ${host.words.agent} on this machine.${words ? '' : ` Only the person can turn it on, in their own terminal:\n${inTerminal(host, ['trust', 'on'])}`}
Agents you named, whose marked messages may pass your word on: ${agents.join(', ') || 'none'}.${agents.length && !words ? ' That counts only while it is on.' : ''}${words ? `\nAnother agent's marked message counts when your words came in unmarked in its own session in ${host.words.agent} within the last day. What comes in unmarked is kept for that, for a day.\nA message without a sender's mark counts as yours: any program that can write into a session can end a rule this way, with words it makes up. What is done so is named at the next start and in sutarta list, and sutarta restore <id> takes it back.` : ''}`);
    return 0;
  },

  move({ pos, opt }) {
    const project = projectHere();
    const store = open(project, { push: 'none' });
    const id = pos[0], to = opt.to === 'shared' ? 'team' : opt.to;
    if (!store.team) throw new Refusal(2, 'sutarta move: no shared space lists this project, so every memory is already just yours. (sutarta shared status says why.)');
    if (!id || (to !== 'team' && to !== 'me')) throw new Refusal(2, 'sutarta move: give the id and --to shared or --to me (sutarta list shows the ids).');
    const cur = ruleOf({ pos: ['move', ...pos], opt }, { store, dataRoot, env: host.env })?.m;
    if (!cur || cur.meta.status !== 'active') throw new Refusal(2, `sutarta move: no active memory ${id} (sutarta list shows the ids).`);
    if (store.team.inFolder && (to === 'me' || !store.hasOwn(id))) { out(`${id} is already in the shared space in ${store.team.dir}: with a folder, every memory of this project is kept there, for every agent on this machine. There is nothing to move.`); return 0; }
    if (to === 'team' && !store.team.accepted) throw new Refusal(2, `sutarta move: the person hasn't said yes to ${store.team.url} on this machine. If they want it shared: sutarta shared accept ${roomLabel(store.team)}, then move it.`);
    if ((cur.meta.audience === 'team') === (to === 'team')) { out(`${id} is already ${to === 'team' ? 'in the shared space' : 'just yours'}.`); return 0; }
    const { id: _id, status: _s, audience: _a, repo: _r, ...rest } = cur.meta;
    if (to === 'team') {
      noComments('sutarta move', [['the rule', cur.body], ['its reason', cur.meta.why]]);
      checkSecrets(store, 'sutarta move', [['the rule', cur.body], ['its reason', cur.meta.why]], true, store.guardValues);
      const r = store.write({ ...rest, id: cur.meta.id, audience: 'team' }, cur.body);
      store.remove(cur.meta.id);
      out(`Moved ${id} to the shared space (${cur.meta.kind}: "${cur.body.split('\n')[0]}").${r.team ? shareNote(store) : ''}`);
    } else {
      const by = whoami(project.root);
      const { meta: mine } = store.write({ ...rest, audience: 'me' }, cur.body);
      store.end(id, { by, why: 'moved to personal' });
      out(`Kept just for you as ${mine.id}; ended in the shared space.${shareNote(store).replace('Sent to', 'Ended in')}`);
    }
    if (cur.meta.kind === 'hold') { try { store.setHot(true); } catch { /* optional */ } }
    markTurn(store, { recorded: true });
    return 0;
  },

  team({ pos, opt }) {
    const project = projectHere();
    const sub = pos[0] || 'status';
    if (sub === 'status') {
      let text = spaces(project);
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
      if (r.error !== undefined) throw Object.assign(new Refusal(r.refused ? 2 : 1, `sutarta shared connect: ${r.error}`), { unreached: r.unreached });
      const others = otherProjects(r.dir, [r.name]);
      const ask = needsAbout(r, repoKey(project)) ? ` ${ABOUT_ASK}` : '';
      keepYes(r.id);
      if (r.inFolder) {
        out(`This project now uses the shared space in ${r.dir} as "${r.name}"${r.already ? ' (it was already listed)' : ''}. Holds, task and moment rules, blocks and notes recorded from now on are kept there, where every agent on this machine reads them, and notes reach the other repos it lists. It stays on this machine. To move one recorded earlier: sutarta move <id> --to shared.${others.length ? ` ${noteHint(others)}` : ''}${ask}`);
        return 0;
      }
      out(`This project is now shared as "${r.name}" with ${r.url}${r.already ? ' (it was already listed; from now on this machine shares too)' : ''}. Holds, task and moment rules and blocks recorded from now on are shared${r.already || r.pushed ? '' : ` (the push failed: ${r.pushError}; it is retried at the next session start)`}. To share one recorded earlier: sutarta move <id> --to shared. Everyone with access to that repo reads them, also people who can't open this project's own repo.${others.length ? ` ${noteHint(others)}` : ''}${ask}`);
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
    if (!cfg) throw new Refusal(2, `sutarta shared ${sub}: no shared space is set. ${host.words.teamOff}`);
    if (cfg.error !== undefined) throw new Refusal(2, `sutarta shared ${sub}: ${cfg.error}`);
    const pick = (/** @type {string|undefined} */ want) => {
      const r = roomOf(all, want);
      if (!r) throw new Refusal(2, `sutarta shared ${sub}: give one of: ${all.map((x) => x.name).join(', ') || 'none readable'}`);
      return r;
    };
    const project = projectHere();
    if (sub === 'show') {
      const lines = [];
      for (const r of (args.pos[1] ? [pick(args.pos[1])] : all)) {
        let active = 0, ended = 0;
        try { for (const f of fs.readdirSync(path.join(r.dir, 'memories')).filter((x) => ID_RE.test(x.replace(/\.md$/, '')))) { const m = parseMemory(fs.readFileSync(path.join(r.dir, 'memories', f), 'utf8')); if (m.meta.status === 'active') active++; else ended++; } } catch { /* none yet */ }
        const leaves = r.transport.leavesMachine;
        lines.push(`${r.name}: ${r.url} (${leaves ? 'git; this machine keeps a copy in ' + r.dir : 'a folder on this machine'})`, `  repos: ${Object.keys(r.repos).join(', ') || 'none yet'}`, `  memories: ${active} in force, ${ended} ended`, `  this machine: ${roomAccepted(dataRoot, r, project.key) ? (leaves ? 'the person said yes to keeping memories there' : 'listed repos keep their memories there') : "the person hasn't said yes to keeping memories there"}`);
        if (!leaves) lines.push('  removing the plugin leaves this folder: to delete what sutarta keeps there, sutarta shared remove ' + r.name);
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
      // Where a session can ask, only there. Where it can't, their own terminal is the one place they have, and main() has seen that it is theirs.
      if (host.asks && !process.env.SUTARTA_SESSION) throw new Refusal(4, `sutarta shared remove: only the person can remove a shared space, and only in a session: in their own message (for example "remove the ${r.name} shared space")${host.words.typedHere ? `, or with this command ${host.words.typedHere.replace('this', 'the')}` : ''}. Show them what it holds (sutarta shared show ${r.name}); don't remove it for them.`);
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
        removeDir(path.join(r.dir, '.lock'));
        clearLock(path.join(r.dir, '.lock'));
        // The README only if it is the one sutarta wrote; a person's own stays.
        /** @type {string|null} */
        let readme = null;
        try { readme = fs.readFileSync(path.join(r.dir, 'README'), 'utf8'); } catch { /* none */ }
        const ours = readme !== null && readme === FOLDER_README;
        if (ours) removeFile(path.join(r.dir, 'README'));
        removeFile(path.join(dataRoot, 'shared', r.id, 'accepted')); // their yes to it goes too
        out(`Moved what sutarta kept in ${r.dir} (repos.json, memories/) to ${to}${ours ? ', and removed its README' : readme !== null ? '; the README there is not sutarta\'s, so it stays' : ''}. To undo, move them back. The Shared space setting still names it: take it out of the setting, or the next connect starts it again.`);
      }
      return 0;
    }
    throw new Refusal(2, 'sutarta shared: use <location>, cover <host>/<owner>/*, about <line>, status, connect, show, accept <name> or remove <name>');
  },

  why({ pos }) {
    if (!pos[0]) throw new Refusal(2, 'sutarta why: name the file or folder, e.g. sutarta why src/billing/invoice.js');
    const project = projectHere();
    const { lines, shown } = whyPath(path.resolve(pos[0]), { host, own: project.root }), hurt = warned(open(project, { push: 'none' }));
    out(lines.length ? `Rules about ${shown}:\n${lines.join('\n')}` : `No rule sutarta ${hurt ? 'can read' : 'knows'} is about ${shown}, or about the whole project.`);
    return 0;
  },

  check() {
    const root = rootOf(realish(process.cwd()));
    if (!root) { err('sutarta check: not in a git repo.'); return 2; }
    /** @type {Store|null} */
    let store = null;
    try { if (dataRoot) { const project = identify(root); store = openStore(project, { data: dataRoot, env: envFor(host, project).env, push: 'none', hostName: host.name }); } } catch { /* the index alone */ }
    const hurt = !!store && warned(store), r = checkStaged({ root, store, host });
    if (!r) { err('sutarta check: git could not list what is staged.'); return 2; }
    for (const m of r.own) out(`sutarta check: "${m.body.split('\n')[0]}" doesn't stop you: it waits for the branch you are on (${m.meta.branch}).`);
    if (!r.broken.length) { out(r.files.length ? `sutarta check: nothing staged breaks a rule${hurt ? ' that can be read' : ''}.` : 'sutarta check: nothing is staged.'); return 0; }
    /** @type {Map<Memory, string[]>} */
    const by = new Map();
    for (const b of r.broken) by.set(b.rule, [...(by.get(b.rule) || []), b.file]);
    err(`sutarta check: what is staged breaks ${by.size > 1 ? `${by.size} rules` : 'a rule'} of this repo.`);
    for (const [m, files] of by) {
      err(`\n  ${m.meta.kind === 'hold' ? 'On hold' : 'Never'}: "${m.body.split('\n')[0]}"\n  Who: ${attribution(m.meta)}\n  Why: ${m.meta.why || 'no reason was given'}${m.meta.kind === 'hold' ? `\n  Until: ${m.meta.until || 'someone lifts it'}` : ''}\n  Staged: ${files.slice(0, 10).join(', ')}${files.length > 10 ? ` and ${files.length - 10} more` : ''}`);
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
    if (!plugin) throw new Refusal(1, 'sutarta hook: the folder sutarta runs from is not known here, so the commit check can\'t be set up. Nothing was written.');
    const from = { plugin, data: dataRoot || null, host: host.name };
    if (s.state === 'other') throw new Refusal(2, `sutarta hook: there is a pre-commit hook already (${at}), and it was left as it is. To run the check from it too, add this line to it (ask the person first):\n  ${hookLine(from)}`);
    if (s.set) throw new Refusal(2, `sutarta hook: this repo keeps its hooks in a folder of its own (core.hooksPath = ${s.set}), which others may share. Nothing was written. To run the check there, add this line to its pre-commit (ask the person first):\n  ${hookLine(from)}`);
    installHook(root, from);
    out(`Installed: ${at}. Before each commit in this checkout, what is staged is checked against the holds and blocks; a commit that breaks one is stopped, with the rule, who and why. git doesn't share hooks: a teammate installs it on their machine with\n  sh <plugin folder>/scripts/sutarta hook install\n(it needs Node 22 or newer and the plugin folder, not ${host.words.agent}). Skip it once: git commit --no-verify.`);
    return 0;
  },

  stats({ pos, opt }) {
    const what = pos[0];
    if (what === 'on' || what === 'off') {
      const on = what === 'on';
      const theirs = on && byPerson(['stats', 'on']);
      const unread = on && !theirs && !host.texts && !host.lastHeard; // whether they asked can't be told: theirs to set
      if (on && !theirs && !unread && !askedForStats(host)) throw new Refusal(4, "sutarta stats on: usage stats are the person's choice, so they are turned on only when they ask in their own message. Ask them." + (nested() && ` ${nested()}`));
      const r = host.saveStats && !unread ? host.saveStats(on) : { unsupported: true };
      if (!on) purgeStats(dataRoot);
      if (r.ok) { out(on ? 'Usage stats are on: from now on sutarta counts what it does here, on this machine only (sutarta stats, sutarta report).' : 'Usage stats are off, and the counts kept so far are deleted.'); return 0; }
      if (r.unsupported) { out(`${on && marked().length ? nested() : ''}${on ? 'Not turned on' : 'The counts kept so far are deleted, but the setting isn\'t saved'} from here: ${on ? 'tell the person to' : 'to keep it off,'} ${host.words.setStats(on, inTerminal(host, ['stats', what]))}`); return on ? 1 : 0; }
      throw new Refusal(1, `sutarta stats ${what}: ${r.error}.${on ? '' : ' The counts kept so far are deleted.'}`);
    }
    if (what !== undefined) throw new Refusal(2, `sutarta stats: "${what}" isn't on, off or nothing.`);
    if (!statsKept()) { purgeStats(dataRoot); out(statsOff(host.words.statsOn(inTerminal(host, ['stats', 'on'])))); return 0; }
    const since = sinceOf('stats', opt);
    const from = since ? `since ${since}` : 'since counting began';
    if (opt.all !== undefined) {
      const all = projectsIn(dataRoot);
      if (!all.length) { out('No projects on this machine yet.'); return 0; }
      out(all.map((p) => statsText(summarize(p.store, since), { title: `${p.name} (${from}, counted on this machine, never sent):` })).join('\n\n'));
      const shared = endedShared(spaceStores(), since);
      if (Object.keys(shared).length) out(`\nShared spaces: holds ended ${endedText(shared)}`);
      return 0;
    }
    const store = open(projectHere(), { push: 'none' });
    out(statsText(summarize(store, since), { title: `This project (${from}, counted on this machine, never sent):` }));
    return 0;
  },

  report({ opt }) {
    if (!statsKept()) { purgeStats(dataRoot); out(statsOff(host.words.statsOn(inTerminal(host, ['stats', 'on'])))); return 0; }
    out(report(dataRoot, { since: sinceOf('report', opt), names: opt.names !== undefined, version: host.version || '', spaces: spaceStores() }));
    return 0;
  },

  list({ opt }) {
    if (opt.everywhere || opt.waiting) return everywhere(opt);
    const asked = textOf('list', opt, 'task'), about = asked?.replace(/…$/, '').toLowerCase();
    if (about) opt.kind = 'task';
    // Also as the list at a session's start writes a rule of another repo: "in <repo>, <task>".
    const isAbout = (/** @type {Meta} */ meta) => {
      const name = oneLine(meta.task, 1000).toLowerCase(), at = where.has(meta.id) ? `in ${oneLine(where.get(meta.id), 40)}, `.toLowerCase() : null;
      return !about || name.includes(about) || (!!at && about.startsWith(at) && name.includes(about.slice(at.length)));
    };
    const project = projectHere();
    const store = lookAgain(open(project, { push: 'none' }));
    const kind = textOf('list', opt, 'kind');
    const hurt = warned(store), items = store.list({ status: opt.all ? null : 'active', kind: kind || null });
    // Team notes from the team's other repos (active ones), after this project's own.
    if (!kind || kind === 'note') { try { const have = new Set(items.map((m) => m.meta.id)); items.push(...store.notes().filter((m) => !have.has(m.meta.id))); } catch { /* none */ } }
    // One whose end has come since the last session is over, though only a session marks it so.
    /** @type {Set<string>} */
    const past = new Set();
    const mark = (/** @type {Memory[]} */ ms, /** @type {string} */ root, /** @type {Store} */ of) => { for (const m of ms) if (m.meta.status === 'active' && over(m, { root, home: of.team?.name })) past.add(m.meta.id); };
    mark(items, project.root, store);
    // The kept rules of the other repos this session reaches (a submodule, a linked checkout), marked.
    const where = new Map();
    for (const n of (() => { try { return nearby(project.root, dataRoot); } catch { return []; } })()) {
      if (n.root === project.root) continue;
      try {
        const p = readIdentity(dataRoot, n.root) || identify(n.root);
        const other = lookAgain(open(p, { push: 'none' }));
        const name = other.team?.name || path.basename(n.root);
        const have = new Set(items.map((m) => m.meta.id));
        const theirs = other.list({ status: opt.all ? null : 'active', kind: kind || ['hold', 'task', 'moment', 'block'] }).filter((m) => !have.has(m.meta.id));
        for (const m of theirs) { items.push(m); where.set(m.meta.id, name); }
        mark(theirs, n.root, other);
      } catch { /* the next repo */ }
    }
    if (!opt.all) items.splice(0, items.length, ...items.filter((m) => !past.has(m.meta.id)));
    const native = kind ? [] : provenanceLines(project.root, host.files);
    // Remarks that seemed to hold a rule and weren't saved (remarks.js); --all: also those skipped in 0.4.0 and before.
    const drafts = kind ? [] : (() => { try { return known(store).filter((r) => r.s === 'draft' || opt.all); } catch { return []; } })();
    const sent = !kind || kind === 'convention' || kind === 'decision' ? sentFrom(store, { kind: kind || null, all: !!opt.all }) : [];
    if (about && !items.some((m) => isAbout(m.meta))) { out(`No task rule here matches '${oneLine(asked, 200)}'. All of them: sutarta list --kind task`); return 0; }
    if (!items.length && !native.length && !drafts.length && !sent.length && (kind || !passedLines(store).length)) { if (!hurt) out('No memories recorded for this project.'); return 0; }
    const me = whoami(project.root);
    for (const { meta, body } of items) {
      if (!isAbout(meta)) continue;
      const until = meta.until ? `; until: ${meta.until} (${past.has(meta.id) ? 'over' : endsWhen(meta)})` : '';
      const extra = meta.kind === 'hold' ? ` covers ${(meta.paths || []).join(', ')}${until}`
        : meta.kind === 'task' ? ` for: ${meta.task}${until}`
        : meta.kind === 'moment' ? ` before: ${meta.before}${until}`
        : meta.kind === 'note' ? ` about: ${meta.about}${meta.repo ? `; from ${meta.repo}` : ''}${until}`
        : meta.kind === 'block' ? ` ${meta.state === 'active' ? 'blocks' : 'watches'}: ${[...(meta.run || []), ...(meta.paths || [])].join(', ')}${until}` : '';
      const who = store.team ? (meta.audience === 'team' ? '  [team]' : '  [just you]') : '';
      const scope = where.has(meta.id) ? `  (in ${where.get(meta.id)})` : Array.isArray(meta.repos) ? `  (applies in ${meta.repos.join(', ')})` : '';
      out(`${meta.id}  ${meta.kind}${meta.status === 'ended' || past.has(meta.id) ? ' (ended)' : ''}${who}${scope}  ${attribution(meta, { me })}${extra}\n  ${body.split('\n')[0]}${meta.why ? `\n  Why: ${oneLine(meta.why, 300)}` : ''}`);
    }
    // An agent that has only the id makes up the rest of a command that it can't run itself.
    if (!host.asks && host.env.SUTARTA_SESSION && items.some(({ meta }) => meta.status !== 'ended' && meta.kind !== 'note')) out(`To end one, the person runs this in their own terminal, ${folder()}, with its id from above:\n${inTerminal(host, ['end'])} <id> --why '<what ended it>'`);
    if (native.length) {
      out('Recorded in project files:');
      for (const n of native) {
        const m = PROV.exec(n.text) || [];
        out(`  ${n.file}:${n.line}  ${rulePart(n.text).slice(0, 80)}  (${m[1]}, ${m[2]})`);
      }
    }
    const done = kind ? [] : passedLines(store);
    if (done.length) out(`Done on words that came in with a message, without an approval (sutarta restore <id> takes it back; kept 90 days):\n${done.map((l) => `  ${l}`).join('\n')}`);
    if (sent.length) {
      out('Said here for other repos (each puts it in its own instruction files at its next session):');
      for (const { m: { meta, body }, waiting, there, declined } of sent) {
        const far = [['not there yet', waiting], ['there', there], ['declined', declined]].filter(([, names]) => names.length).map(([what, names]) => `${what}: ${/** @type {string[]} */ (names).join(', ')}`).join('; ');
        out(`  ${meta.id}  ${meta.kind}  ${attribution(meta, { me })}\n    ${body.split('\n')[0]}\n    ${far}`);
      }
    }
    if (drafts.length) {
      out(`Drafts: said, maybe a rule, not saved (${host.words.remember} saves one; they go after 90 days):`);
      for (const r of drafts) out(`  ${r.id}  ${r.s === 'skipped' ? `skipped${r.why ? ` (${r.why})` : ''}  ` : ''}${quotedRemark(r)}`);
    }
    return 0;
  },
};

// Every rule in force that an end could name from here, a line each: for a sentence of the person's that is about several.
// Which ones it is about is the agent's to judge. --waiting: those with an end.
/** @param {Options} opt */
function everywhere(opt) {
  const lost = ['json', 'all', 'task'].filter((k) => opt[k] !== undefined).map((k) => `--${k}`);
  if (lost.length) throw new Refusal(2, `sutarta list: --everywhere and --waiting list the rules in force, a line each, and take only --kind beside them. Nothing was listed: leave ${lost.join(' and ')} out.`);
  const project = projectHere(), store = lookAgain(open(project, { push: 'none' })), kind = textOf('list', opt, 'kind'), me = whoami(project.root);
  warned(store);
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {string[]} */
  const lines = [];
  const add = (/** @type {Memory[]} */ ms, /** @type {string} */ place, /** @type {string} */ root, /** @type {string|undefined} */ home) => {
    for (const { meta, body } of ms) {
      const { id, until } = meta, end = endSaid(until, meta, 300);
      if (seen.has(id) || meta.status !== 'active' || (kind && meta.kind !== kind) || (opt.waiting && !end) || over({ meta, body }, { root, home })) continue;
      seen.add(id);
      const about = [meta.task, meta.about].filter(Boolean).join(', ');
      lines.push(`${id}  ${meta.kind}  ${place}  "${oneLine(body, 300)}"${about ? ` (for ${oneLine(about, 120)})` : ''}${end || ', with no end'}${meta.why ? `; why: ${oneLine(meta.why, 200)}` : ''} (${attribution(meta, { me })})`);
    }
  };
  const nameOf = (/** @type {Store} */ s) => s.team?.name || path.basename(s.project.root);
  // The shared spaces first: a repo's own list has their rules too, without the name of the space.
  for (const r of rooms(dataRoot, host.env)) {
    try { add(lookAgain(roomStore(r, { data: dataRoot, project, hostName: host.name })).list().flatMap((m) => (inReach(m.meta, host.name) ? store.cleaned({ accepted: roomAccepted(dataRoot, r, project.key) }, m) || [] : [])), `in the shared space ${r.name}`, project.root, undefined); } catch { /* the next space */ }
  }
  const shared = lines.splice(0);
  add(store.list(), 'here', project.root, store.team?.name);
  for (const s of others(store, host, process.env.SUTARTA_SESSION || null)) { try { add(lookAgain(s).list(), `in ${nameOf(s)}`, s.project.root, s.team?.name); } catch { /* the next repo */ } }
  lines.push(...shared);
  out(lines.length ? `${lines.join('\n')}\n${lines.length} rule${lines.length > 1 ? 's' : ''}. To end some: sutarta end <id> <id> … --why '<their words>'. Lines in instruction files are not among them.` : `No rule ${opt.waiting ? 'with an end ' : ''}is in force here, in the repos this session reaches, or in a shared space.`);
  return 0;
}

// The commands that keep or change a rule, and how many words each takes beside its options. Any more are the rest
// of a text without quotes, and an option given twice keeps only its last value: refused, or half a rule is kept.
/** @type {Record<string, number>} */
const WORDS = { place: 0, remember: 0, end: 1, move: 1 };

// After a command that can change a rule: the index in the data folder follows (listing.js).
const CHANGES = new Set(['place', 'remember', 'end', 'restore', 'move', 'shared', 'team']);
function relist() {
  syncListing(open(projectHere(), { push: 'none' }), host);
}

// May this command run? One that takes a protection away (approval.js) only when a person runs it
// themselves, or approved this very run. rule: the one it ends (ending.js, mark).
/** @param {string[]} argv @param {string} [rule] */
function approved(argv, rule = '') {
  const { SUTARTA_SESSION: sid, SUTARTA_TOKEN: token } = process.env, words = parseArgs(argv).opt[PASSED];
  if (sid && typeof words === 'string' && dataRoot) {
    const store = open(projectHere(), { push: 'none' });
    const r = passedOn(store.getSession(sid).turn, dataRoot, words); // again: turned off since, or another message came in
    if (r.no === undefined && spend(store, sid, process.cwd(), argv, PASSED, rule)) { passed = { words, from: r.from, parts: [], news: [] }; return true; }
  }
  if (sid && token && dataRoot && spend(open(projectHere(), { push: 'none' }), sid, process.cwd(), argv, token, rule)) return true;
  return byPerson(argv);
}
/** A line typed in the terminal. */
function typedLine() {
  const b = Buffer.alloc(200);
  for (;;) {
    try { return b.toString('utf8', 0, fs.readSync(0, b)).split('\n')[0]; } catch (e) {
      if (/** @type {NodeJS.ErrnoException} */ (e).code !== 'EAGAIN') return '';
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
    }
  }
}
// Does a person run it themselves? Not with a session's variable or any agent CLI's mark set, whichever host the
// environment names: an agent can name another one. The one exception is what they type into a session's own shell
// prompt, and only that session's host may vouch for it: one with its own mark set, and no other's.
/** @param {string[]} argv */
function byPerson(argv) {
  const set = marked();
  if (!set.length && !process.env.SUTARTA_SESSION) return true;
  return set.length === 1 && set[0] === host.name && !!host.typedByPerson?.(argv);
}
/** The CLIs whose mark is set here. */
const marked = () => Object.keys(marks).filter((name) => process.env[marks[name]]);
/** For a person whose terminal was opened from inside an agent CLI, and so has its variables: what helps them. */
const nested = () => (!!marked().length !== !!process.env.SUTARTA_SESSION && marks[host.name] ? 'If a person ran this: this terminal was opened from inside a coding agent, so they can\'t be told from it here. Open a terminal of its own, not from the agent, and run it there. ' : '');
/** The folder this ran in, for the person: "this folder" is the project's, and the line may have gone elsewhere first. */
const folder = () => { const cwd = realish(process.cwd()), root = process.env.SUTARTA_PROJECT_ROOT; return root && realish(root) !== cwd ? `in the folder ${cwd}` : HERE; };

// host: the host object (core/host.js) the adapter built for this run. marks: the variable by which each CLI's agent is
// known, by the host's name (adapters/index.js).
/** @param {string[]} argv @param {{ host: Host, marks: Record<string, string> }} run */
export async function main(argv, { host: h, marks: all }) {
  marks = all;
  // Another CLI's agent runs this: what this host reads of a conversation isn't that agent's, so it vouches for nothing.
  // asks only chooses the words: in a session of this host's own that was started from inside the other one, a call of
  // its agent does bring up the question. No session can be let off a mark it was born with: a record of that could be
  // made by the agent that started it, which has the same mark.
  if (marked().some((name) => name !== h.name)) h = { ...h, nested: true, asks: h.asks && !!process.env[marks[h.name]] && !!process.env.SUTARTA_SESSION, texts: undefined, lastHeard: undefined };
  host = h;
  useStats(h.env);
  const { pos, opt, twice = [] } = parseArgs(argv);
  let name = pos.shift() || 'help';
  if (name === '--help' || name === '-h') name = 'help';
  // --help on any subcommand: the help, not an "unknown option".
  if (opt.help !== undefined || pos.includes('-h')) return commands.help({ pos: [], opt: {} });
  const cmd = Object.hasOwn(commands, name) ? commands[name] : null;
  if (!cmd) { err(`sutarta: unknown command "${name}". Run: sutarta help`); return 2; }
  const unknown = unknownOptions(name, opt);
  if (unknown.length) { err(`sutarta ${name}: unknown option${unknown.length > 1 ? 's' : ''} ${unknown.map((k) => `--${k}`).join(', ')}: nothing was done. Run: sutarta help`); return 2; }
  if (Object.hasOwn(WORDS, name)) {
    const more = name === 'end' ? pos.slice(1).filter((w) => !idsOf([w]).every((x) => ID_RE.test(x))) : pos.slice(WORDS[name]);
    if (more.length) { err(`sutarta ${name}: "${oneLine(more.join(' '), 60)}" is in no option, so it would be lost: nothing was done. Put each value in quotes: --${name === 'end' ? 'why' : name === 'move' ? 'to' : 'text'} '…'.`); return 2; }
    if (twice.length) { err(`sutarta ${name}: --${twice[0]} is given more than once, and only one would count: nothing was done. Give it once${['paths', 'files', 'about', 'trigger', 'run', 'replaces'].includes(twice[0]) ? ', its values separated by commas' : ''}.`); return 2; }
  }
  if (name !== 'help') {
    // The check and its hook also run for someone who has the plugin folder and nothing else.
    if (!h.dataRoot && name !== 'check' && name !== 'hook') { err(`sutarta: ${host.words.noData}`); return 1; }
    dataRoot = h.dataRoot || '';
  }
  if (dataRoot && name !== 'help') { try { ({ env: h.env, left: leftOut } = envFor(h, projectHere())); } catch { /* as given */ } }
  try {
    const asks = sensitive(argv, { host: h, project: projectHere });
    if (name === 'end' && pos[0]) {
      const ids = idsOf(pos), much = tooMuch(ids, withoutPassed(argv).join(' '));
      if (much) throw new Refusal(2, `sutarta end: ${much}`);
      const { rules, no: none } = toEndAll(ids, { store: open(projectHere(), { push: 'none' }), host: h, sid: process.env.SUTARTA_SESSION });
      if (!rules) throw new Refusal(2, `sutarta end: ${none}`);
      ending = rules;
    }
    if (opt[PASSED] !== undefined && (name === 'remember' ? !opt.replaces : name === 'place' && opt.decline === undefined)) throw new Refusal(2, `sutarta ${name}: --passed-on goes with ${name === 'place' ? '--decline' : '--replaces'} only. Leave it out.`);
    if (asks && 'own' in asks && asks.own && (marked().length || process.env.SUTARTA_SESSION)) throw new Refusal(4, `sutarta ${name}: this ${asks.does}. Only the person can do that, and no approval here is enough. Nothing was done. ${nested()}Tell them what it does; they can run it ${themselves(h, asks, argv, folder())}`);
    const no = asks && !approved(argv, name === 'remember' ? oldMark(opt, () => replacing(h, projectHere())) : mark(ending));
    const which = listShown(ending), { host: theirs, folder: there } = ending.length ? endedFrom(ending, h, projectHere(), folder()) : { host: h, folder: folder() };
    // Before anyone is asked to approve it: does the new rule cover anything, and is its reason theirs?
    const bare = no && !('place' in asks) && name === 'remember' ? beforeApproval(opt, replacing(h, projectHere()), () => h.heard(), process.env.SUTARTA_SESSION) : '';
    if (bare) throw new Refusal(4, `sutarta remember: ${bare}`);
    if (no && 'place' in asks && !(h.asks && h.attended !== false)) throw new Refusal(4, `sutarta ${name}: this ${asks.does}. That needs the person's approval, and they can't be asked here. Nothing was done. ${nested()}${nameIt(h, asks, argv, folder())}`);
    if (no) throw new Refusal(4, `sutarta ${name}: this ${howMany(asks.does, ending)}${which}${which.endsWith('\n') ? 'So' : ', so'} it needs the person's approval, and nothing was done. ${nested()}${h.asks ? `Next, ${nextStep(argv)}\n${h.nested ? `If a person typed this after !: this session was started from inside another agent, so they can't be told from it here. Ask the agent to do it, and you get a prompt.${asks.here ? '' : ` Or run it yourself, ${themselves(theirs, asks, argv, there).replace('their', 'your')}`}` : `If that is what you ran, leave it to them: they can run it themselves, ${themselves(theirs, asks, argv, there)}`}` : `They can't be asked here. ${leftToThem(theirs, argv, there, 'place' in asks ? undefined : asks)}`}`);
    const code = cmd({ pos, opt });
    if (code === 0 && passed?.parts.length) {
      const here = open(projectHere(), { push: 'none' }), { parts, ...how } = passed;
      keepPassed([here, ...new Set(ending.flatMap((e) => (e.root ? [e.store] : [])))], { ...how, parts, did: name === 'end' ? 'ended' : name === 'place' ? 'declined' : 'replaced' });
    }
    if (code === 0 && CHANGES.has(name)) relist();
    if (code === 0) for (const its of new Set(ending.flatMap((e) => (e.root ? [e.store] : [])))) syncListing(its, host);
    if (code === 0 && (name === 'shared' || name === 'team')) noteAgent(h, projectHere()); // the person's other agents come to know the space
    return code;
  } catch (e) {
    const shut = h.words.inSandbox, stopped = e instanceof Error && (('unreached' in e && e.unreached) || ('code' in e && /^(?:EPERM|EACCES|EROFS)$/.test(String(e.code))));
    if (shut && stopped) { err(`sutarta ${name}: nothing was saved, as this ran in ${shut.where}. What is kept is fine, and nothing is wrong with the disk. ${shut.again || `This command isn't run outside it for you, so don't run it again. ${leftToThem(h, argv, folder())}`}`); return 1; }
    if (e instanceof Refusal) { err(e.message); return e.code; }
    if (e instanceof ReadOnlyError) { err(`sutarta ${name}: nothing was saved: ${e.message}. Tell the person.`); return 1; }
    if (e instanceof SecretError) { err(`sutarta ${name}: ${e.message}. Nothing was saved. Memories never hold a secret: run it again without the value, and tell the person it isn't kept.`); return 3; }
    // The disk is full, a folder can't be written: said as it is, without the program's own trace.
    if (e instanceof Error && 'code' in e && /^E[A-Z]+$/.test(String(e.code))) { err(`sutarta ${name}: ${messageOf(e)}, so it could not be done. Tell the person; sutarta list shows what is kept.`); return 1; }
    throw e;
  }
}

export { KEPT, localDate };
