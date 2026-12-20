// @ts-check
import { provenanceLines } from './lines.js';
import { normLine } from './text.js';

/** @import { Memory, Placed } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */
/** One not in this checkout's files yet; placedBy: someone placed it on a branch. @typedef {Memory & { placedBy: Placed|null }} Pending */

// --- conventions and decisions 0.3.0 left to be placed --------------------------------------------------
// 0.3.0 kept a convention for other repos `pending` in a room, for each repo to write into its own
// instruction files. What it wrote is still handled as it did; rules written since carry `rule_version`
// and are delivered by shared-rules.js instead.
// The truth is this checkout: one placed by someone else (on a branch not merged yet, say) is still
// given, without the ask to place it. What this checkout placed or declined is kept on this machine
// ('pending-here'), so a line reworded while placing isn't asked about again, and a decline says nothing
// for a teammate's checkout. Nothing is written here: no room write at a session start.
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
      // By id alone: as 0.3.0 kept it, where only one rule has the id.
      if (here[`${m.meta.id}@${r.id}`] || here[m.meta.id]) continue; // by id alone: 0.3.0's mark
      const c = store.fromRoom(r, m, { scoped: false });
      // Ended on this machine only (a space it hasn't said yes to): over, though the file there isn't.
      if (!c || (store.delivery && c.meta.status !== 'active')) continue;
      const text = normLine(c.body.split('\n')[0]);
      if (text && have().some((l) => l.includes(text))) continue;
      const at = m.meta.placed && typeof m.meta.placed === 'object' ? m.meta.placed[r.name] : null;
      const p = typeof at === 'string' ? { date: at } : at; // a bare date is allowed too
      out.push({ ...c, placedBy: p && p.by !== 'sutarta' ? p : null });
    }
  }
  return out;
}
