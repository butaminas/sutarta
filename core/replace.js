// @ts-check
// One rule for one thing. Saying the same again keeps the one there is; a correction takes the old rule's place in
// one step (--replaces); and rules about the same exact thing are shown to the agent, which judges whether they
// are one. Code compares only what it can know exactly (a topic, a path, a command, a task's name, an end), never
// the wording. What a new rule may take the place of without the person's approval is decided here too.
import { spellingAt } from './disk.js';
import { complete, isKept, list } from './args.js';
import { butClasses, expandBraces, splitGlobs } from './glob.js';
import { attribution } from './render.js';
import { findInRooms, globsFor, nameIn, planRooms, rebaseGlobs, repoSpec, roomAccepted, roomStore, runIn, siblings } from './route.js';
import { canonical, endGiven, endsInGit, noteTopics, over, stem } from './rules.js';
import { commands, spelled } from './shell.js';
import { fromHere } from './within.js';
import { ID_RE, doublesTold, markDoubles, shortHash } from './store.js';
import { TEXT_MAX, oneLine, repoKey, repoMatch, sanitize, unhidden } from './team.js';
import { resolveWhen } from './place.js';

/** @import { Spelling } from './disk.js' */
/** @import { Env } from './host.js' */
/** @import { KeptKind } from './args.js' */
/** @import { Options } from './place.js' */
/** @import { Plan, PlanPart, ReadableRoom } from './route.js' */
/** @import { End } from './rules.js' */
/** @import { Store } from './store.js' */
/** @import { Memory, Meta, MetaDraft, Project } from './types.js' */
/** Where a command runs. @typedef {{ store: Store, project: Project, dataRoot: string, env: Env }} At */
/** What a new rule would do less than the one it replaces, for the person to approve. @typedef {{ does: string, why: string, here?: undefined }} Lessened */
/** A rule as its file has it, and the shared space it is in (null: this project's own store). part: the other part of a split one. @typedef {{ m: Memory, room: ReadableRoom|null, part?: boolean }} Found */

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
// A topic's or a task's name: the same words in the same order, whatever their form ("cutting releases", "cut a
// release"). A number or a "not" makes it another name.
const named = (/** @type {unknown} */ t) => (typeof t === 'string' ? t : '').toLowerCase().replace(/[`'’]/g, '').split(/[^\p{L}\p{N}]+/u).filter((w) => w && !['a', 'an', 'the'].includes(w)).map(stem).join(' ');
const runs = (/** @type {unknown} */ run) => (Array.isArray(run) ? run.filter((r) => typeof r === 'string') : typeof run === 'string' ? [run] : []);

// The paths some globs cover, as far as that is exact: each glob as it is written, and every folder one names whole.
const plainGlob = (/** @type {string} */ g) => g.replace(/^\.\//, '').replace(/\/+$/, '');
// as: two spellings that the disk takes for one count as one (./disk.js).
/** @param {string[]} globs @param {Spelling} as */
const covering = (globs, as) => { const whole = globs.map((g) => butClasses(plainGlob(g), as)); return { whole: new Set(whole), folders: new Set(whole.flatMap(expandBraces).map((g) => g.replace(/\/\*\*$/, '')).filter((g) => g && !/[*?{}]|(?:^|\/)\.\.?(?:\/|$)/.test(g))) }; };
// A glob to look for in them: as it is written, and for each path it stands for, the folders it lies in and itself.
/** @param {string} g @param {Spelling} as */
const lookedFor = (g, as) => { const whole = butClasses(plainGlob(g), as), all = expandBraces(whole); return { g, whole, under: all.some((x) => /(?:^|\/)\.\.(?:\/|$)/.test(x)) ? [] : all.map((x) => x.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'))) }; };
/** @param {ReturnType<typeof covering>} have @param {ReturnType<typeof lookedFor>} want */
const covers = (have, want) => have.whole.has(want.whole) || (want.under.length > 0 && want.under.every((ways) => ways.some((f) => have.folders.has(f))));
/** Do these globs cover every path those do? Exact, or no: the same glob, or a folder it lies in. @param {string[]} have @param {string[]} want @param {Spelling} [as] */
export const pathsCover = (have, want, as = (x) => x) => { const h = covering(have, as); return want.every((w) => covers(h, lookedFor(w, as))); };

/** What two rules can share: key → how it is called, and the paths they cover. @typedef {{ keys: Map<string, string>, have: ReturnType<typeof covering>, want: ReturnType<typeof lookedFor>[] }} Facts */
/** @param {Partial<Meta>} meta @param {string} body @param {Spelling} as @returns {Facts} */
function factsOf(meta, body, as) {
  /** @type {Map<string, string>} */
  const keys = new Map([[`text ${said(body)}`, 'the same words']]);
  const command = (/** @type {string} */ c) => { keys.set(`run ${spelled(c)}`, `the command "${oneLine(c, 60)}"`); };
  if (meta.kind === 'note') for (const t of noteTopics(meta.about)) keys.set(`topic ${named(t)}`, `the topic "${oneLine(t, 40)}"`);
  if (meta.kind === 'task') {
    const words = named(meta.task);
    if (words) keys.set(`task ${words}`, `the task "${oneLine(meta.task, 60)}"`);
    list(meta.trigger || '').forEach(command);
  }
  if (meta.kind === 'moment' && meta.before) command(meta.before);
  if (meta.kind === 'block') runs(meta.run).forEach(command);
  const globs = (meta.kind === 'note' ? meta.files : meta.paths) || [];
  return { keys, have: covering(globs, as), want: globs.map((g) => lookedFor(g, as)) };
}
/** What two rules are both about, or ''. @param {Facts} a @param {Facts} b */
function shared(a, b) {
  for (const [k, name] of a.keys) if (b.keys.has(k)) return name;
  const both = b.want.find((w) => covers(a.have, w)) || a.want.find((w) => covers(b.have, w));
  return both ? `the files ${oneLine(both.g, 80)}` : '';
}

// Who a rule is for: the repos (home: this one's name in its shared space) and the agents.
/** @param {Partial<Meta>} meta @param {string} home @param {string[]} [names] this repo's names in the space the rule is in */
function scopeKey(meta, home, names = []) {
  const { repos, repo = '' } = meta;
  const to = Array.isArray(repos) ? (repos.every((n) => names.includes(n)) ? [home] : [...repos].sort()) : meta.kind === 'note' ? ['*'] : [names.includes(repo) ? home : repo || home];
  return `${to.join(',')}|${[...(meta.for || [])].sort().join(',')}`;
}

// --- the same rule again -----------------------------------------------------------------------------------

const sameEnd = (/** @type {Partial<Meta>} */ a, /** @type {Partial<Meta>} */ b) => (a.last_day || '') === (b.last_day || '') && (a.branch || '') === (b.branch || '') && (a.into || '') === (b.into || '') && (a.tag || '') === (b.tag || '')
  && (!!(a.last_day || endsInGit(a)) || said(a.until || '').toLowerCase() === said(b.until || '').toLowerCase());
// Does the kept rule already say all that the new one would? One that is personal, or stops less, doesn't.
/** @param {Partial<Meta>} meta @param {string} text @param {Memory} m */
function says(meta, text, m) {
  const o = m.meta, sorted = (/** @type {string[]|undefined} */ v) => [...(v || [])].sort().join('\n');
  const facts = (/** @type {Partial<Meta>} */ x) => JSON.stringify([sorted(x.paths), sorted(x.files), sorted(runs(x.run).map(spelled)), spelled(x.before), said(x.task || '').toLowerCase(), sorted(list(x.trigger || '').map(spelled)), sorted(noteTopics(x.about).map((t) => t.toLowerCase()))]);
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
// What is kept already when a rule is saved. same: the rules that say it as it is, one for each part; twins: all that
// do; near: those about the same thing, with what that is. replaced: the ids the new rule takes the place of.
/** @param {Draft[]} drafts @param {string} text @param {string[]} replaced @param {At} at @returns {{ same: Memory[]|null, twins: Memory[], near: { m: Memory, both: string }[] }} */
export function already(drafts, text, replaced, at) {
  const kept = drafts.map((d) => ({ d, all: peers(d, at) }));
  const each = kept.map(({ d, all }) => all.filter((m) => says(d.meta, text, m)));
  const same = each.every((ms) => ms.length) ? each.map((ms) => ms[0]) : null;
  const twins = [...new Map(each.flat().map((m) => [m.meta.id, m])).values()];
  const as = spellingAt(at.project.root);
  const near = kept.flatMap(({ d, all }) => { const f = factsOf(d.meta, text, as); return all.flatMap((m) => { const both = replaced.includes(m.meta.id) ? '' : shared(f, factsOf(m.meta, m.body, as)); return both ? [{ m, both }] : []; }); });
  return { same, twins, near };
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
/** Is this the first time a question of this sort is put about these? It then counts as put. @param {Store} store @param {string} sort a short word: a longer one makes the kept key look like a secret @param {string[]} about */
export function asksOnce(store, sort, about) {
  if (store.readOnly) return false;
  const key = `${sort}-${shortHash(about.map(said).join('\n'))}`;
  let known = false;
  store.updateState('asked', (cur) => { known = Object.hasOwn(cur, key); return known ? cur : Object.fromEntries([...Object.entries(cur), [key, new Date().toISOString().slice(0, 10)]].slice(-500)); }, /** @type {Record<string, string>} */ ({}));
  return !known;
}
// The question before a second rule about the same thing is saved. Asked once: the same command again goes through.
/** @param {{ m: Memory, both: string }[]} near @param {string} text @param {Store} store */
export function askWhich(near, text, store) {
  if (!near.length || !asksOnce(store, 'near', [text, ...near.map(({ m }) => m.meta.id).sort()])) return '';
  const more = near.length - SHOWN;
  return `nothing was saved yet: kept here already, about the same thing (${[...new Set(near.map((n) => n.both))].slice(0, 3).join(', ')}):\n${near.slice(-SHOWN).map(({ m }) => line(m)).join('\n')}${more > 0 ? `\n(and ${more} more: sutarta list --kind ${near[0].m.meta.kind})` : ''}\nIf what was said now corrects, repeats or adds to one of them, run this again with --replaces ${near.length > 1 ? '<its id>' : near[0].m.meta.id} and, in --text, the whole rule as it holds now: it takes the old one's place. If it is another rule, run the same command again, and both stay. You judge which; don't ask the person, and say nothing about this question.`;
}

// --- rules that two people, or two sessions, saved for the same thing ---------------------------------------

// Which of these rules are about the same thing as one of them, without comparing each with each.
/** @template {{ facts: Facts }} T @param {T[]} all @returns {(x: T) => T[]} */
function finder(all) {
  const has = (/** @type {Facts} */ { keys, want }) => [...keys.keys(), ...want.flatMap((w) => [`glob ${w.whole}`, ...w.under.flat().map((f) => `in ${f}`)])];
  const seeks = (/** @type {Facts} */ { keys, have }) => [...keys.keys(), ...[...have.whole].map((g) => `glob ${g}`), ...[...have.folders].map((f) => `in ${f}`)];
  const by = (/** @type {(f: Facts) => string[]} */ tokens) => {
    /** @type {Map<string, T[]>} */
    const m = new Map();
    for (const x of all) for (const t of new Set(tokens(x.facts))) { const l = m.get(t); if (l) l.push(x); else m.set(t, [x]); }
    return m;
  };
  const holders = by(has), seekers = by(seeks);
  return (x) => [...new Set([...seeks(x.facts).flatMap((t) => holders.get(t) || []), ...has(x.facts).flatMap((t) => seekers.get(t) || [])])].filter((y) => y !== x);
}
/** @typedef {{ m: Memory, scope: string, facts: Facts }} Seen */
// The rules this session sees that are about the same thing as another one, and not told of yet: each with those.
/** @param {Store} store */
function* doubles(store) {
  const home = store.team?.name || '', as = spellingAt(store.project.root);
  const all = [...store.list({ kind: ['hold', 'task', 'moment', 'block'] }), ...store.notes()].map((m) => ({ m, scope: `${m.meta.kind}|${scopeKey(m.meta, home, m.room?.names)}`, facts: factsOf(m.meta, m.body, as) }));
  /** @type {Map<string, Seen[]>} */
  const groups = new Map();
  for (const x of all) { const g = groups.get(x.scope); if (g) g.push(x); else groups.set(x.scope, [x]); }
  const knows = (/** @type {Memory} */ a, /** @type {Memory} */ b) => Array.isArray(a.meta.beside) && a.meta.beside.includes(b.meta.id);
  const told = new Set(doublesTold(store.data));
  for (const g of groups.values()) {
    if (g.length < 2) continue;
    const near = finder(g);
    const alike = (/** @type {Seen} */ x) => near(x).flatMap((y) => { const both = knows(x.m, y.m) || knows(y.m, x.m) ? '' : shared(x.facts, y.facts); return both ? [{ y, both }] : []; });
    const pair = (/** @type {Seen} */ x, /** @type {Seen} */ y) => [x.m.meta.id, y.m.meta.id].sort().join('+');
    const untold = (/** @type {Seen} */ x) => (told.has(x.m.meta.id) ? [] : alike(x).filter(({ y }) => !told.has(pair(x, y))));
    for (const x of g) { const same = untold(x); if (same.length) yield { x, same, told, pair, untold }; }
  }
}
/** The ids of all of them. @param {Store} store @returns {Set<string>} */
export const doubleIds = (store) => new Set([...doubles(store)].flatMap(({ x, same }) => [x, ...same.map(({ y }) => y)]).map(({ m }) => String(m.meta.id)));
// What a session is told, once on this machine: the rules it sees that are about the same thing and that nobody was
// asked about when they were saved (two teammates at the same moment, or a version before this one). A rule counts as
// told once all that are about the same thing were named with it; until then, the pairs that were (a+b). One that comes
// later brings them up again.
/** @param {Store} store */
export function doublesLine(store) {
  if (store.readOnly) return '';
  for (const { x, same, told, pair, untold } of doubles(store)) {
    const named = new Set([x, ...same.map(({ y }) => y)]);
    markDoubles(store.data, [x.m.meta.id, ...same.flatMap(({ y }) => (told.has(y.m.meta.id) ? [] : untold(y).every((z) => named.has(z.y)) ? y.m.meta.id : pair(x, y)))]);
    const ms = [...named].slice(0, SHOWN).map((y) => y.m), more = named.size - ms.length;
    return `sutarta: kept side by side, about the same thing (${[...new Set(same.map((y) => y.both))].slice(0, 3).join(', ')}):\n${ms.map(line).join('\n')}${more ? `\n(and ${more} more: sutarta list --kind ${x.m.meta.kind})` : ''}\nIf some of them say one thing, or one corrects another, make those one now: record the whole rule as it holds, with --replaces and their ids, separated by commas. If they are different rules, do nothing. You judge which; don't ask the person. This is said once.`;
  }
  return '';
}

