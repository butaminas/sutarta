// @ts-check
import { provenanceLines } from './lines.js';
import { normLine } from './text.js';
import { manifest } from './team.js';

/** @import { Memory, Placed } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */
/** One not in this checkout's files yet; placedBy: someone placed it on a branch. @typedef {Memory & { placedBy: Placed|null }} Pending */

// --- conventions and decisions kept for this repo (said in another one) --------------------------------
// Pending in a room for this repo, and not in this checkout's instruction files. The truth is this
// checkout: one placed by someone else (on a branch not merged yet, say) is still given, without the
// ask to place it. What this checkout placed or declined is kept on this machine ('pending-here'), so a
// line reworded while placing isn't asked about again. Nothing is written here: no room write at a
// session start.
/** @param {Store} store @param {string} root @returns {Record<string, import('./store.js').HereMark>} */
const hereOf = (store, root) => { try { return (store.getState('pending-here', /** @type {import('./store.js').PendingHere} */ ({})) || {})[root] || {}; } catch { return {}; } };
/** @param {Store} store @param {string} root @param {Host} host @returns {Pending[]} */
export function pendingFor(store, root, host) {
  /** @type {Pending[]} */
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
      const pend = m.meta.pending;
      if (!Array.isArray(pend) || !(pend.includes('*') || pend.some((n) => r.names.includes(n)))) continue;
      if (here[m.meta.id]) continue;
      const c = store.fromRoom(r, m, { scoped: false });
      if (!c) continue;
      const text = normLine(c.body.split('\n')[0]);
      if (text && have().some((l) => l.includes(text))) continue;
      const at = m.meta.placed && typeof m.meta.placed === 'object' ? m.meta.placed[r.name] : null;
      const p = typeof at === 'string' ? { date: at } : at; // a bare date is allowed too
      out.push({ ...c, placedBy: p && p.by !== 'sutarta' ? p : null });
    }
  }
  return out;
}

/** One said in this repo for others: who has it, who declined it, who hasn't done either. @typedef {{ m: Memory, waiting: string[], there: string[], declined: string[] }} Sent */
/** What was said here for other repos, with how far it got, as they noted it in the space. @param {Store} store @param {{ kind?: string|null, all?: boolean }} [opts] all: also one that every repo has answered @returns {Sent[]} */
export function sentFrom(store, { kind = null, all = false } = {}) {
  /** @type {Sent[]} */
  const out = [];
  for (const r of store.rooms) {
    /** @type {Memory[]} */
    let list = [];
    try { list = r.store.listOwn({ kind: kind ? [kind] : ['convention', 'decision'] }); } catch { continue; }
    for (const own of list) {
      const { pending, repo, placed, declined } = own.meta, m = Array.isArray(pending) && r.names.includes(repo || '') ? store.fromRoom(r, own, { scoped: false }) : null;
      if (!m || !Array.isArray(pending)) continue;
      // Every repo of the space: those it lists by name. A pattern (acme/*) names none.
      const every = pending.includes('*') ? Object.entries(manifest(r.dir).repos).filter(([, e]) => e.match.some((x) => !x.includes('*'))).map(([n]) => n) : pending, names = every.filter((n) => !r.names.includes(n));
      if (!names.length) continue; // it was for this repo only
      const has = (/** @type {unknown} */ by) => names.filter((n) => !!by && typeof by === 'object' && Object.hasOwn(by, n));
      const there = has(placed), no = has(declined).filter((n) => !there.includes(n));
      const waiting = names.filter((n) => !there.includes(n) && !no.includes(n));
      if (waiting.length || all) out.push({ m, waiting, there, declined: no });
    }
  }
  return out;
}
