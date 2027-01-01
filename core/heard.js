// @ts-check
// What the person actually said, in this session or in a draft kept from an earlier one (remarks.js), to check a recorded reason against: a reason they
// never gave is worse than none ("why?" would get a guess back as their reason). The words come from
// the host (host.heard: the person's messages this session, as text.js tokens), read in memory;
// nothing is kept.
import path from 'node:path';
import { tokens } from './text.js';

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
// The last: a message without a word (👍), which can mean anything.
export const YES_MARK = 'yes!', OTHER_MARK = 'other!', DOCS_MARK = 'docs!', WORDLESS = '!';
export const AGREE = /^\s*(?:yes|yep|yeah|ok|okay|sure|go ahead|do it|please do|sounds good)\b/i;
const DOCS = '(?:docs?|documentation|readme|contributing|guidelines?|handbook|wiki)';
const IN_DOCS = new RegExp(`\\b${DOCS}\\b[^.,;\\n]{0,20}\\b(?:says?|said|states?|forbids?|tells?|warns?)\\b`
  + `|\\b(?:it['’]?s|(?:that|this)(?:['’]s| is)|it is|is|stands?|written|noted|says? so|see|as|per|according to)\\s+(?:(?:already|also|right there|in|to|the|our|my|your|project) *){0,4}\\b${DOCS}\\b`
  + "|\\b(?:is|it['’]?s|already)\\s+(?:already\\s+)?(?:documented|written down)\\b", 'i');
/** @param {string} text */
export const marksIn = (text) => [...(AGREE.test(text) ? [YES_MARK] : []), ...(/(?![\x00-\x7f])\p{L}/u.test(text) ? [OTHER_MARK] : []), ...(IN_DOCS.test(text) ? [DOCS_MARK] : []), ...(/\S/.test(text) && !/[\p{L}\p{N}]/u.test(text) ? [WORDLESS] : [])];
// What they said, or null where that can't be told. An empty set is known: they said nothing, only agents wrote.
/** @param {(() => Set<string>|null)|null} [heardFn] */
const known = (heardFn) => { const heard = heardFn ? heardFn() : null; return heard?.size === 1 && heard.has(WORDLESS) ? null : heard; };
/** Did the person say not one word of this rule? No, too, where that can't be told. @param {(string|undefined)[]} rule @param {(() => Set<string>|null)|null} [heardFn] */
export function noneSaid(rule, heardFn) {
  const heard = known(heardFn), words = [...tokens(rule.filter(Boolean).join(' '))];
  if (!heard || !words.length || heard.has(YES_MARK) || heard.has(OTHER_MARK)) return false;
  const stems = new Set([...heard].map((w) => w.slice(0, 4)));
  return !words.some((w) => stems.has(w.slice(0, 4)));
}

/** Did the person not bring up this file, nor say that it is in the docs? No, too, where nothing is known of what they said. @param {string} file @param {(() => Set<string>|null)|null} [heardFn] */
export function fileUnsaid(file, heardFn) {
  const heard = known(heardFn);
  return !!heard && !heard.has(DOCS_MARK) && !heard.has(`=${path.basename(file).toLowerCase()}`);
}

// What a rule that nobody touches some files says of them, whatever the files.
const HANDS_OFF = tokens(`touch touched untouched edit edits edited editing change changes changed changing modify modified leave left alone hands
  nobody none nothing anything everything anyone never frozen freeze hold keep stay stays stop wait until till before after while still today file files folder folders directory code whole`);
/**
 * May a hold stop more than was meant? Yes, when the person named none of its files or folders, or its text speaks of more
 * than leaving them alone (something in them, perhaps). In doubt yes: it is asked once. No, where nothing is known of what they said.
 * @param {string[]} paths @param {string} text @param {(string|undefined)[]} beside its other fields: what they say is no more @param {(() => Set<string>|null)|null} [heardFn]
 */
export function holdUnsaid(paths, text, beside, heardFn) {
  const heard = known(heardFn);
  if (!heard) return false;
  const named = paths.every((p) => p.split('/').some((s) => s.length > 1 && !/[*?[{]/.test(s) && [s, s.replace(/(.)\.\w+$/, '$1')].some((w) => heard.has(`=${w.toLowerCase()}`))));
  const stated = tokens([...paths, ...beside.filter(Boolean)].join(' '));
  return !named || [...tokens(text)].some((w) => !stated.has(w) && !HANDS_OFF.has(w));
}

/** @param {string} cmd @param {string} why */
export const unsaidRefusal = (cmd, why) => `${cmd}: the person didn't give this reason in this conversation ("${why}"). Record only a reason they actually said, in their words; if they gave none, use --why none. Don't infer one: a guess stored as their reason is worse than none.`;