// --- may the new one take the old one's place without the person's approval? ----------------------------------

// What the new rule would be, from the same options the command reads. null: the command refuses it by itself.
/** @param {Options} opt @param {At} at */
export function drafted(opt, { store, project, dataRoot, env }) {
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
  let paths = splitGlobs(text(opt.kind === 'note' ? 'files' : 'paths') || '');
  if (opt.kind !== 'note') {
    const from = fromHere(paths, { root: project.root, names: store.team?.names, far: !!parts });
    if (from.no) return null;
    paths = from.globs;
  }
  if (parts) {
    const names = [...new Set(parts.flatMap((p) => p.names))], r = rebaseGlobs(paths, { root: project.root, names, nameOf: (k) => nameIn(dataRoot, env, k), data: dataRoot });
    if (r.error !== undefined) return null;
    paths = r.globs;
  }
  // Its end: none sutarta checks ({}), or what is known of it; null when it can't be read here.
  const given = text('ends'), until = text('until') ?? given;
  /** @type {End|null} */
  let end = {};
  if (until !== undefined && !/^none$/i.test(given || '')) { end = endGiven({ until, ends: given, said: resolveWhen(text('when') ?? 'today') || undefined }, { root: project.root }); if (!end && !parts && given === undefined) end = {}; }
  return { kind: opt.kind, parts, paths, run: text('run') || '', before: text('before') || '', task: text('task') || '', trigger: text('trigger') || '', about: text('about') || '', text: text('text') || '', runs: list(text('run') || '').map((r) => spelled(parts ? runIn(r, project.root) : r)), end, hosts: opt.for === undefined ? null : list(String(opt.for).toLowerCase()), me: opt.audience === 'me', watch: opt.start === 'watch' };
}
/** @typedef {NonNullable<ReturnType<typeof drafted>>} Drafted */

