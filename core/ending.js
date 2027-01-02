// @ts-check
// Which rules `sutarta end <id> …` ends, from where the session runs: each one of this repo, of a shared space, or of another
// repo the session reaches. The question to the person and the command both ask here, and the person's yes is good only
// for the rules they were shown (mark): in that place, with that text, and no others.
import fs from 'node:fs';
import path from 'node:path';
import { identify } from './project.js';
import { realish } from './repos.js';
import { nearby, roomAccepted, rooms, siblings } from './route.js';
import { ID_RE, openStore, readIdentity, shortHash } from './store.js';
import { inReach, oneLine, sanitize } from './team.js';
import { idsIn, shown } from './replace.js';
import { parse } from './frontmatter.js';
import { envFor } from './together.js';

/** @import { Host } from './host.js' */
/** @import { ReadableRoom } from './route.js' */
/** @import { Store } from './store.js' */
/** @import { Memory, Project } from './types.js' */
/**
 * A rule to end, and how. store: of the repo it ends in; room: the shared space it is ended in, when that isn't through the
 * store; repo, root: the other repo it is kept for, null for this one's and a space's; file: where it is kept;
 * was: as the file has it, when m is cleaned; parts: its other parts in shared spaces, which end with it.
 * @typedef {{ m: Memory, store: Store, room: ReadableRoom|null, repo: string|null, root: string|null, file: string, was?: Memory, parts?: { m: Memory, was: Memory, room: ReadableRoom }[] }} Ending
 */

const nameOf = (/** @type {Store} */ s) => s.team?.name || path.basename(s.project.root);

// The other repos: those near this one (nearby), and those a call of this session reached (session.js, noteReached). The
// person's own terminal knows nothing of the session: the command made for it names them (LOOK_IN), only to be looked in.
export const LOOK_IN = 'SUTARTA_LOOK_IN';
// A list in JSON: a folder's name may hold any sign that could stand between two.
/** @param {string|undefined} v @returns {string[]} */
const placesIn = (v) => { try { const l = JSON.parse(v || '[]'); return Array.isArray(l) ? l.filter((d) => typeof d === 'string' && d) : []; } catch { return []; } };
// Opened once: a long text may hold many ids.
/** @type {WeakMap<Store, Store[]>} */
const opened = new WeakMap();
/** @param {Store} store @param {Host} host @param {string|null} sid */
export function others(store, host, sid) {
  const had = opened.get(store);
  if (had) return had;
  const data = host.dataRoot || '', keys = new Set([store.project.key]);
  const out = [...nearby(store.project.root, data).map((n) => n.root), ...((sid && store.getSession(sid).reached) || []), ...(sid ? [] : placesIn(host.env[LOOK_IN]))].flatMap((dir) => {
    try {
      const project = readIdentity(data, dir) || identify(dir);
      if (keys.has(project.key)) return [];
      keys.add(project.key);
      return [openStore(project, { data, env: envFor(host, project).env, push: 'none', hostName: host.name })];
    } catch { return []; } // it can't be read: not looked in
  });
  opened.set(store, out);
  return out;
}

// It is there and holds no rule that can be read, by the measure of the store's list (parseFile).
const damaged = (/** @type {string} */ file) => {
  if (!fs.existsSync(file)) return false;
  try { const { meta } = parse(fs.readFileSync(file, 'utf8')); return typeof meta.kind !== 'string' || typeof meta.status !== 'string'; } catch { return true; }
};

/** Every rule with this id that can be reached, one per place it is kept in; bad: its files that can't be read; and the names of the places looked in. @param {string} id @param {{ store: Store, host: Host, sid?: string|null }} at @returns {{ all: Ending[], bad: string[], looked: string[] }} */
export function endings(id, { store, host, sid = null }) {
  const data = host.dataRoot || '', looked = [nameOf(store)];
  /** @type {Map<string, Ending>} */
  const found = new Map();
  /** @type {Set<string>} */
  const bad = new Set();
  if (!ID_RE.test(id)) return { all: [], bad: [], looked };
  const add = (/** @type {string} */ file, /** @type {Omit<Ending, 'file'>} */ e) => { const at = realish(file); if (!found.has(at)) found.set(at, { ...e, file }); };
  const broken = (/** @type {string} */ file) => damaged(file) && !!bad.add(realish(file));
  const look = (/** @type {Store} */ s, /** @type {{ repo: string|null, root: string|null }} */ whose) => {
    if (broken(s.memoryFile(id))) return;
    const m = s.read(id), dir = m && !s.hasOwn(id) ? s.roomOf(id)?.dir : null;
    if (m) add(dir ? path.join(dir, 'memories', `${id}.md`) : s.memoryFile(id), { m, store: s, room: null, ...whose });
  };
  look(store, { repo: null, root: null });
  for (const room of rooms(data, host.env)) {
    looked.push(`the shared space ${room.name}`);
    const file = path.join(room.dir, 'memories', `${id}.md`);
    if (broken(file)) continue;
    try {
      const was = parse(fs.readFileSync(file, 'utf8'));
      if (!inReach(was.meta, host.name)) continue;
      const m = sanitize(was, store.envValues);
      if (m) add(file, { m, was, store, room, repo: null, root: null }); else bad.add(realish(file));
    } catch { /* not in this one */ }
  }
  for (const s of others(store, host, sid)) {
    looked.push(nameOf(s));
    look(s, { repo: nameOf(s), root: s.project.root });
  }
  return { all: [...found.values()], bad: [...bad], looked };
}

