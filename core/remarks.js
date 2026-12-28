// @ts-check
// Remarks that may be rules and aren't recorded, kept on this machine (state 'remarks') as drafts, secrets
// taken out. One is kept as soon as it is noticed, so nothing depends on how the turn or the session ends.
// It goes when it is recorded; until then the agent gets it once more, with the person's next message
// (session.js), and `sutarta list` shows it. The agent judges it, and nobody is asked for a decision.
// They are not rules: nothing is enforced or brought up from them, and they go to no index or shared space.
import { shortHash } from './store.js';
import { redact, findSecrets } from './secrets.js';
import { onlyToolElements, tokens } from './text.js';
import { OTHER_MARK, marksIn } from './heard.js';

/** @import { Store } from './store.js' */
/** asked: the agent got it again. skipped (with why): one the agent decided against, kept by 0.4.0 and before. @typedef {{ id: string, text: string, at: string, s: 'draft'|'skipped', asked?: boolean, why?: string, sid?: string }} Remark */

const MAX = 20, DAYS = 90;
const HEAD = 500, TAIL = 500; // a rule said in passing is often at a long message's end
const squeeze = (/** @type {string} */ s) => { const t = String(s).replace(/\s+/g, ' ').trim(); return t.length > HEAD + TAIL ? `${t.slice(0, HEAD)} […] ${t.slice(-TAIL)}` : t; };
// What may be kept of something said: secrets taken out, also those said in words ("the password is …");
// nothing when it still looks like it holds one.
/** @param {Store} store @param {string} text */
export function cleanSaid(store, text) {
  const t = redact(store.cleanText(String(text || '')), { envValues: store.envValues, kinds: ['said'] }).text;
  return findSecrets(t, { envValues: store.envValues, kinds: ['env', 'shape', 'said'] }).length ? '' : squeeze(t);
}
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
    while (l.length > MAX) l.splice(Math.max(0, l.findIndex((r) => r.s === 'skipped' || r.asked)), 1); // one the agent has judged first
    return l;
  }, /** @type {Remark[]} */ ([]));
};

/** Keeps something said as a draft; said again, it is a new one. Returns its id. @param {Store} store @param {string} text @param {string} sid @param {number} [at] when it was said @returns {string|null} */
export function keepRemark(store, text, sid, at = Date.now()) {
  const said = cleanSaid(store, text);
  if (!said || store.readOnly) return null;
  const id = shortHash(said, 8);
  change(store, (l) => [...l.filter((r) => r.id !== id), { id, text: said, at: new Date(at).toISOString(), s: 'draft', sid }]);
  return id;
}
/** Rules were recorded in this turn. Which draft each was for can't be told: they go once there are as many rules
 * as drafts. Until then each comes up again, which costs less than losing one. @param {Store} store @param {string} sid @param {number} [saves] */
export function settleRemarks(store, sid, saves = 1) {
  /** @type {string[]} */
  let done = [];
  store.updateSession(sid, ({ turn }) => {
    if (!turn) return;
    turn.saves = (turn.saves || 0) + saves;
    if (turn.open?.length && turn.saves >= turn.open.length) { done = turn.open; turn.saves -= done.length; turn.open = []; }
  });
  if (done.length) dropRemarks(store, done);
}
/** They were recorded, or weren't the person's. @param {Store} store @param {string[]} ids */
export function dropRemarks(store, ids) { if (known(store).some((r) => ids.includes(r.id))) change(store, (l) => l.filter((r) => !ids.includes(r.id))); }

const AT_ONCE = 3000; // characters; the rest comes with the message after
/** The drafts the agent is to get, marked, so that each is given once. again: those it had before too. @param {Store} store @param {(r: Remark) => boolean} which @param {{ again?: boolean }} [opts] @returns {Remark[]} */
export function takeRemarks(store, which, { again = false } = {}) {
  /** @type {Remark[]} */
  const out = [];
  if (known(store).some((r) => r.s === 'draft' && (again || !r.asked) && which(r))) change(store, (l) => {
    let left = AT_ONCE;
    for (const r of l) {
      if (r.s !== 'draft' || (r.asked && !again) || !which(r)) continue;
      r.asked = left > 0;
      if (r.asked) { out.push(r); left -= r.text.length; }
    }
    return l;
  });
  return out;
}

/** The person's words this session and in the drafts: a draft recorded in a later session keeps the reason said with it.
 * @param {Store} store @param {Set<string>|null} heard @returns {Set<string>|null} */
export const withDrafts = (store, heard) => heard && new Set([...heard, ...known(store).flatMap((r) => [...tokens(r.text), ...marksIn(r.text).filter((m) => m === OTHER_MARK)])]);

/** @param {Remark} r */
export const quoted = (r) => `${r.at.slice(0, 10)}: "${r.text}"`;
