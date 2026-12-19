// @ts-check
// Remarks that may be rules and were not recorded, kept on this machine (state 'remarks'), secrets taken
// out and cut short. Two kinds:
//   skipped  the agent was asked and decided not to save it. Said again, the judge recognises it
//            (RETURNING), and the agent is asked again with the first time quoted.
//   draft    flagged, and neither recorded nor skipped (the turn ended some other way, or the verdict came
//            after it). Asked about once more at the end of the next turn, and shown by `sutarta list`.
// They are not rules: nothing is enforced or brought up from them, and they go to no index or shared space.
import { shortHash } from './store.js';
import { redact, findSecrets } from './secrets.js';
import { cue, sentences, tokens } from './text.js';

/** @import { Store } from './store.js' */
/** @import { Verdict } from './types.js' */
/** asked: the agent was asked about it; muted: skipped twice (or said to be recorded), recognised and never asked again.
 * @typedef {{ id: string, text: string, at: string, s: 'draft'|'skipped', asked?: boolean, muted?: boolean, why?: string, sid?: string }} Remark */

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
  return (Array.isArray(all) ? all : []).filter((r) => r && r.id && r.text && Date.now() - Date.parse(r.at) < DAYS * 864e5);
}
/** @param {Store} store @param {(list: Remark[]) => Remark[]} fn */
const change = (store, fn) => { if (!store.readOnly) store.updateState('remarks', () => { const l = fn(known(store)); return l.slice(-MAX); }, /** @type {Remark[]} */ ([])); };

// The id a remark is kept under: of the whole message, so one with more written after it is another.
/** @param {Store} store @param {string} text */
export const remarkId = (store, text) => shortHash(cleanSaid(store, text).replace(/\s+/g, ' ').trim(), 8);

// The sentences of a message that read like a rule, cut to what a turn keeps.
/** @param {string} clean */
export const ruleWording = (clean) => sentences(clean).filter((s) => cue(s) !== 'none').slice(0, 12).map((s) => s.slice(0, 300));
// Whether one of them says something an earlier remark doesn't: then muting that one mustn't quiet it.
/** @param {string[]} wording @param {string} earlier */
export function addsRule(wording, earlier) {
  const had = tokens(earlier);
  return wording.some((s) => { const t = tokens(s); return t.size > 0 && [...t].filter((w) => had.has(w)).length / t.size < 0.7; });
}

// A flagged remark, kept as a draft. id: the earlier remark it says again (that one is kept, as it was
// first said). Returns its id.
// key: the whole message's own id, when text is only its start.
/** @param {Store} store @param {{ text: string, id?: string|null, key?: string|null, sid?: string|null, asked?: boolean }} remark @returns {string|null} */
export function keepRemark(store, { text, id = null, key = null, sid = null, asked = false }) {
  const said = squeeze(cleanSaid(store, text));
  if (!said || store.readOnly) return null;
  const rid = id || key || remarkId(store, text);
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
  const recorded = RECORDED.test(why || '');
  change(store, (l) => l.map((r) => { if (r.id !== id) return r; done = true; return { ...r, ...(r.s === 'skipped' || recorded ? { muted: true } : {}), s: 'skipped', asked: true, ...(why ? { why: squeeze(cleanSaid(store, why), 160) } : {}) }; }));
  return done;
}
// A skip because it is kept already: asking about it again can only get the same answer.
const RECORDED = /\balready (?:recorded|saved|kept|covered|noted|written|listed|there|in (?:the )?(?:[\w./-]+\.md|shared space|memory|rules?))\b/i;
// It was recorded as a rule, or the person wants it gone.
/** @param {Store} store @param {string|null|undefined} id */
export function dropRemark(store, id) { if (id && known(store).some((r) => r.id === id)) change(store, (l) => l.filter((r) => r.id !== id)); }

// The agent's own words for a skip, in its last message.
const SKIPPED = /\bnot (?:saved|recorded|kept)\b\W{0,4}([^\n]{0,200})|\b(?:nothing (?:to (?:save|record)|(?:was |is )?(?:saved|recorded))|skip(?:ped|ping)?)\b\W{0,4}([^\n]{0,200})/i;
/** @param {string|null|undefined} reply @returns {string|null} the reason ('' when none was given), or null when it didn't skip */
export function skipSaid(reply) { const m = SKIPPED.exec(String(reply || '')); return m ? (m[1] || m[2] || '').replace(/[*_`]/g, '').trim() : null; }

/** @param {Remark} r */
export const quoted = (r) => `${r.at.slice(0, 10)}: "${r.text}"`;