/** The one rule this id ends, or why there is none: nothing is ended by a guess. @param {string} id @param {Parameters<typeof endings>[1]} at @returns {{ rule: Ending, no?: undefined } | { rule?: undefined, no: string }} */
export function toEnd(id, at) {
  if (!ID_RE.test(id)) return { no: `"${oneLine(id, 40)}" is no rule's id (sutarta list shows them).` };
  const { all, bad, looked } = endings(id, at), active = all.filter(({ m }) => m.meta.status === 'active');
  const cant = (/** @type {string} */ files) => ({ no: `the file of ${id} is damaged or closed, so it can't be marked as ended. The person can repair or delete it: ${files}.` });
  if (bad.length) return cant(bad.join(', ')); // also when another place has a sound one: which is meant isn't clear
  if (active.length > 1) {
    return { no: `${id} is in ${active.length} places, so it isn't clear which one is meant, and nothing was ended: ${active.map((e) => `${keptIn(e) || 'this repo'} (${e.file})`).join('; ')}. Tell the person: they can delete the file of the one that is over.` };
  }
  const rule = active[0] || all[0], { store } = at, listed = !rule && store.list().some((m) => m.meta.id === id);
  if (listed || (!rule && store.unread().includes(`${id}.md`))) return cant(path.join(store.memDir, `${id}.md`)); // its folder is closed
  if (rule) {
    // Those this machine may end; the others stay, and the command says so.
    const data = at.host.dataRoot || '';
    rule.parts = siblings(data, at.host.env, rule.m.meta.group, id).filter((p) => roomAccepted(data, p.room, rule.store.project.key)).map(({ room, m }) => ({ room, was: m, m: sanitize(m, store.envValues) || { meta: { ...m.meta, why: undefined, until: undefined }, body: "(a text that can't be shown)" } }));
  }
  return rule ? { rule } : { no: `no memory ${id}. Looked in ${looked.join(', ')}.` };
}
/** Where it is kept, for the person; '' for this repo's own. @param {Ending} e */
export const keptIn = ({ repo, root, room }) => (repo ? `the repo ${oneLine(repo, 80)} (${oneLine(root, 300)})` : room ? `the shared space ${oneLine(room.name, 80)}` : '');
/** A rule kept outside this repo, whole, and where: the person sees what they end. '' for this repo's own, when it is in one piece. @param {Ending} e */
export const endShown = (e) => (keptIn(e) || e.parts?.length ? `: ${shown(e.m, true)}${keptIn(e) ? `, kept in ${keptIn(e)}` : ''}${partsShown(e).map((p) => `; ${p}`).join('')}` : '');
// What else ends with it: a part's text may differ from the one that was named.
/** @param {Ending} e @param {Set<string>} [named] those with a line of their own */
const partsShown = (e, named) => (e.parts || []).filter((p) => !named?.has(p.m.meta.id)).map((p) => `also its other part ${p.m.meta.id}, kept in the shared space ${oneLine(p.room.name, 80)}: ${shown(p.m, true)}`);

