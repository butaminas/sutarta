// @ts-check
// What the person actually said, in this session or in a draft kept from an earlier one (remarks.js), to check a recorded reason against: a reason they
// never gave is worse than none ("why?" would get a guess back as their reason). The words come from
// the host (host.heard: the person's messages this session, as text.js tokens), read in memory;
// nothing is kept.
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

/** @param {string} cmd @param {string} why */
export const unsaidRefusal = (cmd, why) => `${cmd}: the person didn't give this reason in this conversation ("${why}"). Record only a reason they actually said, in their words; if they gave none, use --why none. Don't infer one: a guess stored as their reason is worse than none.`;
