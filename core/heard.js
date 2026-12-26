// @ts-check
// What the person actually said, in this session or in a draft kept from an earlier one (remarks.js), to check a recorded reason against: a reason they
// never gave is worse than none ("why?" would get a guess back as their reason). The words come from
// the host (host.heard: the person's messages this session, as text.js tokens), read in memory;
// nothing is kept.
import path from 'node:path';
import { dayNamed } from './rules.js';
import { STOP, tokens } from './text.js';

// Words that add no claim of their own to a reason ("not merged yet").
const FILLER = new Set('yet still anymore already again really actually because since though otherwise first later soon'.split(' ').map((w) => (w.length > 5 ? w.slice(0, 5) : w)));

// The words of a reason the person never said. Empty when it is theirs (or can't be checked).
// heardFn: () => the person's words (a Set), or null when they can't be read; called only when needed.
/** @param {string|null|undefined} why @param {(() => Set<string>|null)|null} [heardFn] @returns {string[]} */
export function unsaidWords(why, heardFn) {
  if (!why || /^(?:none|-|n\/a|no reason)$/i.test(String(why).trim())) return [];
  const heard = heardFn ? heardFn() : null;
  if (!heard) return [];
  const words = [...tokens(why)].filter((w) => !FILLER.has(w));
  // Same word in another form counts as said: "data" / "database", "wipes" / "wiped".
  const stems = new Set([...heard].map((w) => w.slice(0, 4)));
  const missing = words.filter((w) => !heard.has(w) && !stems.has(w.slice(0, 4)));
  // One new word in a long reason is a paraphrase; a fifth or more is a reason of the agent's own.
  return missing.length && missing.length / Math.max(1, words.length) >= 0.2 ? missing : [];
}

// What the readers of a conversation add to its words (no word has a "!"): the person agreed to something, so a rule may be
// in the agent's words; they wrote letters English doesn't have, so it may be a translation; they said that something stands in the project's docs.
export const YES_MARK = 'yes!', OTHER_MARK = 'other!', DOCS_MARK = 'docs!';
export const AGREE = /^\s*(?:yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|sounds good)\b/i;
const DOCS = '(?:docs?|documentation|readme|contributing|guidelines?|handbook|wiki)';
const IN_DOCS = new RegExp(`\\b${DOCS}\\b[^.,;\\n]{0,20}\\b(?:says?|said|states?|forbids?|tells?|warns?)\\b`
  + `|\\b(?:it['’]?s|(?:that|this)(?:['’]s| is)|it is|is|stands?|written|noted|says? so|see|as|per|according to)\\s+(?:(?:already|also|right there|in|to|the|our|my|your|project) *){0,4}\\b${DOCS}\\b`
  + "|\\b(?:is|it['’]?s|already)\\s+(?:already\\s+)?(?:documented|written down)\\b", 'i');
/** @param {string} text */
export const marksIn = (text) => [...(AGREE.test(text) ? [YES_MARK] : []), ...(/(?![\x00-\x7f])\p{L}/u.test(text) ? [OTHER_MARK] : []), ...(IN_DOCS.test(text) ? [DOCS_MARK] : [])];
/** Did the person say not one word of this rule? No, too, where that can't be told. @param {(string|undefined)[]} rule @param {(() => Set<string>|null)|null} [heardFn] */
export function noneSaid(rule, heardFn) {
  const heard = heardFn ? heardFn() : null, words = [...tokens(rule.filter(Boolean).join(' '))];
  if (!heard || !words.length || heard.has(YES_MARK) || heard.has(OTHER_MARK)) return false;
  const stems = new Set([...heard].map((w) => w.slice(0, 4)));
  return stems.size > 0 && !words.some((w) => stems.has(w.slice(0, 4)));
}

/** Did the person not bring up this file, nor say that it is in the docs? No, too, where nothing is known of what they said. @param {string} file @param {(() => Set<string>|null)|null} [heardFn] */
export function fileUnsaid(file, heardFn) {
  const heard = heardFn ? heardFn() : null;
  return !!heard && heard.size > 0 && !heard.has(DOCS_MARK) && !heard.has(`=${path.basename(file).toLowerCase()}`);
}

