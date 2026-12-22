// @ts-check
// Remarks that may be rules and were not recorded, kept on this machine (state 'remarks'), secrets taken
// out and cut short. Two kinds:
//   skipped  the agent was asked and decided not to save it. It is never quoted back: said again, it is
//            a new remark.
//   draft    flagged, and neither recorded nor skipped (the turn ended some other way, or the verdict came
//            after it). Asked about once more at the end of the next turn, and shown by `sutarta list`.
// Asking once too often is acceptable; losing something the person said is not.
// They are not rules: nothing is enforced or brought up from them, and they go to no index or shared space.
import { shortHash } from './store.js';
import { redact, findSecrets } from './secrets.js';
import { onlyToolElements } from './text.js';

/** @import { Store } from './store.js' */
/** @import { Verdict } from './types.js' */
/** asked: the agent was asked about it. @typedef {{ id: string, text: string, at: string, s: 'draft'|'skipped', asked?: boolean, why?: string, sid?: string }} Remark */

const MAX = 20, LENGTH = 300, DAYS = 90;
const squeeze = (/** @type {string} */ s, n = LENGTH) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };
// What may be kept of something said: secrets taken out, also those said in words ("the password is …");
// nothing when it still looks like it holds one.
/** @param {Store} store @param {string} text */
export function cleanSaid(store, text) {
  const t = redact(store.cleanText(String(text || '')), { envValues: store.envValues, kinds: ['said'] }).text;
  return findSecrets(t, { envValues: store.envValues, kinds: ['env', 'shape', 'said'] }).length ? '' : t;
}
/** @param {Verdict|null|undefined} v */
export const flagged = (v) => !!v && (v.v === 'lesson' || v.v === 'returning');

/** @param {Store} store @returns {Remark[]} */
export function known(store) {
  const all = store.getState('remarks', /** @type {Remark[]} */ ([]));
  return (Array.isArray(all) ? all : []).filter((r) => r && r.id && r.text && Date.now() - Date.parse(r.at) < DAYS * 864e5 && !(r.s === 'draft' && onlyToolElements(r.text)));
}
/** @param {Store} store @param {(list: Remark[]) => Remark[]} fn */
const change = (store, fn) => {
  if (store.readOnly) return;
  store.updateState('remarks', () => {
    const l = fn(known(store));
    while (l.length > MAX) l.splice(Math.max(0, l.findIndex((r) => r.s === 'skipped')), 1); // a skipped one first
    return l;
  }, /** @type {Remark[]} */ ([]));
};

// A flagged remark, kept as a draft. id: the earlier remark it says again (that one is kept, as it was
// first said). Returns its id.
/** @param {Store} store @param {{ text: string, id?: string|null, sid?: string|null, asked?: boolean }} remark @returns {string|null} */
export function keepRemark(store, { text, id = null, sid = null, asked = false }) {
  const said = squeeze(cleanSaid(store, text));
  if (!said || store.readOnly) return null;
  let rid = id || shortHash(said, 8);
  // A skipped one stays, with its reason: the same words said again are kept beside it.
  while (known(store).some((r) => r.id === rid && r.s === 'skipped')) rid = shortHash(rid, 8);
  change(store, (l) => {
    const was = l.find((r) => r.id === rid);
    if (was) { if (asked) was.asked = true; return l; }
    return [...l, { id: rid, text: said, at: new Date().toISOString(), s: 'draft', asked, ...(sid ? { sid } : {}) }];
  });
  return rid;
}
/** @param {Store} store @param {string} id @param {string} [why] */
export function skipRemark(store, id, why) {
  let done = false;
  change(store, (l) => l.map((r) => { if (r.id !== id) return r; done = true; return { ...r, s: 'skipped', asked: true, ...(why ? { why: squeeze(cleanSaid(store, why), 160) } : {}) }; }));
  return done;
}
// It was recorded as a rule, or the person wants it gone.
/** @param {Store} store @param {string|null|undefined} id */
export function dropRemark(store, id) { if (id && known(store).some((r) => r.id === id)) change(store, (l) => l.filter((r) => r.id !== id)); }

// The agent's own words for a skip, in its last message.
const SKIPPED = /\bnot (?:saved|recorded|kept)\b\W{0,4}([^\n]{0,200})|\b(?:nothing (?:to (?:save|record)|(?:was |is )?(?:saved|recorded))|skip(?:ped|ping)?)\b\W{0,4}([^\n]{0,200})/i;
/** @param {string|null|undefined} reply @returns {string|null} the reason ('' when none was given), or null when it didn't skip */
export function skipSaid(reply) { const m = SKIPPED.exec(String(reply || '')); return m ? (m[1] || m[2] || '').replace(/[*_`]/g, '').trim() : null; }

/** @param {Remark} r */
export const quoted = (r) => `${r.at.slice(0, 10)}: "${r.text}"`;
