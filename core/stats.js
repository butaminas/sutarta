// @ts-check
// What sutarta did in a project, counted on this machine (state 'stats'), never sent anywhere:
// `sutarta stats` prints it. A count that fails to be written is lost, never retried.

/** @import { Store } from './store.js' */
/** @typedef {'saved'|'asked'|'skipped'|'blocked'|'heldBack'|'wavedOff'} Stat */
/** @typedef {Partial<Record<Stat, number>> & { since?: string }} Stats */

/** @param {Store} store @param {Stat} key @param {number} [n] */
export function bump(store, key, n = 1) {
  if (!store || store.readOnly) return;
  try {
    store.updateState('stats', (/** @type {Stats} */ cur) => {
      const c = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {};
      c[key] = (Number(c[key]) || 0) + n;
      if (!c.since) c.since = new Date().toISOString();
      return c;
    }, /** @type {Stats} */ ({}));
  } catch { /* not counted */ }
}

/** @param {Store} store @returns {Stats} */
export function readStats(store) {
  try { const s = store.getState('stats', /** @type {Stats} */ ({})); return s && typeof s === 'object' ? s : {}; } catch { return {}; }
}

/** @param {Stats} s @param {{ holdsEnded: number, drafts: number }} more @returns {string} */
export function statsText(s, { holdsEnded, drafts }) {
  const n = (/** @type {Stat} */ k) => Number(s[k]) || 0;
  const row = (/** @type {string} */ label, /** @type {number} */ v, extra = '') => `  ${label.padEnd(30)}${String(v).padStart(5)}${extra}`;
  return [
    `This project${s.since ? `, since ${s.since.slice(0, 10)}` : ''} (counted on this machine, never sent):`,
    row('rules saved', n('saved')),
    row('asked to save or skip', n('asked'), n('asked') ? `  (skipped: ${n('skipped')})` : ''),
    row('blocks hit', n('blocked'), n('heldBack') ? `  (and held back once: ${n('heldBack')})` : ''),
    row('holds ended', holdsEnded),
    row('asks you waved off', n('wavedOff')),
    ...(drafts ? [row('drafts waiting (sutarta list)', drafts)] : []),
  ].join('\n');
}