// What a rule that nobody touches some files says of them, whatever the files.
const HANDS_OFF = tokens(`touch touched untouched edit edits edited editing change changes changed changing modify modified leave left alone hands
  nobody none nothing anything everything anyone never frozen freeze hold keep stay stays stop wait until till before after while still today file files folder folders directory code whole`);
// An end in a hold's text, up to the end of its clause ("January 8, 2027" is one), and what only says that somebody will say so.
const UNTIL = /\b(?:until|till)\s+(.+?)(?=[;:(\n]|[.!?](?:\s|$)|,(?!\s*\d{4}\b)|\s[—–-]\s|$)/gi;
const TELLING = new Set('until till once when after user person say says said tell tells told confirm confirms confirmed'.split(' '));
/** @returns {string[]} */
const numbersIn = (/** @type {string} */ s) => s.match(/\d+(?:\.\d+)*/g) || [];
/** @returns {Set<string>} */
const endWords = (/** @type {string} */ s) => new Set(s.toLowerCase().replace(/['’](?:s|ve|ll|re|d|m)\b/g, '').split(/[^\p{L}\d]+/u)
  .filter((w) => w.length > 1 && !/\d/.test(w) && !STOP.has(w) && !TELLING.has(w)).map((w) => (w.length > 5 ? w.slice(0, 5) : w.replace(/s$/, ''))));
/** What a hold ends with, as recorded. said: the day it was said. @typedef {{ until?: string|null, last_day?: string|null, branch?: string|null, tag?: string|null, said?: string }} HoldEnd */
/**
 * Does this end, from a hold's text, only repeat the recorded one? A day must be that day. Else each word and number is in
 * the recorded end; where that says "he" or "it", or is there as a whole, the reason may say more of who or what is meant.
 * In doubt no.
 * @param {string} words @param {HoldEnd} end @param {string} beside
 */
function sameEnd(words, end, beside) {
  const day = dayNamed(words, end.said), until = end.until || '';
  if (day) { const kept = dayNamed(until, end.said); return kept ? kept.day === day.day : !!end.last_day && day.fits(end.last_day); }
  const recorded = [until, end.branch, end.tag].filter(Boolean).join(' '), numbers = numbersIn(words), given = endWords(words), kept = endWords(recorded);
  if (!numbers.every((n) => numbersIn(recorded).includes(n))) return false;
  const meant = /\b(?:i|we|he|she|they|it|that|this)\b/i.test(until) || (kept.size && [...kept].every((w) => given.has(w))) ? endWords(beside) : null;
  if (![...given].every((w) => kept.has(w) || meant?.has(w))) return false;
  return !kept.size || numbers.length > 0 || [...given].some((w) => kept.has(w));
}
/**
 * May a hold stop more than was meant? Yes, when the person named none of its files or folders, or its text speaks of more
 * than leaving them alone (something in them, perhaps) or of another end than the recorded one. In doubt yes: it is asked
 * once. No, where nothing is known of what they said.
 * @param {string[]} paths @param {string} text @param {(string|undefined)[]} beside its other fields: what they say is no more @param {(() => Set<string>|null)|null} [heardFn] @param {HoldEnd} [end]
 */
export function holdUnsaid(paths, text, beside, heardFn, end = {}) {
  const heard = heardFn ? heardFn() : null;
  if (!heard || !heard.size) return false;
  const named = paths.every((p) => p.split('/').some((s) => s.length > 1 && !/[*?[{]/.test(s) && [s, s.replace(/(.)\.\w+$/, '$1')].some((w) => heard.has(`=${w.toLowerCase()}`))));
  if (!named) return true;
  const others = beside.filter(Boolean).join(' '), known = tokens([...paths, others, end.until || ''].join(' '));
  let rest = text;
  if (end.until || end.last_day || end.branch || end.tag) {
    if ([...text.matchAll(UNTIL)].some((m) => !sameEnd(m[1], end, [...paths, others].join(' ')))) return true;
    rest = text.replace(UNTIL, ' ');
  }
  return [...tokens(rest)].some((w) => !known.has(w) && !HANDS_OFF.has(w));
}

/** @param {string} cmd @param {string} why */
export const unsaidRefusal = (cmd, why) => `${cmd}: the person didn't give this reason in this conversation ("${why}"). Record only a reason they actually said, in their words; if they gave none, use --why none. Don't infer one: a guess stored as their reason is worse than none.`;