// The most that is asked about at once: the person has to read each rule whole.
const MOST = 10, MOST_TEXT = 4000;
/** The ids an end names, each once. @param {string[]} pos what stands after `end` */
export const idsOf = (pos) => [...new Set(pos.flatMap(idsIn))];
/** The rules these ids end, all of them or none: a yes is for the list as it was shown. @param {string[]} ids @param {Parameters<typeof endings>[1]} at @returns {{ rules: Ending[], no?: undefined } | { rules?: undefined, no: string }} */
export function toEndAll(ids, at) {
  const rules = [];
  const none = (/** @type {string} */ why) => ({ no: ids.length > 1 ? `${why} None of the ${ids.length} rules was ended.` : why });
  for (const id of ids) {
    const { rule, no } = toEnd(id, at);
    if (!rule) return none(no || '');
    if (ids.length > 1 && rule.m.meta.status === 'ended') return none(`${id} ended on ${String(rule.m.meta.ended_at || '').slice(0, 10)} already: leave it out.`);
    const { room, m: { meta: { kind } } } = rule;
    if (ids.length > 1 && room && !roomAccepted(at.host.dataRoot || '', room, at.store.project.key)) return none(`${id} (${kind}) is kept in ${room.name}, which hasn't had the person's yes on this machine: leave it out, or ask them; on their yes: sutarta shared accept ${room.name}.`);
    rules.push(rule);
  }
  if (rules.length > MOST || (rules.length > 1 && listShown(rules).length > MOST_TEXT)) return none(`That is more than the person can read in one question (at most ${MOST} rules, and fewer long ones): end them in parts.`);
  return { rules };
}
// With several rules the command stands between the list and the answers, so it may not push the list away or hide it: no long
// text in it, no control character, no mark that turns the direction, no letter that looks like nothing, no pile of accents.
const MOST_COMMAND = 700, HIDES = /[\p{Cc}\p{Zl}\p{Zp}\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069\u115F\u1160\u2800\u3164\uFFA0\u{E0000}-\u{E0FFF}]|\p{M}{5}/u;
/** Why this command for several rules isn't put before the person; '' when it may be. @param {string[]} ids @param {string} command */
export function tooMuch(ids, command) {
  if (ids.length < 2) return '';
  const why = command.length > MOST_COMMAND ? `the command is ${command.length} characters long, and with several rules it is at most ${MOST_COMMAND}, so that the person still sees the list: give a short --why` : HIDES.test(command) ? 'there is a line break or a hidden character in the command: write --why in plain text on one line' : '';
  return why && `${why}. None of the ${ids.length} rules was ended.`;
}
// A rule's text can't look like more than its own line: breaks, control characters and marks that turn the direction are
// gone already (oneLine); this takes out letters that look like nothing, which could fill up a row, and piles of accents, which reach over other rows.
const inItsLine = (/** @type {string} */ s) => oneLine(s.replace(/[\u115F\u1160\u2800\u3164\uFFA0]/g, ' ').replace(/\p{Default_Ignorable_Code_Point}/gu, '').replace(/(\p{M}{4})\p{M}+/gu, '$1'), 1e5);
/** Several rules, each whole and in one line, and so is each part that ends with one. @param {Ending[]} rules */
export function listLines(rules) {
  const named = new Set(rules.map((e) => e.m.meta.id));
  return rules.flatMap((e, i) => [`${i + 1}. ${shown(e.m, true)}${keptIn(e) ? `, kept in ${keptIn(e)}` : ''}`, ...partsShown(e, named).map((p) => `${i + 1}. ${p}`)].map(inItsLine));
}
/** What ends, for the person: a rule of another place whole, several all whole, each on its own line. @param {Ending[]} rules */
export const listShown = (rules) => (rules.length > 1 ? `:\n${listLines(rules).join('\n')}\n` : rules[0] ? endShown(rules[0]) : '');
/** "ends a rule", or how many. @param {string} does @param {Ending[]|undefined} rules */
export const howMany = (does, rules) => (rules && rules.length > 1 ? `ends ${rules.length} rules` : does);
/** Where the person runs it: for one rule in its own repo; several from here, where the command names the repos it can't find by itself. @param {Ending[]} rules @param {Host} host @param {Project} project @param {string} here @returns {{ host: Host, folder: string }} */
export function endedFrom(rules, host, project, here) {
  if (rules.length === 1 && rules[0].root) return { host, folder: `in the folder ${rules[0].root}` };
  const near = new Set(rules.length > 1 ? nearby(project.root, host.dataRoot || '').map((n) => realish(n.root)) : []);
  const far = [...new Set(rules.length > 1 ? rules.flatMap((e) => (e.root && !near.has(realish(e.root)) ? [e.root] : [])) : [])];
  return { host: far.length ? { ...host, env: { ...host.env, [LOOK_IN]: JSON.stringify(far) } } : host, folder: here };
}

/** The rules the person is asked about, as they were shown them: their yes ends no other, and none once anything in one has changed. @param {Ending[]} [rules] */
export function mark(rules = []) {
  const each = rules.map((e) => shortHash(JSON.stringify([realish(e.file), (e.was || e.m).meta, (e.was || e.m).body, ...(e.parts || []).map((p) => [p.room.dir, p.was.meta, p.was.body])]), 32));
  return each.length > 1 ? shortHash(each.join(' '), 32) : each[0] || '';
}
