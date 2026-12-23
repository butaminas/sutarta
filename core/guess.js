// @ts-check
// Strings that only look random (secrets.js, kind 'random') in the person's own files. The text can't tell an id
// from a key, so the file stays as it is and the agent judges, by where the string came from: it is told the file and
// line, never the string, in the output after the tool call. Once per string while it stands in the files (state
// 'guesses': keyed hashes, Store.mark) and once per turn. Nothing else is remembered, whatever is answered.
import fs from 'node:fs';
import { findSecrets } from './secrets.js';

/** @import { Store } from './store.js' */
/** A guess in a file: its line (1-based) and the string's mark. @typedef {{ file: string, line: number, h: string }} Guess */
/** The strings the agent was told about: mark → day. @typedef {Record<string, string>} Told */

const MAX_KEPT = 500, MAX_BYTES = 512 * 1024;

/** @param {Store} store @param {string} text @returns {string[]} */
const marks = (store, text) => findSecrets(text, { kinds: ['random'] }).map((f) => store.mark(text.slice(f.start, f.end)));
// The random-looking strings of a text, as marks (what a file held before is the person's: sweep.js).
/** @param {Store} store @param {string} text @returns {string[]} */
export const marksIn = (store, text) => [...new Set(marks(store, text))];

/** @param {Store} store @returns {Told} */
const told = (store) => store.getState('guesses', /** @type {Told} */ ({}));
// A string that is in none of the files any more is forgotten: written again, it is new. here: the marks in them.
/** @param {Store} store @param {Set<string>} here */
export function forgetGone(store, here) {
  if (Object.keys(told(store)).some((h) => !here.has(h))) store.updateState('guesses', (cur) => Object.fromEntries(Object.entries(cur).filter(([h]) => here.has(h))), /** @type {Told} */ ({}));
}

// Found when the agent can't be told any more (the turn is over): kept for its next one.
/** @param {Store} store @param {string} sid @param {Guess[]} found */
export function later(store, sid, found) {
  const known = told(store), fresh = found.map((g) => g.h).filter((h) => !Object.hasOwn(known, h));
  if (fresh.length) store.updateSession(sid, (cur) => { cur.guesses = [...new Set([...(cur.guesses || []), ...fresh])].slice(-MAX_KEPT); });
}

// What to tell the agent about now: the strings found (and those left by later()) that it wasn't told about yet.
// Nothing when it was told in this turn already: that note covers what it writes after it. turn: the turn, or the
// helper agent, which didn't read the main one's note. null: not known, so it is told.
/** @param {Store} store @param {string} sid @param {Guess[]} found @param {string|null} turn @param {() => string[]} files @returns {Guess[]} */
export function toTell(store, sid, found, turn, files) {
  const waiting = store.getSession(sid).guesses || [];
  if (!found.length && !waiting.length) return [];
  const known = told(store);
  const at = [...found, ...(waiting.length ? standing(store, new Set(waiting), files()) : [])].filter((g) => !Object.hasOwn(known, g.h));
  let first = true;
  store.updateSession(sid, (cur) => {
    delete cur.guesses;
    first = !turn || !cur.judged?.includes(turn);
    if (at.length && first && turn) cur.judged = [...(cur.judged || []), turn].slice(-50);
  });
  const day = new Date().toISOString().slice(0, 10);
  if (at.length) store.updateState('guesses', (cur) => Object.fromEntries([...Object.entries(cur), ...at.map((g) => [g.h, day])].slice(-MAX_KEPT)), /** @type {Told} */ ({}));
  return first ? at : [];
}

// Where these strings stand now.
/** @param {Store} store @param {Set<string>} want @param {string[]} files @returns {Guess[]} */
function standing(store, want, files) {
  /** @type {Guess[]} */
  const out = [];
  for (const file of files) {
    let text;
    try { if (fs.statSync(file).size > MAX_BYTES) continue; text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    text.split('\n').forEach((l, i) => { for (const h of marks(store, l)) if (want.has(h)) out.push({ file, line: i + 1, h }); });
  }
  return out;
}

// The note for the agent. alone: nobody can answer it (headless, a helper agent).
/** @param {Guess[]} at @param {(file: string) => string} show @param {boolean} alone */
export function judgeLine(at, show, alone) {
  /** @type {Map<string, Set<number>>} */
  const files = new Map();
  for (const g of at) files.set(g.file, (files.get(g.file) || new Set()).add(g.line));
  const places = [...files].map(([f, n]) => `${show(f)} (line${n.size > 1 ? 's' : ''} ${[...n].sort((a, b) => a - b).join(', ')})`).join('; ');
  const many = new Set(at.map((g) => g.h)).size > 1;
  return `sutarta: ${many ? 'random-looking strings were' : 'a random-looking string was'} added in ${places}, and left there. Decide${many ? ' for each' : ''} from where it came from. If you know it is an id, a hash, a public value or a link, carry on and say nothing about it or about this note. If it is a key, password or token, or could be one because nothing says what it is, ${alone
    ? 'name the file and line in your final message, never the string: nobody can be asked from here'
    : 'ask the person in one plain sentence when you finish, naming the file and line, never the string'}; if you already know it is one, take it out. The same goes for any other such string you write in this turn.`;
}
