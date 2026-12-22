// @ts-check
// Remarks that may be rules, kept on this machine (state 'remarks'), secrets taken out and cut short.
//   draft    flagged, and neither recorded nor skipped (the turn ended some other way, or the verdict came
//            after it). Asked about once more at the end of the next turn, and shown by `sutarta list`.
//   skipped  the agent was asked and decided not to save it.
//   saved    it was recorded.
// A skipped or saved one is decided: it is never asked about again, in the same words or, where the
// judge recognises them (RETURNING), in others. They are not rules: nothing is enforced or brought up
// from them, and they go to no index or shared space.
import { shortHash } from './store.js';
import { redact, findSecrets, REMOVED } from './secrets.js';
import { withoutToolText } from './text.js';

/** @import { Store } from './store.js' */
/** @import { Verdict } from './types.js' */
/** asked: the agent was asked about it. mh: printOf the words. @typedef {{ id: string, text: string, at: string, s: 'draft'|'skipped'|'saved', asked?: boolean, why?: string, sid?: string, mh?: string }} Remark */

const DRAFTS = 20, DECIDED = 30, LENGTH = 300, DAYS = 90;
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

/** @param {Remark} r */
export const decided = (r) => r.s !== 'draft';

// A hash of the words as they were said, before anything was taken out: two rules that look the same
// without a password or a .env value stay two. None for a message with a key or a said password in it.
/** @param {string} text @returns {string|undefined} */
export function printOf(text) {
  if (findSecrets(String(text), { kinds: ['shape', 'said'] }).length) return undefined;
  // A line's indentation can be the rule itself; spaces inside it, case and the closing mark are not.
  const lines = String(text).toLowerCase().split('\n').map((l) => l.replace(/(\S)\s+/g, '$1 ').trimEnd());
  return shortHash(lines.join('\n').replace(/[\s.!\u2026]+$/, ''));
}
// Is this remark these words? By their hashes; one stored without (0.3.2) by its text, when nothing was
// taken out of it or cut off and no line is indented.
/** @param {Remark} r @param {string} said as cleanSaid gave it @param {string|undefined} mh */
export function sameWords(r, said, mh) {
  if (mh && r.mh) return r.mh === mh;
  return r.text === squeeze(said) && !r.text.includes(REMOVED) && !r.text.endsWith('\u2026') && !/\n[ \t]/.test(said);
}

// Drafts grow old; what was decided stays decided, the newest of them.
/** @param {Store} store @returns {Remark[]} */
export function known(store) {
  const all = store.getState('remarks', /** @type {Remark[]} */ ([]));
  return (Array.isArray(all) ? all : []).filter((r) => r && r.id && r.text && (decided(r) || Date.now() - Date.parse(r.at) < DAYS * 864e5));
}
// Those a person said: what a tool typed, kept by an earlier version, is left in place and ignored.
/** @param {Store} store @returns {Remark[]} */
export const saidByPerson = (store) => known(store).filter((r) => withoutToolText(r.text));
/** @param {Store} store @param {(list: Remark[]) => Remark[]} fn */
const change = (store, fn) => {
  if (store.readOnly) return;
  store.updateState('remarks', () => {
    const l = fn(known(store));
    const kept = new Set([...l.filter((r) => !decided(r)).slice(-DRAFTS), ...l.filter(decided).slice(-DECIDED)]);
    return l.filter((r) => kept.has(r));
  }, /** @type {Remark[]} */ ([]));
};

// A flagged remark, kept as a draft. id: the earlier remark it says again (that one is kept, as it was
// first said). Returns its id, or null when nothing is to be asked: a tool wrote it, or it was decided.
/** @param {Store} store @param {{ text: string, id?: string|null, sid?: string|null, asked?: boolean, mh?: string }} remark @returns {string|null} */
export function keepRemark(store, { text, id = null, sid = null, asked = false, mh }) {
  if (!withoutToolText(text)) return null;
  const said = squeeze(cleanSaid(store, text));
  if (!said || store.readOnly) return null;
  if (!id && known(store).some((r) => decided(r) && sameWords(r, said, mh))) return null;
  // Different words can look alike once something was taken out: they get ids of their own.
  let rid = id || shortHash(said, 8);
  if (!id && mh && known(store).some((r) => r.id === rid && r.mh && r.mh !== mh)) rid = shortHash(`${said}\n${mh}`, 8);
  change(store, (l) => {
    const was = l.find((r) => r.id === rid);
    if (was) { if (asked) was.asked = true; return l; }
    return [...l, { id: rid, text: said, at: new Date().toISOString(), s: 'draft', asked, ...(sid ? { sid } : {}), ...(mh ? { mh } : {}) }];
  });
  return rid;
}
/** @param {Store} store @param {string} id @param {string} [why] @param {string} [mh] */
export function skipRemark(store, id, why, mh) {
  change(store, (l) => l.map((r) => (r.id !== id ? r : { ...r, s: 'skipped', asked: true, ...(why ? { why: squeeze(cleanSaid(store, why), 160) } : {}), ...(mh ? { mh } : {}) })));
}
// It was recorded as a rule: the one kept as id, or (text) one nothing was asked about.
/** @param {Store} store @param {{ id?: string|null, text?: string, mh?: string }} remark */
export function saveRemark(store, { id = null, text = '', mh }) {
  const rid = id || keepRemark(store, { text, mh });
  if (rid && known(store).some((r) => r.id === rid && r.s !== 'saved')) change(store, (l) => l.map((r) => (r.id !== rid ? r : { ...r, s: 'saved', ...(mh ? { mh } : {}) })));
}

// The agent's own words for a skip, in its last message.
const SKIPPED = /\bnot (?:saved|recorded|kept)\b\W{0,4}([^\n]{0,200})|\b(?:nothing (?:to (?:save|record)|(?:was |is )?(?:saved|recorded))|skip(?:ped|ping)?)\b\W{0,4}([^\n]{0,200})/i;
/** @param {string|null|undefined} reply @returns {string|null} the reason ('' when none was given), or null when it didn't skip */
export function skipSaid(reply) { const m = SKIPPED.exec(String(reply || '')); return m ? (m[1] || m[2] || '').replace(/[*_`]/g, '').trim() : null; }

/** @param {Remark} r */
export const quoted = (r) => `${r.at.slice(0, 10)}: "${r.text}"`;