// A command by what a rule compares of it: its first simple command, in the form two spellings share.
const lead = (/** @type {string|undefined} */ c) => canonical(commands(c || '')[0]?.argv || []);
// Does a rule that comes up before the one also come up before the other? The same command, or the start of it.
/** @param {string|undefined} neu @param {string|undefined} old */
const comesBefore = (neu, old) => { const a = lead(neu), b = lead(old); return a.length > 0 && a.every((w, i) => w === b[i]); };
const COVER = 'may not cover all that the old one covers';
// The text of a task rule or a note is all there is of it, so other words are another rule: the person sees both. What a
// hold, a block or a moment rule stops doesn't depend on its text.
/** @param {Drafted} neu @param {string} body */
const otherWords = (neu, body) => (said(neu.text).toLowerCase() === said(body).toLowerCase() ? [] : ['says something else']);
// What a new rule of the same kind does less than the old one, its end and its reach aside. One entry for every kind:
// a kind without one can't be compared, so it is asked about.
/** @type {Record<KeptKind, (neu: Drafted, o: Meta, paths: string[], body: string, as: Spelling) => string[]>} */
const LESS = {
  hold: (neu, o, paths, _, as) => (pathsCover(paths, o.paths || [], as) ? [] : [COVER]),
  block: (neu, o, paths, _, as) => [
    ...(pathsCover(paths, o.paths || [], as) && runs(o.run).every((r) => neu.runs.includes(spelled(r))) ? [] : [COVER]),
    ...(o.state === 'active' && neu.watch ? ['only reminds the first time'] : [])],
  moment: (neu, o) => [...(comesBefore(neu.before, o.before) ? [] : [COVER]), ...(spelled(neu.run) === spelled(o.run) ? [] : ['may not have the same command run first'])],
  task: (neu, o, _, body) => {
    const has = new Set(list(neu.trigger).map((t) => JSON.stringify(lead(t))));
    return [...(named(neu.task) && named(neu.task) === named(o.task) && list(o.trigger || '').every((t) => has.has(JSON.stringify(lead(t)))) ? [] : [COVER]), ...otherWords(neu, body)];
  },
  note: (neu, o, paths, body, as) => {
    const has = new Set(noteTopics(neu.about).map(named));
    return [...(noteTopics(o.about).every((t) => has.has(named(t))) && pathsCover(paths, o.files || [], as) ? [] : [COVER]), ...otherWords(neu, body)];
  },
};

