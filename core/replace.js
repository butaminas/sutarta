// @ts-check
// One rule for one thing. Saying the same again keeps the one there is; a correction takes the old rule's place in
// one step (--replaces); and rules about the same exact thing are shown to the agent, which judges whether they
// are one. Code compares only what it can know exactly (a topic, a path, a command, a task's name, an end), never
// the wording. What a new rule may take the place of without the person's approval is decided here too.
import { complete, isKept, list } from './args.js';
import { expandBraces, splitGlobs } from './glob.js';
import { attribution } from './render.js';
import { findInRooms, globsFor, nameIn, planRooms, rebaseGlobs, repoSpec, roomAccepted, roomStore, runIn, siblings } from './route.js';
import { endsOn, noteTopics, over, stem } from './rules.js';
import { commands } from './shell.js';
import { ID_RE, doublesTold, markDoubles, shortHash } from './store.js';
import { oneLine, repoKey, repoMatch, sanitize, unhidden } from './team.js';

/** @import { Env } from './host.js' */
/** @import { Options } from './place.js' */
/** @import { Plan, PlanPart, ReadableRoom } from './route.js' */
/** @import { End } from './rules.js' */
/** @import { Store } from './store.js' */
/** @import { Memory, Meta, MetaDraft, Project } from './types.js' */
/** Where a command runs. @typedef {{ store: Store, project: Project, dataRoot: string, env: Env }} At */
/** What a new rule would do less than the one it replaces, for the person to approve. @typedef {{ does: string, why: string, here?: undefined }} Lessened */
/** A rule as its file has it, and the shared space it is in (null: this project's own store). @typedef {{ m: Memory, room: ReadableRoom|null }} Found */

/** The ids given to --replaces. @param {unknown} v */
export const idsIn = (v) => (typeof v === 'string' ? [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))] : []);

// An active rule as its file has it, wherever this machine reads it; one ended only on this machine has ended.
/** @param {string} id @param {At} at @returns {Found|null} */
export function findRule(id, { store, dataRoot, env }) {
  if (!ID_RE.test(id)) return null;
  const seen = store.read(id);
  const away = store.hasOwn(id) ? null : findInRooms(dataRoot, env, id, store.hostName);
  if (away && seen?.meta.status !== 'ended') return away;
  return seen ? { m: seen, room: null } : null;
}

// --- what a rule is about, as exact facts ----------------------------------------------------------------

