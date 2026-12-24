// @ts-check
// Kept rules that never come up. Sessions are counted per project on this machine (state 'unused': only
// those a person is at, from their first message on), with the count at which each rule last came up.
// After `after` sessions without it, the agent mentions the rule, once. Only the person retires one.
import { attribution } from './render.js';
import { whoami } from './project.js';

/** @import { Memory } from './types.js' */
/** @import { Store } from './store.js' */
/** @import { Host } from './host.js' */
/** n: sessions so far; up: by rule id, the session it was last brought up in (or first seen); told: ids mentioned; ever: ids that came up at least once. @typedef {{ n?: number, up?: Record<string, number>, told?: string[], ever?: string[] }} Unused */

const DEFAULT = 20;
/** After how many sessions (0: never). @param {Host} host */
function after(host) {
  const v = String((host.env || {}).SUTARTA_UNUSED_AFTER ?? '').trim();
  if (/^(?:off|no|false)$/i.test(v)) return 0;
  return /^\d{1,5}$/.test(v) ? Number(v) : DEFAULT;
}

// The rules kept for this repo itself. One that a shared space brings from another repo can be in daily
// use there, which this machine can't see.
/** @param {Store} store */
const ours = (store) => [...store.list({ kind: ['hold', 'block', 'moment', 'task'] }), ...store.notes()].filter((m) => shows(m) && (!m.room || m.room.names.includes(m.meta.repo || '')));
/** Can it be seen to come up? A task rule without a trigger only stands in the list at a session start. @param {Memory} m */
export const shows = (m) => m.meta.kind !== 'task' || !!m.meta.trigger;

// The rules brought up during this hook (enforce.js adds to it), kept when the hook ends.
/** @type {Set<string>} */
export const cameUp = new Set();
/** @param {Store} store */
export function keepCameUp(store) {
  if (!cameUp.size) return;
  const ids = [...cameUp];
  cameUp.clear();
  if (store.readOnly) return;
  store.updateState('unused', (cur) => {
    for (const id of ids) (cur.up || (cur.up = {}))[id] = cur.n || 0;
    cur.ever = [...new Set([...(cur.ever || []), ...ids])].slice(-2000); // came up at least once
  }, /** @type {Unused} */ ({}));
}

// The first message of a session: it counts, and rules not seen before start from here.
/** @param {Store} store @param {Host} host */
export function countSession(store, host) {
  if (store.readOnly || host.attended === false || !after(host)) return;
  const ids = ours(store).map((m) => m.meta.id);
  if (!ids.length) return;
  store.updateState('unused', (cur) => {
    cur.n = (cur.n || 0) + 1;
    const was = cur.up || {};
    cur.up = Object.fromEntries(ids.map((id) => [id, was[id] ?? (cur.n || 1) - 1]));
    cur.told = (cur.told || []).filter((id) => ids.includes(id));
  }, /** @type {Unused} */ ({}));
}

// At a session start: one rule that hasn't come up for long enough, with what to say. Said once.
/** @param {Store} store @param {Host} host */
export function unusedLine(store, host) {
  const limit = after(host);
  if (store.readOnly || host.attended === false || !limit) return '';
  const { n = 0, up = {}, told = [] } = store.getState('unused', /** @type {Unused} */ ({}));
  /** @type {Memory|undefined} */
  let m;
  if (n >= limit) m = ours(store).filter((x) => x.meta.id in up && n - up[x.meta.id] >= limit && !told.includes(x.meta.id)).sort((a, b) => up[a.meta.id] - up[b.meta.id])[0];
  if (!m) return '';
  const { id, kind } = m.meta;
  store.updateState('unused', (cur) => { cur.told = [...new Set([...(cur.told || []), id])]; }, /** @type {Unused} */ ({}));
  const how = kind === 'block' ? `Only the person lifts a block. If they want that: sutarta end ${id} --why '<their words>', which waits for their approval` : `Only on their yes: sutarta end ${id} --why '<their words>'`;
  return `sutarta: a ${kind === 'note' ? 'note' : `${kind} rule`} kept for this project hasn't come up in the last ${n - up[id]} sessions: "${m.body.split('\n')[0]}" (${attribution(m.meta, { me: whoami(store.project.root) })}${m.meta.until ? `; until: ${m.meta.until}` : ''}). Mention it once, in one line at the end of your first reply, and ask whether to keep or retire it. Don't advise either way: it may be quiet because everybody keeps to it. ${how}. Otherwise it stays, and this isn't said again.`;
}