// What the old rule does that the new one may not, for a rule of any kind: ending one always needs the person, so
// taking its place does too, unless nothing is lost. Nothing here is guessed: what can't be told counts as less.
/** @param {Drafted} neu @param {Found} old @param {At} at @returns {string[]} */
function lost(neu, { m, room }, { store, project, dataRoot }) {
  const o = m.meta;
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
  else if (!roomAccepted(dataRoot, room, project.key)) reaches = to.includes('*') || to.some((n) => mine(room).includes(n)); // it ends on this machine only
  // A note for no repo in particular comes up in every one of the space.
  else reaches = store.team?.id === room.id && (!neu.me || o.audience !== 'team') && (neu.kind === 'note' || to.every((n) => mine(room).includes(n)));
  const less = [];
  if (!reaches || (neu.hosts && !(o.for?.length && o.for.every((h) => neu.hosts?.includes(h))))) less.push("doesn't apply everywhere the old one does");
  if (neu.kind !== o.kind) return [...less, 'is of another kind'];
  const compare = Object.hasOwn(LESS, o.kind) ? LESS[/** @type {KeptKind} */ (o.kind)] : () => ["is of a kind that can't be compared"];
  // A rule in a shared space also holds on other people's disks, which may tell apart what this one doesn't.
  less.push(...compare(neu, o, part ? globsFor(neu.paths, part.names) : neu.paths, m.body, room ? (x) => x : spellingAt(project.root)));
  // Where its branch is: a note for the whole space says so too.
  const endsIn = (part ? part.home : neu.kind === 'note' ? store.team?.name : null) ?? null;
  const { end } = neu, day = end?.last_day, { branch, tag } = end || {}, there = endsIn === (o.ends_in ?? null);
  const longer = !!end && (!day || (!!o.last_day && o.last_day <= day)) && (!branch || (branch === o.branch && end.into === o.into && there)) && (!tag || (tag === o.tag && there));
  if (!longer) less.push('may end sooner');
  return less;
}

