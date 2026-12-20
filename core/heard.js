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

// Having said it before, or being fed up about that, is not why a rule holds. One clause each.
// A clause is only dropped when the repetition is all it says: "they asked us before the audit" or
// "as I said the API rate-limits us" go on to a reason, so they stay.
const SPEAKER = String.raw`\b(?:i|we|they|person|user)(?:'ve| have| has| had)?`;
const IT = String.raw`(?: (?:you|me|us))?(?: (?:for|about))?(?: (?:this|that|it))?`;
const BEFORE = String.raw`(?:before|already|twice|again|repeatedly|earlier|(?:many|several|\d+) times)`;
// Nothing after it, but where or when it was said, or "and you still …".
const DONE = String.raw`(?: (?:already|now|before))*(?: (?:in|during) (?:the |an? )?(?:last|previous|other|another|earlier) (?:session|chat|run|turn))?(?=$| (?:and|but) (?:you|i)\b)`;
const COMPLAINT = [
  new RegExp(`${SPEAKER}(?: already| just)? (?:asked|told|said|mentioned|requested|explained)${IT} ${BEFORE}${DONE}`, 'i'),
  new RegExp(`${SPEAKER} already (?:asked|told|said|mentioned)${IT}${DONE}`, 'i'),
  new RegExp(`^(?:(?:and|but) )?(?:already |repeatedly )?(?:asked|told|said|mentioned)(?: you)?(?: (?:for|about))? (?:this|that|it) ${BEFORE}${DONE}`, 'i'),
  new RegExp(`\\b(?:as|like) i(?:'ve| have)? (?:already )?(?:said|told you|mentioned|asked)${DONE}`, 'i'),
  /\bhow many times (?:do|does|did|must|have|will) (?:i|we)\b|^(?:(?:and )?(?:this is |that's )?)for the (?:second|third|last) time$/i,
  /\byou (?:keep|kept) (?:forgetting|doing|ignoring|missing|asking)(?: (?:about )?(?:it|this|that))?$/i,
  /(?:\bi(?:'m| am)|\bperson (?:is|was)) (?:so |very )?(?:frustrated|annoyed|fed up|sick of|tired of)\b|^(?:frustration|ffs|wtf|repeated (?:request|ask|correction))\b/i,
];
const EMPTY = /^(?:please|seriously|again|come on|already)?$/i;

// The reason without such clauses: 'none' when nothing else is in it.
/** @param {string} why @returns {string} */
export function reasonOf(why) {
  if (noReason(why)) return 'none';
  const clauses = why.split(/(?<=[.!?])\s+|[,;:]\s+|\s+[\u2013\u2014-]\s+/).map((c) => c.trim().replace(/[.!?]+$/, ''));
  const kept = clauses.filter((c) => !EMPTY.test(c) && !COMPLAINT.some((re) => re.test(c)));
  return kept.length === clauses.length ? why : kept.join(', ') || 'none';
}
export const LEFT_OUT = " The reason was left out: having said it before isn't why the rule holds.";

// A reason attributed to the person must be verifiable. No transcript is no evidence.
/** @param {string} why @param {() => Set<string>|null} heardFn @returns {string[]} */
export function unsaidWords(why, heardFn) {
  if (noReason(why)) return [];
  const heard = heardFn();
  if (!heard) return [why];
  const words = [...tokens(why)].filter((w) => !FILLER.has(w));
  // Same word in another form counts as said: "data" / "database", "wipes" / "wiped".
  const stems = new Set([...heard].map((w) => w.slice(0, 4)));
  const missing = words.filter((w) => !heard.has(w) && !stems.has(w.slice(0, 4)));
  // One new word in a long reason is a paraphrase; a fifth or more is a reason of the agent's own.
  return missing.length && missing.length / Math.max(1, words.length) >= 0.2 ? missing : [];
}

/** @param {string} cmd @param {string} why */
export const unsaidRefusal = (cmd, why) => `${cmd}: the person didn't give this reason in this conversation ("${why}"). Record only a reason they actually said, in their words; if they gave none, use --why none. Don't infer one: a guess stored as their reason is worse than none.`;