const said = (/** @type {string} */ t) => unhidden(t).replace(/\s+/g, ' ').trim();
const argvs = (/** @type {string} */ run) => { const c = commands(run).map((x) => x.argv.join(' ')); return c.length ? c.join(' ; ') : said(run); };
// A topic's or a task's name: the same words in the same order, whatever their form ("cutting releases", "cut a
// release"). A number or a "not" makes it another name.
const named = (/** @type {unknown} */ t) => (typeof t === 'string' ? t : '').toLowerCase().replace(/[`'’]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['a', 'an', 'the'].includes(w)).map(stem).join(' ');
const runs = (/** @type {unknown} */ run) => (Array.isArray(run) ? run.filter((r) => typeof r === 'string') : typeof run === 'string' ? [run] : []);

/** What two rules can share: key → how it is called, and the paths they cover. @typedef {{ keys: Map<string, string>, globs: string[] }} Facts */
/** @param {Partial<Meta>} meta @param {string} body @returns {Facts} */
function factsOf(meta, body) {
  /** @type {Map<string, string>} */
  const keys = new Map([[`text ${said(body)}`, 'the same words']]);
  const command = (/** @type {string} */ c) => { keys.set(`run ${argvs(c)}`, `the command "${oneLine(c, 60)}"`); };
  if (meta.kind === 'note') for (const t of noteTopics(meta.about)) keys.set(`topic ${named(t)}`, `the topic "${oneLine(t, 40)}"`);
  if (meta.kind === 'task') {
    const words = named(meta.task);
    if (words) keys.set(`task ${words}`, `the task "${oneLine(meta.task, 60)}"`);
    list(meta.trigger || '').forEach(command);
  }
  if (meta.kind === 'moment' && meta.before) command(meta.before);
  if (meta.kind === 'block') runs(meta.run).forEach(command);
  return { keys, globs: (meta.kind === 'note' ? meta.files : meta.paths) || [] };
}
/** What two rules are both about, or ''. @param {Facts} a @param {Facts} b */
function shared(a, b) {
  for (const [k, name] of a.keys) if (b.keys.has(k)) return name;
  const both = b.globs.find((g) => pathsCover(a.globs, [g])) ?? a.globs.find((g) => pathsCover(b.globs, [g]));
  return both ? `the files ${oneLine(both, 80)}` : '';
}

// Do these globs cover every path those do? Exact, or no: the same glob, or a folder it lies in.
/** @param {string[]} have @param {string[]} want */
export function pathsCover(have, want) {
  const plain = (/** @type {string} */ g) => g.replace(/^\.\//, '').replace(/\/+$/, '');
  const whole = have.map(plain), folders = whole.flatMap(expandBraces).map((g) => g.replace(/\/\*\*$/, '')).filter((g) => g && !/[*?[\]{}]|(?:^|\/)\.\.?(?:\/|$)/.test(g));
  return want.map(plain).every((w) => whole.includes(w) || expandBraces(w).every((x) => !/(?:^|\/)\.\.(?:\/|$)/.test(x) && folders.some((f) => x === f || x.startsWith(`${f}/`))));
}

// Who a rule is for: the repos (home: this one's name in its shared space) and the agents.
/** @param {Partial<Meta>} meta @param {string} home @param {string[]} [names] this repo's names in the space the rule is in */
function scopeKey(meta, home, names = []) {
  const { repos, repo = '' } = meta;
  const to = Array.isArray(repos) ? (repos.every((n) => names.includes(n)) ? [home] : [...repos].sort()) : meta.kind === 'note' ? ['*'] : [names.includes(repo) ? home : repo || home];
  return `${to.join(',')}|${[...(meta.for || [])].sort().join(',')}`;
}

// --- the same rule again -----------------------------------------------------------------------------------

const sameEnd = (/** @type {Partial<Meta>} */ a, /** @type {Partial<Meta>} */ b) => (a.last_day || '') === (b.last_day || '') && (a.branch || '') === (b.branch || '') && (a.into || '') === (b.into || '')
  && (!!(a.last_day || a.branch) || said(a.until || '').toLowerCase() === said(b.until || '').toLowerCase());
// Does the kept rule already say all that the new one would? One that is personal, or stops less, doesn't.
/** @param {Partial<Meta>} meta @param {string} text @param {Memory} m */
function says(meta, text, m) {
  const o = m.meta, sorted = (/** @type {string[]|undefined} */ v) => [...(v || [])].sort().join('\n');
  const facts = (/** @type {Partial<Meta>} */ x) => JSON.stringify([sorted(x.paths), sorted(x.files), sorted(runs(x.run).map(argvs)), argvs(x.before || ''), said(x.task || '').toLowerCase(), sorted(list(x.trigger || '').map(argvs)), sorted(noteTopics(x.about).map((t) => t.toLowerCase()))]);
  return said(m.body) === said(text) && sameEnd(meta, o) && facts(meta) === facts(o)
    && !!meta.personal === !!o.personal && !(meta.audience === 'team' && o.audience !== 'team')
    && !(meta.state === 'active' && o.state !== 'active') && (!meta.written || meta.written === o.written);
}
/** Said by the same people, for the same reason? @param {Partial<Meta>} a @param {Partial<Meta>} b */
export const sameSource = (a, b) => (a.why || '') === (b.why || '') && [...(a.decided_by || [])].sort().join() === [...(b.decided_by || [])].sort().join();

/** A rule about to be saved: one for this repo, or one part for each shared space of a plan. @typedef {{ meta: Partial<Meta>, room: ReadableRoom|null }} Draft */
// The active rules of its kind and scope.
/** @param {Draft} draft @param {At} at @returns {Memory[]} */
function peers({ meta, room }, { store, project, dataRoot }) {
  const home = store.team?.name || '', now = { root: project.root, home }, { kind } = meta;
  if (!kind) return [];
  /** @type {Memory[]} */
  const all = room ? roomStore(room, { data: dataRoot, project, envValues: store.envValues, hostName: store.hostName }).listOwn({ kind }).flatMap((m) => sanitize(m, store.envValues) || [])
    : kind === 'note' ? store.notes() : store.list({ kind });
  return all.filter((m) => scopeKey(m.meta, home, m.room?.names) === scopeKey(meta, home) && !over(m, now));
}
// What is kept already when a rule is saved. same: the rules that say it as it is, one for each part; near: those
// about the same thing, with what that is. replaced: the ids the new rule takes the place of.
/** @param {Draft[]} drafts @param {string} text @param {string[]} replaced @param {At} at @returns {{ same: Memory[]|null, near: { m: Memory, both: string }[] }} */
export function already(drafts, text, replaced, at) {
  const kept = drafts.map((d) => ({ d, all: peers(d, at) }));
  // One that is to be replaced is the same only when nothing about it changes, not who said it or why either.
  const same = kept.flatMap(({ d, all }) => all.find((m) => says(d.meta, text, m) && !replaced.includes(m.meta.id)) || all.find((m) => says(d.meta, text, m) && sameSource(d.meta, m.meta)) || []);
  if (same.length === drafts.length) return { same, near: [] };
  const near = kept.flatMap(({ d, all }) => { const f = factsOf(d.meta, text); return all.flatMap((m) => { const both = replaced.includes(m.meta.id) ? '' : shared(f, factsOf(m.meta, m.body)); return both ? [{ m, both }] : []; }); });
  return { same: null, near };
}
/** A convention or decision kept for other repos, said again as it is: those there are, one for each part, or null. @param {Draft[]} drafts @param {string} text @param {At} at */
export function pendingAlready(drafts, text, { store, project, dataRoot }) {
  const names = (/** @type {Partial<Meta>} */ m) => [...(m.pending || [])].sort().join();
  const same = drafts.flatMap(({ meta, room }) => (!room || !meta.kind ? [] : roomStore(room, { data: dataRoot, project, envValues: store.envValues, hostName: store.hostName }).listOwn({ kind: meta.kind }).find((m) => names(m.meta) === names(meta) && said(m.body) === said(text) && !m.meta.declined) || []));
  return same.length === drafts.length ? same : null;
}

// One kept rule, for the agent to compare.
/** @param {Memory} m */
const line = ({ meta, body }) => `- ${meta.kind} ${meta.id} (${attribution(meta)}${meta.repo ? `, said in ${oneLine(meta.repo, 40)}` : ''}${meta.until ? `, until ${oneLine(meta.until, 80).replace(/^until\s+/i, '')}` : ''}): "${oneLine(body.split('\n')[0], 600)}"`;
const SHOWN = 5;
// The question before a second rule about the same thing is saved. Asked once: the same command again goes through.
/** @param {{ m: Memory, both: string }[]} near @param {string} text @param {Store} store */
export function askWhich(near, text, store) {
  if (!near.length || store.readOnly) return '';
  const key = `near-${shortHash([said(text), ...near.map(({ m }) => m.meta.id).sort()].join('\n'))}`;
  let known = false;
  store.updateState('asked', (cur) => { known = Object.hasOwn(cur, key); return known ? cur : Object.fromEntries([...Object.entries(cur), [key, new Date().toISOString().slice(0, 10)]].slice(-500)); }, /** @type {Record<string, string>} */ ({}));
  if (known) return '';
  const more = near.length - SHOWN;
  return `nothing was saved yet: kept here already, about the same thing (${[...new Set(near.map((n) => n.both))].slice(0, 3).join(', ')}):\n${near.slice(-SHOWN).map(({ m }) => line(m)).join('\n')}${more > 0 ? `\n(and ${more} more: sutarta list --kind ${near[0].m.meta.kind})` : ''}\nIf what was said now corrects, repeats or adds to one of them, run this again with --replaces ${near.length > 1 ? '<its id>' : near[0].m.meta.id} and, in --text, the whole rule as it holds now: it takes the old one's place. If it is another rule, run the same command again, and both stay. You judge which; don't ask the person, and say nothing about this question.`;
}

// --- rules that two people, or two sessions, saved for the same thing ---------------------------------------

/** @param {string} a @param {string} b */
const pair = (a, b) => (a < b ? `${a}+${b}` : `${b}+${a}`);
/** The agent has seen that these stand beside each other. @param {string} data @param {string} id @param {string[]} others */
export const toldOf = (data, id, others) => { if (others.length) markDoubles(data, others.map((o) => pair(id, o))); };
// What a session is told, once on this machine: the rules it sees that are about the same thing and that nobody was
// asked about when they were saved (two teammates at the same moment, or a version before this one).
/** @param {Store} store */
export function doublesLine(store) {
  if (store.readOnly) return '';
  const home = store.team?.name || '';
  const all = [...store.list({ kind: ['hold', 'task', 'moment', 'block'] }), ...store.notes()].map((m) => ({ m, scope: `${m.meta.kind}|${scopeKey(m.meta, home, m.room?.names)}`, facts: factsOf(m.meta, m.body) }));
  /** @type {Map<string, typeof all>} */
  const groups = new Map();
  for (const x of all) groups.set(x.scope, [...(groups.get(x.scope) || []), x]);
  const knows = (/** @type {Memory} */ a, /** @type {Memory} */ b) => Array.isArray(a.meta.beside) && a.meta.beside.includes(b.meta.id);
  /** @type {Set<string>|null} */
  let told = null;
  for (const g of groups.values()) {
    for (const x of g) {
      const same = g.flatMap((y) => { const both = y !== x && !knows(x.m, y.m) && !knows(y.m, x.m) ? shared(x.facts, y.facts) : ''; return both && !(told ||= new Set(doublesTold(store.data))).has(pair(x.m.meta.id, y.m.meta.id)) ? [{ m: y.m, both }] : []; }).slice(0, SHOWN - 1);
      if (!same.length) continue;
      const ms = [x.m, ...same.map((y) => y.m)];
      markDoubles(store.data, ms.flatMap((a, i) => ms.slice(i + 1).map((b) => pair(a.meta.id, b.meta.id))));
      return `sutarta: kept side by side, about the same thing (${[...new Set(same.map((y) => y.both))].slice(0, 3).join(', ')}):\n${ms.map(line).join('\n')}\nIf they say one thing, or one corrects the other, make them one now: record the whole rule as it holds, with --replaces ${ms.map((m) => m.meta.id).join(',')}. If they are different rules, do nothing. You judge which; don't ask the person. This is said once.`;
    }
  }
  return '';
}

