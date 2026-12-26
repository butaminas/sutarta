// @ts-check
// Which rule `sutarta end <id>` ends, from where the session runs: one of this repo, of a shared space, or of another
// repo the session reaches. The question to the person and the command both ask here, and the person's yes is good only
// for the rule they were shown (mark): in that place, with that text.
import fs from 'node:fs';
import path from 'node:path';
import { identify } from './project.js';
import { realish } from './repos.js';
import { nearby, rooms } from './route.js';
import { ID_RE, openStore, readIdentity, shortHash } from './store.js';
import { TEXT_MAX, inReach, oneLine } from './team.js';
import { shown } from './replace.js';
import { parse } from './frontmatter.js';
import { envFor } from './together.js';

/** @import { Host } from './host.js' */
/** @import { ReadableRoom } from './route.js' */
/** @import { Store } from './store.js' */
/** @import { Memory } from './types.js' */
/**
 * A rule to end, and how. store: of the repo it ends in; room: the shared space it is ended in, when that isn't through the
 * store; repo, root: the other repo it is kept for, null for this one's and a space's; file: where it is kept.
 * @typedef {{ m: Memory, store: Store, room: ReadableRoom|null, repo: string|null, root: string|null, file: string }} Ending
 */

const nameOf = (/** @type {Store} */ s) => s.team?.name || path.basename(s.project.root);

// The other repos: those near this one (nearby), and those a call of this session reached (session.js, noteReached).
// Opened once: a long text may hold many ids.
/** @type {WeakMap<Store, Store[]>} */
const opened = new WeakMap();
/** @param {Store} store @param {Host} host @param {string|null} sid */
function others(store, host, sid) {
  const had = opened.get(store);
  if (had) return had;
  const data = host.dataRoot || '', keys = new Set([store.project.key]);
  const out = [...nearby(store.project.root, data).map((n) => n.root), ...((sid && store.getSession(sid).reached) || [])].flatMap((dir) => {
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
    try { const m = parse(fs.readFileSync(file, 'utf8')); if (inReach(m.meta, host.name)) add(file, { m, store, room, repo: null, root: null }); } catch { /* not in this one */ }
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
  return rule ? { rule } : { no: `no memory ${id}. Looked in ${looked.join(', ')}.` };
}
/** Where it is kept, for the person; '' for this repo's own. @param {Ending} e */
export const keptIn = ({ repo, root, room }) => (repo ? `the repo ${repo} (${root})` : room ? `the shared space ${room.name}` : '');
/** A rule kept outside this repo, whole, and where: the person sees what they end. '' for this repo's own. @param {Ending} e */
export const endShown = (e) => (keptIn(e) ? `: ${shown(e.m, TEXT_MAX)}, kept in ${keptIn(e)}` : '');

/** The rule the person is asked about, as they were shown it: their yes ends no other, and not this one once it has changed. @param {Ending|undefined} e */
export function mark(e) {
  if (!e) return '';
  const { kind, paths, run, before, task, until } = e.m.meta;
  return shortHash(JSON.stringify([realish(e.file), kind, e.m.body, paths, run, before, task, until]), 32);
}
