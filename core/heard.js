// @ts-check
// What the person actually said in this session, to check a recorded reason against: a reason they
// never gave is worse than none ("why?" would get a guess back as their reason). The words come from
// the host (host.heard: the person's messages this session, as text.js tokens), read in memory;
// nothing is kept.
import { tokens } from './text.js';

// Words that add no claim of their own to a reason ("not merged yet").
const FILLER = new Set('yet still anymore already again really actually because since though otherwise first later soon'.split(' ').map((w) => (w.length > 5 ? w.slice(0, 5) : w)));

/** @param {string} why */
export const noReason = (why) => !why.trim() || /^(?:none|-|n\/a|no reason)$/i.test(why.trim());

// Having said it before, or being fed up about that, is not why a rule holds. A clause is dropped only
// when that is all of it: each pattern has to match the whole clause, so one that goes on to a cause
// ("repeated request IDs cause duplicate payments", "as I said the API rate-limits us") stays.
const SPEAKER = String.raw`(?:i|we|they|(?:the )?(?:person|user))(?:'ve| have| has| had)?`;
const SAID = String.raw`(?:asked|told|said|mentioned|requested|explained)`;
const IT = String.raw`(?: (?:you|me|us))?(?: (?:for|about))?(?: (?:this|that|it))?`;
const BEFORE = String.raw`(?:before|already|twice|again|repeatedly|earlier|(?:many|several|\d+) times)`;
// Where or when it was said, or that it is still not done.
const DONE = String.raw`(?: (?:already|now|before))*(?: (?:in|during) (?:the |an? )?(?:last|previous|other|another|earlier) (?:session|chat|run|turn))?(?: (?:and|but) you (?:still )?(?:do|did|forget|forgot|ignore|ignored|keep doing)(?: (?:it|this|that))?(?: (?:anyway|again))?)?`;
const COMPLAINT = [
  `${SPEAKER}(?: already| just)? ${SAID}${IT} ${BEFORE}${DONE}`,
  `${SPEAKER} already ${SAID}${IT}${DONE}`,
  `(?:already |repeatedly )?${SAID}(?: you)?(?: (?:for|about))? (?:this|that|it) ${BEFORE}${DONE}`,
  String.raw`(?:as|like) i(?:'ve| have)? (?:already )?(?:said|told you|mentioned|asked)${DONE}`,
  String.raw`how many times(?: (?:do|does|did|must|have|will) (?:i|we)(?: (?:have|need) to)?(?: (?:say|tell you|ask|repeat|explain)(?: (?:this|that|it|myself|ourselves))?)?)?`,
  String.raw`(?:(?:this is |that's )?for )?the (?:second|third|last) time`,
  String.raw`you (?:keep|kept) (?:forgetting|doing|ignoring|missing|asking)(?: about)?(?: (?:it|this|that))?(?: again)?`,
  String.raw`(?:i(?:'m| am)|(?:the )?person (?:is|was)) (?:so |very )?(?:frustrated|annoyed|fed up|sick of|tired of)(?: (?:(?:with|of) )?(?:this|that|it|repeating (?:it|this|myself)|saying (?:this|it)))?(?: (?:that )?it keeps being (?:missed|ignored|forgotten))?`,
  String.raw`(?:frustration|ffs|wtf|repeated (?:request|ask|correction))`,
].map((p) => new RegExp(`^(?:(?:and|but|so) )?(?:${p})$`, 'i'));
const EMPTY = /^(?:please|seriously|again|come on|already|ugh)?$/i;

// The reason without such clauses: 'none' when nothing else is in it.
/** @param {string} why @returns {string} */
export function reasonOf(why) {
  if (noReason(why)) return 'none';
  const clauses = why.split(/(?<=[.!?])\s+|[,;:]\s+|\s+[\u2013\u2014-]\s+/).map((c) => c.trim().replace(/[.!?]+$/, ''));
  // I’ve as I've: phones and editors write the curly one.
  const complains = (/** @type {string} */ c) => COMPLAINT.some((re) => re.test(c.replace(/[\u2018\u2019\u02bc]/g, "'")));
  const kept = clauses.filter((c) => !EMPTY.test(c) && !complains(c));
  if (!kept.length) return 'none';
  // Words such as "again" go only along with a complaint: alone in a reason they may mean something.
  return clauses.some(complains) ? kept.join(', ') : why;
}
export const LEFT_OUT = " The reason was left out: having said it before isn't why the rule holds.";
export const PART_LEFT_OUT = " Part of the reason was left out: having said it before isn't why the rule holds.";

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

/** @param {string} cmd @param {string} why */
export const unsaidRefusal = (cmd, why) => `${cmd}: the person didn't give this reason in this conversation ("${why}"). Record only a reason they actually said, in their words; if they gave none, use --why none. Don't infer one: a guess stored as their reason is worse than none.`;
