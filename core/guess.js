// @ts-check
// Strings that only look random (secrets.js, kind 'random') in the person's own files. The text can't tell an id
// from a key, so the file stays as it is and the agent judges, by where the string came from: it is told the file and
// line, never the string, in the output after the tool call. Once per string (state 'guesses') and once per turn,
// all as keyed hashes (Store.mark). A string that turns out to be a secret is kept by its mark too (state
// 'secrets'): from then on it is certain, in later sessions as well.
import fs from 'node:fs';
import { findSecrets, randomPart } from './secrets.js';

/** @import { Store } from './store.js' */
/** @import { GuessSpot, PutGuesses } from './types.js' */
/** A guess in a file: its line (1-based) and the string's mark. @typedef {{ file: string, line: number, h: string }} Guess */

const MAX_KEPT = 500, MAX_BYTES = 512 * 1024;

// The random-looking strings of a text, as marks (what a file held before is the person's: sweep.js).
/** @param {Store} store @param {string} text @returns {string[]} */
export const marksIn = (store, text) => [...new Set(findSecrets(text, { kinds: ['random'] }).map((f) => store.mark(text.slice(f.start, f.end))))];

/** The marks kept for the project. @param {Store} store @param {'guesses'|'secrets'} name @returns {Record<string, string>} */
const kept = (store, name) => store.getState(name, /** @type {Record<string, string>} */ ({}));
// Strings known to be secrets.
/** @param {Store} store @returns {Set<string>} */
export const secretsOf = (store) => new Set(Object.keys(kept(store, 'secrets')));
/** @param {Store} store @param {string[]} marks */
export const confirm = (store, marks) => keep(store, 'secrets', marks);

// Found when the agent can't be told any more (the turn is over): kept for its next one.
/** @param {Store} store @param {string} sid @param {Guess[]} found */
export function later(store, sid, found) {
  const known = kept(store, 'guesses'), fresh = [...new Set(found.map((g) => g.h))].filter((h) => !Object.hasOwn(known, h));
  if (fresh.length) store.updateSession(sid, (cur) => { cur.guesses = [...new Set([...(cur.guesses || []), ...fresh])].slice(-MAX_KEPT); });
}

// What to tell the agent about now: the strings found (and those left by later()) that it wasn't told about yet.
// Nothing when it was told in this turn (p) already: that note covers what it writes after it. p null: a helper
// agent, which didn't read that note.
/** @param {Store} store @param {string} sid @param {Guess[]} found @param {string|null} p @param {() => string[]} files @returns {Guess[]} */
export function toTell(store, sid, found, p, files) {
  const waiting = store.getSession(sid).guesses || [];
  if (!found.length && !waiting.length) return [];
  const known = kept(store, 'guesses');
  const want = new Set([...waiting, ...found.map((g) => g.h)].filter((h) => !Object.hasOwn(known, h)));
  /** @type {Guess[]} */
  const at = [];
  /** @type {Map<string, GuessSpot[]>} */
  const spots = new Map();
  if (want.size) eachLine(waiting.length ? files() : [...new Set(found.map((g) => g.file))], (l, file, i) => {
    for (const f of findSecrets(l, { kinds: ['random'] })) {
      const value = l.slice(f.start, f.end), h = store.mark(value), part = randomPart(value);
      if (!want.has(h)) continue;
      if (!at.some((g) => g.file === file && g.line === i + 1 && g.h === h)) at.push({ file, line: i + 1, h });
      const spot = spotOf(store, l, f.start + value.indexOf(part), part.length), list = spots.get(h) || [];
      spots.set(h, spot && list.length < 3 ? [...list, spot] : list);
    }
  });
  let first = true;
  store.updateSession(sid, (cur) => {
    delete cur.guesses;
    first = !p || cur.judged?.p !== p;
    if (at.length) cur.judged = { p: p || cur.judged?.p, g: [...(cur.judged?.g || []), ...[...spots].map(([h, s]) => ({ h, at: s }))].slice(-MAX_KEPT) };
  });
  keep(store, 'guesses', [...spots.keys()]);
  return first ? at : [];
}

