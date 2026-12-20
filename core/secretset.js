// @ts-check
// The one set of secret values that every byte sutarta writes (store.js, put) and every text it sends
// (out.js) is checked against. Whatever works for a project names its data folder and root with watch();
// the set is built when first needed, from every repo sutarta knows there (known.js).
// complete: false when something that may hold a secret couldn't be read. Then nothing new is kept and
// outgoing text loses whatever looks like a credential.
import fs from 'node:fs';
import { knownSecrets, addValues } from './known.js';
import { keepEnvLists, pinned, findSecrets, ordinaryValue, storeSecrets, guardSecrets } from './secrets.js';

/** @import { EnvEntry } from './types.js' */
/** @typedef {{ env: EnvEntry[], guard: EnvEntry[], complete: boolean, gaps: string[] }} SecretSet */

/** @type {Map<string, [string, string|null]>} */
const places = new Map();
/** @type {SecretSet|null} */
let memo = null;
/** @type {((data: string) => NonNullable<Parameters<typeof keepEnvLists>[0]>)|null} */
let lists = null;

// Where the lists of env files are kept between runs (store.js).
/** @param {typeof lists} io */
export function keepLists(io) { lists = io; }
/** @param {string|null|undefined} data @param {string|null} [root] */
export function watch(data, root = null) {
  const key = `${data || ''}\0${root || ''}`;
  if (places.has(key)) return;
  places.set(key, [data || '', root]);
  memo = null;
}
// Whether anything has been looked up yet. Nothing is written before it: an empty list checks nothing.
export const watched = () => places.size > 0;
// For whatever writes into a data folder and may be the first thing a process does: its known repos.
/** @param {string|null|undefined} data */
export function lookFirst(data) { if (data && !places.size) watch(data); }
// A name, path, branch or address: it holds a value sutarta knows, or is a key or token by its shape.
// An ordinary word that is also a stock password is not one.
/** @param {string} text */
export function namesSecret(text) {
  const envValues = secrets().env.filter((e) => !ordinaryValue(e));
  return findSecrets(text, { envValues, kinds: ['env', 'shape'] }).length > 0;
}
// Read everything again at the next use: a .env may have changed since.
export function reread() { memo = null; }

/** @returns {SecretSet} */
export function secrets() {
  if (memo) return memo;
  /** @type {Map<string, EnvEntry>} */
  const env = new Map();
  /** @type {Map<string, EnvEntry>} */
  const guard = new Map();
  /** @type {Set<string>} */
  const gaps = new Set();
  // Saved once the set stands: saving is a write, and every write is checked against the set.
  /** @type {(() => void)[]} */
  const saves = [];
  pinned(() => {
    for (const [data, root] of places.values()) {
      const io = data && lists ? lists(data) : null;
      keepEnvLists(io ? { load: io.load, save: (r, list) => { saves.push(() => io.save(r, list)); } } : null);
      try {
        const found = knownSecrets(data, root);
        addValues(env, found.env);
        addValues(guard, found.guard);
        for (const g of found.gaps) gaps.add(g);
      } catch { gaps.add(root || data); }
    }
  });
  keepEnvLists(null);
  const set = { env: [...env.values()], guard: [...guard.values()], complete: !gaps.size, gaps: [...gaps] };
  memo = set;
  for (const save of saves) save();
  return set;
}

// One repo's own values, as 0.3.0 reads them: common defaults and all. The set above is built first, so
// the list of its .env files is at hand and the repo isn't walked twice.
/** @param {string} data @param {string} root @returns {{ envValues: EnvEntry[], guardValues: EnvEntry[] }} */
export function ownSecrets(data, root) {
  secrets();
  let at = root;
  try { at = fs.realpathSync(root); } catch { /* as it is */ }
  const io = lists ? lists(data) : null;
  keepEnvLists(io ? { load: io.load, save: () => {} } : null);
  try { return pinned(() => ({ envValues: storeSecrets(at), guardValues: guardSecrets(at) })); } finally { keepEnvLists(null); }
}

// The short warning while the set is incomplete, or null.
export function incomplete() {
  const s = secrets();
  return s.complete ? null : `can't read every file that may hold a secret (${s.gaps[0]}${s.gaps.length > 1 ? `, and ${s.gaps.length - 1} more` : ''}), so nothing new is saved and whatever looks like a credential is left out until that is fixed`;
}
