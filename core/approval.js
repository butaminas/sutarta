// @ts-check
// A capability travels only in the approved tool input. Keep a digest in the
// current turn, so another process cannot claim it just by repeating the argv.
import crypto from 'node:crypto';
import { realish } from './repos.js';
import { shortHash } from './store.js';

/** @import { Store } from './store.js' */

/** @param {string} token @param {string} sid @param {string} turn @param {string} cwd @param {string[]} argv */
function digest(token, sid, turn, cwd, argv) {
  // Short groups of hex pass the store's secret filter.
  return shortHash(JSON.stringify([token, sid, turn, realish(cwd), argv]), 32).replace(/(.{8})(?=.)/g, '$1.');
}

/** @param {Store} store @param {string} sid @param {string} turn @param {string} cwd @param {string[]} argv @param {string} callId */
export function issue(store, sid, turn, cwd, argv, callId) {
  if (store.readOnly || !callId.trim()) return null;
  const call = shortHash(callId);
  const token = call + '.' + crypto.randomBytes(24).toString('hex');
  let issued = false;
  store.updateSession(sid, (cur) => {
    const t = cur.turn;
    if (!cur.started || !t?.typed || t.stopped || t.p !== turn) return;
    const grants = t.grants ??= {};
    if (Object.hasOwn(grants, call)) return;
    grants[call] = digest(token, sid, turn, cwd, argv);
    issued = true;
  });
  return issued ? token : null;
}

/** @param {Store} store @param {string} sid @param {string|undefined} turn @param {string[]} argv @param {string|undefined} token */
export function consume(store, sid, turn, argv, token) {
  if (store.readOnly || !turn || !token || !/^[a-f0-9]{12}\.[a-f0-9]{48}$/.test(token)) return false;
  const call = token.split('.')[0];
  const expected = digest(token, sid, turn, process.cwd(), argv);
  let claimed = false;
  // Check and spend under the same store lock, even for simultaneous invocations.
  store.updateSession(sid, (cur) => {
    const t = cur.turn;
    if (!cur.started || !t?.typed || t.stopped || t.p !== turn || t.grants?.[call] !== expected) return;
    t.grants[call] = ''; // A repeated before-hook for this call cannot mint another.
    claimed = true;
  });
  return claimed;
}
