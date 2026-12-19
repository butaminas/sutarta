// @ts-check
import { provenanceLines } from './lines.js';
import { normLine } from './text.js';
import { appliesIn, unhidden } from './team.js';

/** @import { Memory, Meta } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */

// --- rules kept in a shared space ----------------------------------------------------------------------
// A decision or convention for several repos (sutarta place --repos) is one memory in the shared space.
// It is in force in the repos it names, and sutarta gives it to the agent there itself: nothing is
// written into their instruction files. An entry an earlier version left `pending` (to be placed by each
// repo) is in force the same way. A checkout that declined it, or has it in its files, isn't given it.

/** @param {Meta} meta @param {string[]} names */
const covers = (meta, names) => (Array.isArray(meta.pending) ? meta.pending.includes('*') || meta.pending.some((n) => names.includes(n))
  : Array.isArray(meta.repos) && appliesIn(meta, names));
/** @param {Store} store @param {string} root @returns {Record<string, import('./store.js').HereMark>} */
const hereOf = (store, root) => { try { return (store.getState('pending-here', /** @type {import('./store.js').PendingHere} */ ({})) || {})[root] || {}; } catch { return {}; } };
/** @param {Memory} m */
const newestFirst = (m) => String(m.meta.recorded_at || m.meta.said_at || '');

// The shared decisions and conventions in force here that the checkout's files don't already hold.
/** @param {Store} store @param {string} root @param {Host} host @returns {Memory[]} */
export function sharedRules(store, root, host) {
  /** @type {Memory[]} */
  const out = [];
  /** @type {string[]|null} */
  let lines = null;
  const have = () => (lines = lines || provenanceLines(root, host.files).map((l) => normLine(l.text)));
  const here = hereOf(store, root);
  for (const r of store.rooms) {
    /** @type {Memory[]} */
    let list = [];
    try { list = r.store.listOwn({ kind: ['convention', 'decision'] }); } catch { continue; }
    for (const m of list) {
      if (!covers(m.meta, r.names) || here[m.meta.id] || r.names.some((n) => m.meta.declined?.[n])) continue;
      const c = store.fromRoom(r, m, { scoped: false });
      if (!c) continue;
      const text = normLine(c.body.split('\n')[0]);
      if (text && have().some((l) => l.includes(text))) continue;
      out.push(c);
    }
  }
  return out.sort((a, b) => (newestFirst(a) < newestFirst(b) ? 1 : -1));
}

// Where a kept rule applies and where it was said: not the same thing, and shown as two.
/** @param {Meta} meta @returns {{ applies: string, said: string }} */
export function reach(meta) {
  const said = meta.repo ? String(meta.repo).split('/').pop() || '' : '';
  const repos = Array.isArray(meta.pending) ? meta.pending : Array.isArray(meta.repos) ? meta.repos : null;
  const all = repos ? repos.includes('*') : meta.kind === 'note';
  return { applies: all ? 'every repo of the shared space' : repos ? repos.join(', ') : said, said };
}

// Whether a kept rule reaches more than the repo it was said in.
/** @param {Meta} meta */
export const spreads = (meta) => Array.isArray(meta.repos) && !(meta.repos.length === 1 && meta.repos[0] === meta.repo);

// The task and moment rules of the shared spaces that reach more than one repo: they come up by
// themselves where they apply, and are named once when a session starts.
/** @param {Store} store @returns {Memory[]} */
export const sharedTriggers = (store) => (store.rooms.length ? store.list({ kind: ['task', 'moment'] }).filter((m) => m.room && spreads(m.meta)) : []);

/** @param {Memory} m */
export function ruleLine(m) {
  const { meta } = m;
  const text = unhidden(m.body).replace(/\s+/g, ' ').trim();
  const only = (meta.files || []).length ? ` when it touches ${meta.files?.join(', ')}` : '';
  if (meta.kind === 'moment') return `- before \`${meta.before}\`${only}: ${text} [${meta.id}]`;
  if (meta.kind === 'task') return `- for ${meta.task}${only}: ${text} [${meta.id}]`;
  const at = (meta.paths || []).join(', ');
  const why = meta.why ? `: ${unhidden(meta.why)}` : '';
  return `- ${at ? `${at}: ` : ''}${text} — ${(meta.decided_by || []).join(', ') || meta.recorded_by}, ${meta.said_at}${why} [${meta.id}]`;
}

// The rules under a heading, whole ones only, up to about SHARED_MAX characters; what doesn't fit is
// counted, never cut in the middle.
export const SHARED_MAX = 2000;
/** @param {Memory[]} list @param {string} head */
export function ruleBlock(list, head) {
  if (!list.length) return '';
  /** @type {string[]} */
  const shown = [];
  let size = 0;
  for (const line of list.map(ruleLine)) {
    if (shown.length && size + line.length + 1 > SHARED_MAX) continue;
    shown.push(line);
    size += line.length + 1;
  }
  const left = list.length - shown.length;
  return [head, ...shown, ...(left ? [`(${left} more not shown: sutarta list)`] : [])].join('\n');
}