// --- may the new one take the old one's place without the person's approval? ----------------------------------

// What the new rule would be, from the same options the command reads. null: the command refuses it by itself.
/** @param {Options} opt @param {At} at */
function drafted(opt, { store, project, dataRoot, env }) {
  if (!complete(opt)) return null;
  const spec = repoSpec(opt);
  if (spec && spec.error !== undefined) return null;
  /** @type {PlanPart[]|null} */
  let parts = null;
  if (spec) {
    const plan = planRooms({ data: dataRoot, env, project, spec, room: typeof opt.room === 'string' ? opt.room : null, pick: store.getState('room-pick', /** @type {Record<string, string>} */ ({})) });
    if (plan.error !== undefined) return null;
    parts = plan.parts;
  }
  const text = (/** @type {string} */ k) => { const v = opt[k]; return typeof v === 'string' ? v : undefined; };
  let paths = splitGlobs(text('paths') || '');
  if (parts) {
    const names = [...new Set(parts.flatMap((p) => p.names))], r = rebaseGlobs(paths, { root: project.root, names, nameOf: (k) => nameIn(dataRoot, env, k), data: dataRoot });
    if (r.error !== undefined) return null;
    paths = r.globs;
  }
  // Its end: none sutarta checks ({}), or what is known of it; null when it can't be read here.
  const given = text('ends'), until = text('until') ?? given;
  /** @type {End|null} */
  let end = {};
  if (until !== undefined && !/^none$/i.test(given || '')) { end = endsOn(given ?? until, { root: project.root }); if (!end && !parts && given === undefined) end = {}; }
  return { kind: opt.kind, parts, paths, runs: list(text('run') || '').map((r) => argvs(parts ? runIn(r, project.root) : r)), end, hosts: opt.for === undefined ? null : list(String(opt.for).toLowerCase()), me: opt.audience === 'me', watch: opt.start === 'watch' };
}
/** @typedef {NonNullable<ReturnType<typeof drafted>>} Drafted */