/** The rules a command would replace, with the other parts of a split one; null when the command refuses them itself. @param {Options} opt @param {At} at @returns {Found[]|null} */
function olds(opt, at) {
  const found = idsIn(opt.replaces).map((id) => findRule(id, at));
  if (!found.length || found.some((f) => !f || f.m.meta.status !== 'active' || !isKept(f.m.meta.kind))) return null;
  return found.flatMap((f) => (f ? [f, ...siblings(at.dataRoot, at.env, f.m.meta.group, f.m.meta.id).map((x) => ({ ...x, part: true }))] : []));
}
// Why `remember --replaces` needs the person's approval: the rule there is would do less, whatever its kind. null: a rule at least as strong stands in its place, or the command refuses it. The check before the command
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
// Does the new rule say it in other words that nobody is asked about? Then the person hears what it says now.
/** @param {unknown} kind @param {string} text @param {Memory[]} replaced */
export const reworded = (kind, text, replaced) => kind !== 'task' && kind !== 'note' && replaced.some((m) => said(m.body) !== said(text));

/** Would everything this rule stops or says still hold with that older one back in force? In doubt not, and never for a block. @param {Found} neu @param {Memory} old @param {At} at */
export function stillCovered(neu, { meta: o, body }, at) {
  if (neu.m.meta.kind === 'block') return false;
  const back = { kind: o.kind, parts: null, paths: o.paths || o.files || [], run: '', before: o.before || '', task: o.task || '', trigger: list2(o.trigger), about: list2(o.about), text: body, runs: runs(o.run).map(spelled), watch: false, me: o.audience !== 'team', hosts: o.for?.length ? o.for : null, end: { branch: o.branch, into: o.into, tag: o.tag, last_day: o.last_day } };
  return !lost(/** @type {Drafted} */ (/** @type {unknown} */ ({ ...back, run: runs(o.run)[0] || '' })), neu, at).length;
}
const list2 = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.join(', ') : String(v || ''));

