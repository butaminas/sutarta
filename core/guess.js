// @ts-check
// Strings that only look random (secrets.js, kind 'random') in the person's own files: a guess, so the file
// stays as it is and the person decides. The agent is told the file and line, never the string, and asks in
// one sentence. Once per string: what was asked is kept for the project (state 'guesses') and what is still
// to be asked for the session (SessionState.guesses), both as keyed hashes (Store.mark), so a later
// turn, a moved line or another session doesn't raise it again.
import fs from 'node:fs';
import { findSecrets } from './secrets.js';

/** @import { Store } from './store.js' */
/** @import { Turn } from './types.js' */
/** A guess in a file: its line (1-based) and the string's mark. @typedef {{ file: string, line: number, h: string }} Guess */

const P = 'sutarta: ';
const MAX_ASKED = 500, MAX_OPEN = 50, TELLS = 2;
const MAX_BYTES = 512 * 1024;

// The random-looking strings of a text, as marks (what a file held before is the person's: sweep.js).
/** @param {Store} store @param {string} text @returns {string[]} */
export const marksIn = (store, text) => [...new Set(findSecrets(text, { kinds: ['random'] }).map((f) => store.mark(text.slice(f.start, f.end))))];

/** @param {Store} store @returns {Record<string, string>} */
const askedOf = (store) => store.getState('guesses', /** @type {Record<string, string>} */ ({}));

// Found now: kept as open for the session. Returns the ones neither asked about nor known to be open.
/** @param {Store} store @param {string} sid @param {Guess[]} found @returns {Guess[]} */
export function open(store, sid, found) {
  if (!found.length) return [];
  const asked = askedOf(store);
  const known = new Set((store.getSession(sid).guesses || []).map((g) => g.h));
  const fresh = found.filter((g) => !Object.hasOwn(asked, g.h) && !known.has(g.h));
  if (fresh.length) store.updateSession(sid, (cur) => { cur.guesses = [...(cur.guesses || []), ...[...new Set(fresh.map((g) => g.h))].map((h) => ({ h }))].slice(-MAX_OPEN); });
  return fresh;
}

// The open ones not brought up yet in this turn (p), where they stand now; they count as brought up from here.
// One that is gone from the files is forgotten.
/** @param {Store} store @param {string} sid @param {string} p @param {() => string[]} files @returns {Guess[]} */
export function due(store, sid, p, files) {
  const waiting = (store.getSession(sid).guesses || []).filter((g) => g.p !== p);
  if (!waiting.length) return [];
  const want = new Set(waiting.filter((g) => (g.n || 0) < TELLS).map((g) => g.h));
  /** @type {Guess[]} */
  const at = [];
  for (const file of want.size ? files() : []) {
    let text;
    try { if (fs.statSync(file).size > MAX_BYTES) continue; text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    text.split('\n').forEach((l, i) => { for (const h of marksIn(store, l)) if (want.has(h)) at.push({ file, line: i + 1, h }); });
  }
  const here = new Set(at.map((g) => g.h));
  store.updateSession(sid, (cur) => { cur.guesses = (cur.guesses || []).filter((g) => g.p === p || here.has(g.h)).map((g) => (here.has(g.h) ? { h: g.h, p, n: (g.n || 0) + 1 } : g)); });
  const over = waiting.filter((g) => (g.n || 0) >= TELLS).map((g) => g.h);
  if (over.length) settle(store, over);
  return at;
}

// The turn (p) ended: what was brought up in it has been asked, for good.
/** @param {Store} store @param {string} sid @param {string} p */
export function closeTurn(store, sid, p) {
  const done = (store.getSession(sid).guesses || []).filter((g) => g.p === p).map((g) => g.h);
  if (!done.length) return;
  settle(store, done);
  store.updateSession(sid, (cur) => { cur.guesses = (cur.guesses || []).filter((g) => g.p !== p); });
}
/** @param {Store} store @param {string[]} marks */
function settle(store, marks) {
  const day = new Date().toISOString().slice(0, 10);
  store.updateState('guesses', (cur) => Object.fromEntries([...Object.entries(cur).filter(([h]) => !marks.includes(h)), ...marks.map((h) => [h, day])].slice(-MAX_ASKED)), /** @type {Record<string, string>} */ ({}));
}

// "notes.md (lines 3, 7); docs/x.md (line 1)", and whether it is more than one string.
/** @param {Guess[]} at @param {(file: string) => string} show */
function where(at, show) {
  /** @type {Map<string, Set<number>>} */
  const files = new Map();
  for (const g of at) files.set(g.file, (files.get(g.file) || new Set()).add(g.line));
  const places = [...files].map(([f, n]) => `${show(f)} (line${n.size > 1 ? 's' : ''} ${[...n].sort((a, b) => a - b).join(', ')})`).join('; ');
  return { places, many: new Set(at.map((g) => g.h)).size > 1 };
}

// For the agent, with the person there to ask.
/** @param {Guess[]} at @param {(file: string) => string} show */
export function askLine(at, show) {
  const { places, many } = where(at, show);
  return many
    ? `${P}random-looking strings were added in ${places}. They may be secrets or only ids, so they are still there. Leave the ones that are plainly public (a page link, a commit) without a word. For the rest, when you finish, ask the person in one plain sentence whether any is a secret: one question for all from this turn, naming the file and lines, never the strings. Take out what they say is one; leave the rest. This is asked once.`
    : `${P}a random-looking string was added in ${places}. It may be a secret or only an id, so it is still there. If it is plainly public (a page link, a commit), leave it without a word. If not, when you finish, ask the person in one plain sentence whether it is a secret (one question for all from this turn), naming the file and line, never the string. If yes, take it out; if no, leave it. This is asked once.`;
}
// For an agent with nobody to ask (headless, a helper).
/** @param {Guess[]} at @param {(file: string) => string} show */
export function reportLine(at, show) {
  const { places, many } = where(at, show);
  return `${P}${many ? 'random-looking strings were added in' : 'a random-looking string was added in'} ${places}. ${many ? 'They may be secrets' : 'It may be a secret'}, and nobody can be asked from here: leave the file as it is, and name the file and line in your final message, never the string.`;
}
// For the person, where no question comes with it.
/** @param {Guess[]} at @param {(file: string) => string} show */
export function leftNotice(at, show) {
  const { places, many } = where(at, show);
  return `${P}left ${many ? 'random-looking strings' : 'a random-looking string'} in ${places}: ${many ? 'they' : 'it'} may be ${many ? 'secrets' : 'a secret'}, and nothing was removed. If so, take ${many ? 'them' : 'it'} out.`;
}