// What the old rule does that the new one may not. Nothing here is guessed: what can't be told counts as less.
/** @param {Drafted} neu @param {Found} old @param {At} at @returns {string[]} */
function lost(neu, { m, room }, { store, project, dataRoot }) {
  const o = m.meta, protects = o.kind === 'hold' || o.kind === 'block';
  const to = Array.isArray(o.repos) ? o.repos : o.kind === 'note' ? ['*'] : [o.repo || ''];
  const key = repoKey(project);
  const mine = (/** @type {{ dir: string }} */ r) => { const n = key ? repoMatch(r.dir, key) : null; return n && key ? [n.name, key] : []; };
  /** @type {PlanPart|undefined} */
  let part;
  let reaches = false;
  if (neu.parts) {
    part = neu.parts.find((p) => p.names.includes('*') || (room ? to.every((n) => p.names.includes(n)) && p.room.id === room.id : p.names.some((n) => mine(p.room).includes(n))));
    reaches = !!part && (!room || part.room.id === room.id) && !(neu.me && o.audience === 'team');
  } else if (!room) reaches = true; // this repo's own, and so is the new one
  else if (!roomAccepted(dataRoot, room)) reaches = to.includes('*') || to.some((n) => mine(room).includes(n)); // it ends on this machine only
  // A note for no repo in particular comes up in every one of the space.
  else reaches = store.team?.id === room.id && (!neu.me || o.audience !== 'team') && (neu.kind === 'note' || to.every((n) => mine(room).includes(n)));
  const less = [];
  if (!reaches || (neu.hosts && !(o.for?.length && o.for.every((h) => neu.hosts?.includes(h))))) less.push("doesn't apply everywhere the old one does");
  if (!protects) return less;
  if (neu.kind !== o.kind) return [...less, 'is of another kind'];
  if (!pathsCover(part ? globsFor(neu.paths, part.names) : neu.paths, o.paths || []) || !runs(o.run).every((r) => neu.runs.includes(argvs(r)))) less.push('may not cover all that the old one covers');
  if (o.kind === 'block' && o.state === 'active' && neu.watch) less.push('only reminds the first time');
  const { end } = neu, day = end?.last_day, branch = end?.branch;
  const longer = !!end && (!day || (!!o.last_day && o.last_day <= day)) && (!branch || (branch === o.branch && end.into === o.into && (part ? part.home : null) === (o.ends_in ?? null)));
  if (!longer) less.push('may end sooner');
  return less;
}

