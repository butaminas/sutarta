// @ts-check
// Strings that only look random (secrets.js, kind 'random') in the person's own files: a guess, so the file
// stays as it is and the person decides. The agent is told the file and line, never the string, and asks in
// one sentence. Once per string: what was asked is kept for the project (state 'guesses') and what is still
// to be asked for the session (SessionState.guesses), both as keyed hashes (Store.mark), so a later
// turn, a moved line or another session doesn't raise it again. One the person confirms is kept by its mark
// too (state 'secrets'): from then on it is certain, in later sessions as well.
import fs from 'node:fs';
import { findSecrets, randomPart } from './secrets.js';

/** @import { Store } from './store.js' */
/** @import { GuessSpot, PutGuesses } from './types.js' */
/** A guess in a file: its line (1-based) and the string's mark. @typedef {{ file: string, line: number, h: string }} Guess */

const P = 'sutarta: ';
const MAX_ASKED = 500, MAX_OPEN = 50, TELLS = 2;
const MAX_BYTES = 512 * 1024;

// The random-looking strings of a text, as marks (what a file held before is the person's: sweep.js).
/** @param {Store} store @param {string} text @returns {string[]} */
export const marksIn = (store, text) => [...new Set(findSecrets(text, { kinds: ['random'] }).map((f) => store.mark(text.slice(f.start, f.end))))];

/** @param {Store} store @returns {Record<string, string>} */
const askedOf = (store) => store.getState('guesses', /** @type {Record<string, string>} */ ({}));

// Strings known to be secrets: the person said so.
/** @param {Store} store @returns {Set<string>} */
export const secretsOf = (store) => new Set(Object.keys(store.getState('secrets', /** @type {Record<string, string>} */ ({}))));
/** @param {Store} store @param {string[]} marks */
export function confirm(store, marks) {
  if (marks.length) keep(store, 'secrets', marks);
}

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
  /** @type {Map<string, GuessSpot[]>} */
  const spots = new Map();
  if (want.size) eachLine(files(), (l, file, i) => {
    for (const f of findSecrets(l, { kinds: ['random'] })) {
      const value = l.slice(f.start, f.end), h = store.mark(value);
      if (!want.has(h)) continue;
      if (!at.some((g) => g.file === file && g.line === i + 1 && g.h === h)) at.push({ file, line: i + 1, h });
      const spot = spotOf(store, l, f.start + value.indexOf(randomPart(value)), randomPart(value).length), list = spots.get(h) || [];
      if (spot && list.length < 3) spots.set(h, [...list, spot]);
    }
  });
  const here = new Set(at.map((g) => g.h));
  store.updateSession(sid, (cur) => { cur.guesses = (cur.guesses || []).filter((g) => g.p === p || here.has(g.h)).map((g) => (here.has(g.h) ? { h: g.h, p, n: (g.n || 0) + 1, at: spots.get(g.h) } : g)); });
  const over = waiting.filter((g) => (g.n || 0) >= TELLS).map((g) => g.h);
  if (over.length) settle(store, over);
  return at;
}

// The turn (p) ended: what was brought up in it has been asked, for good. What the question before it was about
// is settled too: the person's answer came with this turn. reply: the agent's last message.
/** @param {Store} store @param {string} sid @param {string} p @param {() => string[]} files @param {string|null} [reply] */
export function closeTurn(store, sid, p, files, reply = null) {
  const { guesses = [], put } = store.getSession(sid);
  const done = guesses.filter((g) => g.p === p);
  if (put?.a) confirm(store, takenOut(store, put, files()));
  if (!done.length && !put?.a) return;
  settle(store, done.map((g) => g.h));
  // The question can be put and answered within the turn.
  const out = done.length ? takenOut(store, { g: done, a: 'unclear' }, files()) : [];
  confirm(store, out);
  const left = done.filter((g) => !out.includes(g.h)).map((g) => ({ h: g.h, at: g.at }));
  store.updateSession(sid, (cur) => {
    cur.guesses = (cur.guesses || []).filter((g) => g.p !== p);
    if (left.length) cur.put = { g: left, q: asksOnlyThis(reply) };
    else if (cur.put?.a) delete cur.put;
  });
}

// The person's next message after the question. A clear "yes, that is a secret" confirms the string it was about; of
// several, those that are gone when the turn ends. A "no" ends it. Anything else decides nothing by itself:
// then only a string that was cut out of its line counts, not one that went with its line or its file.
/** @param {Store} store @param {string} sid @param {string} text @param {() => string[]} files */
export function answered(store, sid, text, files) {
  const { put } = store.getSession(sid);
  if (!put) return;
  const says = put.a ? null : answer(text, !!put.q);
  // Cut out by hand before the message, or in a turn that never reached its end.
  const out = says === 'no' ? [] : takenOut(store, { ...put, a: put.a || 'unclear' }, files());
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
// The strings that are in none of the files any more. After "yes" to some of several that is enough; else the
// line must still stand, with nothing or a placeholder in the string's place.
/** @param {Store} store @param {PutGuesses} put @param {string[]} files @returns {string[]} */
function takenOut(store, put, files) {
  const gone = new Set(put.g.map((g) => g.h));
  eachLine(files, (l) => { for (const h of marksIn(store, l)) gone.delete(h); });
  if (put.a === 'some' || !gone.size) return [...gone];
  /** @type {Set<string>} */
  const cut = new Set();
  const spots = put.g.filter((g) => gone.has(g.h)).flatMap((g) => (g.at || []).map((s) => ({ ...s, h: g.h })));
  if (spots.length) eachLine(files, (l) => {
    for (const s of spots) {
      if (l.length < s.n + s.m || store.keyed(l.slice(0, s.n)) !== s.b || store.keyed(l.slice(l.length - s.m)) !== s.a) continue;
      const put = l.slice(s.n, l.length - s.m).replace(EDGE, '');
      if (GONE.test(put) || NAME.test(put)) cut.add(s.h);
    }
  });
  return [...cut];
}
/** @param {string[]} files @param {(line: string, file: string, i: number) => void} fn */
function eachLine(files, fn) {
  for (const file of files) {
    let text;
    try { if (fs.statSync(file).size > MAX_BYTES) continue; text = fs.readFileSync(file, 'utf8'); } catch { continue; }
    text.split('\n').forEach((l, i) => fn(l, file, i));
  }
}

/** @param {Store} store @param {string[]} marks */
const settle = (store, marks) => { if (marks.length) keep(store, 'guesses', marks); };
/** @param {Store} store @param {'guesses'|'secrets'} name @param {string[]} marks */
function keep(store, name, marks) {
  const day = new Date().toISOString().slice(0, 10);
  store.updateState(name, (cur) => Object.fromEntries([...Object.entries(cur).filter(([h]) => !marks.includes(h)), ...marks.map((h) => [h, day])].slice(-MAX_ASKED)), /** @type {Record<string, string>} */ ({}));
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