// What a rule is about, for the person: its options as they are written. whole: nothing of it is cut.
/** @param {(k: string) => string} of @param {string} kind @param {boolean} [whole] */
function about(of, kind, whole) {
  const max = (/** @type {number} */ n) => (whole ? Infinity : n);
  const both = (/** @type {string[]} */ ...ks) => oneLine(ks.map(of).filter(Boolean).join(', '), max(160));
  const what = kind === 'moment' ? `: ${oneLine(of('run'), max(160))} before ${oneLine(of('before'), max(80))}` : kind === 'task' ? ` for ${both('task', 'trigger')}` : kind === 'note' ? ` about ${both('about', 'files')}` : both('run', 'paths');
  return what && /^[ :]/.test(what) ? what : what ? ` on ${what}` : '';
}
// A branch, tag, day or repo in a shared rule is as a teammate's file has it: on one line, and no more than one name (none has a space).
const nameOnly = (/** @type {unknown} */ v) => oneLine(v, 250).replace(/ .*/, '…');
/** When a rule ends, for the person: in their words, and what sutarta checks beside them. A branch or tag is always said, as its name may be a word like any other. '' without an end. @param {string|null|undefined} until @param {(End & { ends_in?: string|null })|null} [end] @param {number} [max] */
export function endSaid(until, end, max = 80) {
  const [branch, into, tag, day, repo] = [end?.branch, end?.into, end?.tag, end?.last_day, end?.ends_in].map(nameOnly), words = oneLine(until, max).replace(/^until\s+/i, '');
  const once = [branch && `${branch} is merged${into ? ` into ${into}` : ''}`, tag && `the tag ${tag} is there`].filter(Boolean).join(' or '), only = words.replace(/^(?:the )?end of /i, '') === day; // the words are the day, no more
  const parts = [words && `until ${words}`, once && `ends once ${once}${repo ? ` in ${repo}` : ''}`, day && !only && `at the latest ${day}`].filter(Boolean);
  return parts.length ? `, ${parts.join(', ')}` : '';
}
/** @param {string} kind @param {string} text @param {(k: string) => string} of @param {string} until @param {End|null} [end] @param {boolean} [whole] */
const show = (kind, text, of, until, end, whole) => `${oneLine(kind, 20)} "${oneLine(text, whole ? TEXT_MAX : kind === 'task' || kind === 'note' ? 600 : 160)}"${about(of, kind, whole)}${endSaid(until, end, whole ? TEXT_MAX : 80) || ', with no end'}`;
// What a field of a kept rule holds, as a teammate's file has it: each item on one line and cut, and of a long list the first ones, with how many more there are.
/** @param {unknown} v */
function held(v) {
  if (!Array.isArray(v)) return typeof v === 'string' ? oneLine(v, TEXT_MAX) : '';
  const all = v.map((x) => oneLine(x, 250));
  let n = 0;
  for (let size = 0; n < all.length && n < 100 && (size += all[n].length + 2) <= 6000;) n++;
  return `${all.slice(0, n).join(', ')}${n < all.length ? ` and ${all.length - n} more` : ''}`;
}
/** A kept rule, with what it covers, its end and who said it. @param {Memory} m @param {boolean} [whole] */
export const shown = ({ meta, body }, whole) => `${show(meta.kind, body, (k) => held(/** @type {Record<string, unknown>} */ ({ ...meta })[k]), meta.until || '', meta, whole)} (${attribution(meta)})`;
/** The old rules as their files have them: the person's yes is for these, and none once one has changed. @param {Options} opt @param {() => At} where */
export function oldMark(opt, where) {
  const found = opt.replaces === undefined ? null : olds(opt, where());
  return found ? shortHash(JSON.stringify(found.map(({ m, room }) => [room?.dir || '', m.meta, m.body])), 32) : '';
}
// The old and the new, for the person to compare in the prompt.
/** @param {Options} opt @param {At} at */
export function oldAndNew(opt, at) {
  const rules = (olds(opt, at) || []).map(({ m, room, part }) => `${shown(at.store.clean(m))}${part && room ? `, its other part, kept in the shared space ${oneLine(room.name, 80)}` : ''}`);
  const text = (/** @type {string} */ k) => (typeof opt[k] === 'string' ? String(opt[k]) : '');
  const ends = text('ends'), until = text('until') || ends, neu = drafted(opt, at), end = neu?.end && { ...neu.end, ends_in: neu.parts?.[0]?.home };
  return rules.length ? `.\nNow: ${rules.join('\nNow: ')}\nThen: ${show(text('kind'), text('text'), text, !end && until && ends && ends !== until ? `${until} (${ends})` : until, end)}${text('repos') ? `, for ${oneLine(text('repos'), 80)}` : ''}${opt.audience === 'me' ? ', for the person only' : ''}${text('for') ? `, for ${oneLine(text('for'), 40)} only` : ''}` : '';
}