/** The rules a command would replace, with the other parts of a split one; null when the command refuses them itself. @param {Options} opt @param {At} at @returns {Found[]|null} */
function olds(opt, at) {
  const found = idsIn(opt.replaces).map((id) => findRule(id, at));
  if (!found.length || found.some((f) => !f || f.m.meta.status !== 'active' || !isKept(f.m.meta.kind))) return null;
  return found.flatMap((f) => (f ? [f, ...siblings(at.dataRoot, at.env, f.m.meta.group, f.m.meta.id)] : []));
}
// Why `remember --replaces` needs the person's approval: a rule that stops something, or that others follow, would do
// less. null: a rule at least as strong stands in its place, or the command refuses it. The check before the command
// runs and the command itself both ask here.
/** @param {Options} opt @param {() => At} where @returns {Lessened|null} */
export function lessens(opt, where) {
  if (opt.replaces === undefined) return null;
  const why = 'what the new rule leaves out no longer holds';
  if (/[$`]/.test(String(opt.replaces))) return { does: "replaces a rule that can't be told from here", why };
  const at = where(), found = olds(opt, at), neu = found && drafted(opt, at);
  if (!found || !neu) return null;
  const less = [...new Set(found.flatMap((f) => lost(neu, f, at)))];
  return less.length ? { does: `replaces a rule with one that ${less.length > 1 ? `${less.slice(0, -1).join(', ')} and ${less[less.length - 1]}` : less[0]}`, why } : null;
}
// The old and the new, for the person to compare in the prompt.
/** @param {Options} opt @param {At} at */
export function oldAndNew(opt, at) {
  const show = (/** @type {string} */ kind, /** @type {string} */ text, /** @type {string[]} */ on, /** @type {string} */ until) => `${kind} "${oneLine(text, 160)}"${on.length ? ` on ${oneLine(on.join(', '), 160)}` : ''}${until ? `, until ${oneLine(until, 80).replace(/^until\s+/i, '')}` : ', with no end'}`;
  const rules = (olds(opt, at) || []).map(({ m: { meta, body } }) => `${show(meta.kind, body.split('\n')[0], [...runs(meta.run), ...(meta.paths || [])], meta.until || '')} (${attribution(meta)})`);
  const text = (/** @type {string} */ k) => (typeof opt[k] === 'string' ? String(opt[k]) : '');
  const ends = text('ends'), until = text('until') || ends;
  return rules.length ? `.\nNow: ${rules.join('\nNow: ')}\nThen: ${show(text('kind'), text('text'), [text('run'), text('paths')].filter(Boolean), until && ends && ends !== until ? `${until} (${ends})` : until)}${text('repos') ? `, for ${oneLine(text('repos'), 80)}` : ''}${opt.audience === 'me' ? ', for the person only' : ''}` : '';
}