// The turn ended. A string the agent was told about and cut out of its line is a secret from here on. If its reply
// asks something, the person's answer decides about the rest (answered). One that went with its line is forgotten:
// written again, it is new. reply: the agent's last message.
/** @param {Store} store @param {string} sid @param {() => string[]} files @param {string|null} [reply] */
export function closeTurn(store, sid, files, reply = null) {
  const { judged, put } = store.getSession(sid);
  if (!judged && !put?.a) return;
  const g = [...(put?.a ? put.g : []), ...(judged?.g || [])];
  const { gone, cut } = takenOut(store, g, files());
  confirm(store, put?.a === 'some' ? [...cut, ...gone.filter((h) => put.g.some((x) => x.h === h))] : cut);
  forget(store, gone.filter((h) => !cut.includes(h)));
  const left = (judged?.g || []).filter((x) => !gone.includes(x.h));
  store.updateSession(sid, (cur) => {
    delete cur.judged;
    if (left.length && /\?/.test(reply || '')) cur.put = { g: left, q: asksOnlyThis(reply) };
    else if (cur.put?.a) delete cur.put;
  });
}

// The person's next message after a question. A clear "yes, that is a secret" confirms the string it was about; of
// several, those that are gone when the turn ends. A "no" ends it. Anything else decides nothing by itself:
// then only a string that was cut out of its line counts, not one that went with its line or its file.
/** @param {Store} store @param {string} sid @param {string} text @param {() => string[]} files */
export function answered(store, sid, text, files) {
  const { put } = store.getSession(sid);
  if (!put) return;
  const says = put.a ? null : answer(text, !!put.q);
  // Cut out by hand before the message, or in a turn that never reached its end.
  const out = says === 'no' ? [] : takenOut(store, put.g, files()).cut;
  const all = says === 'yes' && (put.g.length === 1 || ALL.test(text));
  confirm(store, all ? put.g.map((g) => g.h) : out);
  const left = put.g.filter((g) => !out.includes(g.h));
  store.updateSession(sid, (cur) => {
    if (all || !says || says === 'no' || !left.length) delete cur.put;
    else cur.put = { g: left, a: says === 'yes' ? 'some' : 'unclear' };
  });
}
const QUIET = String.raw`\b(?:no|nope|nah|not|isn['’]?t|aren['’]?t|wasn['’]?t|never|don['’]?t|harmless|public|leave|keep|just|only)\b`;
const NO = new RegExp(QUIET, 'i'), ALL = /\b(?:all|both|they|them|every|each)\b/i;
const SECRET = String.raw`(?:secrets?|passwords?|tokens?|keys?|credentials?)\b`;
const IS = new RegExp(String.raw`\b(?:it|that|this|they|those|these|both|all)(?:['’]s|['’]re|\s+is|\s+are)?\s+(?:\w+\s+){0,4}${SECRET}|\b(?:a|the|real|live)\s+(?:\w+\s+)?${SECRET}`, 'i');
const TAKE = /\b(?:take|cut|strip|pull|get)\b.{0,20}\b(?:out|away|rid)\b|\b(?:remove|delete|redact|scrub|mask|drop)\s+(?:it|that|this|them|those|both|all|the\s+(?:string|value|key|token|secret|password))\b/i;
const YES = /^\s*(?:yes|yep|yeah|yup|correct|right|indeed|sure|it is|they are|it does)\b/i;
/** @param {string} text @param {boolean} only was that the one thing asked? @returns {'yes'|'no'|'unclear'} */
function answer(text, only) {
  for (const s of text.slice(0, 600).split(/[.!?;\n]+|,\s+(?:and|then|but)\s/)) {
    const yes = IS.test(s) ? 'said' : (YES.test(s) || TAKE.test(s)) ? 'agreed' : null, no = NO.test(s);
    if (!yes && !no) continue;
    if (yes && no) return 'unclear';
    if (no) return only || /\b(?:secret|password|token|key|id|harmless|public)\b/i.test(s) ? 'no' : 'unclear';
    return only || (yes === 'said' && YES.test(s)) ? 'yes' : 'unclear';
  }
  return 'unclear';
}
/** @param {string|null} reply */
function asksOnlyThis(reply) {
  const asks = String(reply || '').split(/(?<=[.!?])\s+|\n+/).filter((s) => /\?["'`*_)]*$/.test(s.trim()));
  return asks.length === 1 && new RegExp(SECRET, 'i').test(asks[0]);
}

const EDGE = /^[\s"'`*_<>()[\]]+|[\s"'`*_<>()[\]]+$/g;
// Where a string stood: enough to know the line again without it. A line that held nothing else tells nothing.
/** @param {Store} store @param {string} line @param {number} start @param {number} length @returns {GuessSpot|null} */
function spotOf(store, line, start, length) {
  const b = line.slice(0, start).replace(/[\s"'`*_<([]+$/, ''), a = line.slice(start + length).replace(/^[\s"'`*_>)\]]+/, '');
  return /[\p{L}\p{N}]{2}/u.test(b + a) ? { b: store.keyed(b), n: b.length, a: store.keyed(a), m: a.length } : null;
}
const GONE = /^(?:|removed|redacted|hidden|masked|secret|value removed|not kept|x{3,}|\*+|…|\.{3}|(?:(?:see|in|from|kept in|stored in|read from|set in|now in|moved to)\s+)?(?:the\s+)?(?:\.env\S*|environment|env|vault|keychain|1password|password manager|secrets? (?:manager|store|vault)).{0,30})$/i, NAME = /^\$?\{?[A-Z][A-Z0-9]*_[A-Z0-9_]+\}?$/;
// The strings that are in none of the files any more, and those of them that were cut out: the line still stands,
// with nothing or a placeholder in the string's place.
/** @param {Store} store @param {PutGuesses['g']} g @param {string[]} files @returns {{ gone: string[], cut: string[] }} */
function takenOut(store, g, files) {
  const gone = new Set(g.map((x) => x.h));
  eachLine(files, (l) => { for (const h of marksIn(store, l)) gone.delete(h); });
  /** @type {Set<string>} */
  const cut = new Set();
  const spots = g.filter((x) => gone.has(x.h)).flatMap((x) => (x.at || []).map((s) => ({ ...s, h: x.h })));
  if (spots.length) eachLine(files, (l) => {
    for (const s of spots) {
      if (l.length < s.n + s.m || store.keyed(l.slice(0, s.n)) !== s.b || store.keyed(l.slice(l.length - s.m)) !== s.a) continue;
      const put = l.slice(s.n, l.length - s.m).replace(EDGE, '');
      if (GONE.test(put) || NAME.test(put)) cut.add(s.h);
    }
  });
  return { gone: [...gone], cut: [...cut] };
}
/** @param {string[]} files @param {(line: string, file: string, i: number) => void} fn */
function eachLine(files, fn) {
  for (const file of files) {
    let text;
    try { if (fs.statSync(file).size > MAX_BYTES) continue; text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    text.split('\n').forEach((l, i) => fn(l, file, i));
  }
}

/** @param {Store} store @param {'guesses'|'secrets'} name @param {string[]} marks */
function keep(store, name, marks) {
  if (!marks.length) return;
  const day = new Date().toISOString().slice(0, 10);
  store.updateState(name, (cur) => Object.fromEntries([...Object.entries(cur).filter(([h]) => !marks.includes(h)), ...marks.map((h) => [h, day])].slice(-MAX_KEPT)), /** @type {Record<string, string>} */ ({}));
}
/** @param {Store} store @param {string[]} marks */
function forget(store, marks) {
  if (marks.length) store.updateState('guesses', (cur) => Object.fromEntries(Object.entries(cur).filter(([h]) => !marks.includes(h))), /** @type {Record<string, string>} */ ({}));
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
