// @ts-check
// Plain-text heuristics, no model: does a message carry something meant to last (a cue), are two rule
// lines on the same topic, and does a line belong somewhere other than an always-loaded file?
//
// They only decide *when to remind* the agent and *when to ask it to reconsider*. The agent does the
// understanding. A miss costs a reminder; a false alarm costs one extra turn, so the strong cues are
// kept narrow and every refusal can be overridden by repeating the edit.

// --- cues in the person's message ----------------------------------------------------------------

// Prohibitions and holds: "don't touch X until Y", "just for today: leave X alone".
const HOLD_VERB = /\b(?:do(?:n'?t| not) (?:touch|change|edit|modify|update|bump|upgrade|commit|merge|deploy|push)|hold off|leave\b[^.!?]{0,60}\balone|stay (?:away|out) (?:from|of)|keep (?:out of|away from|your hands off)|hands off|(?:is|are|stays?) frozen|freeze)\b/i;
const HOLD_LIMIT = /\b(?:until|till|unless|while)\b|\b(?:just |only )?for (?:today|tonight|now|the (?:day|week|moment|time being)|this (?:week|sprint|release))\b|\b(?:today|tonight|this week) only\b/i;

export const STRONG = [
  /\bfrom (?:now|here|today|this point) on(?:wards?)?\b|\bgoing forward\b|\bhenceforth\b/i,
  /(?:^|[.;:,]\s*)in (?:the )?future\b(?! (?:versions?|releases?|work|iterations?|PRs?))|\bin (?:the )?future[,:]/i,
  /\b(?:we|i|they|[A-Z][\w-]+ and (?:i|me))(?:\s+have|'ve)?(?:\s+just|\s+all|\s+finally)?\s+(?:agreed|decided|settled on)\b/i,
  /\b(?:it(?:'s| is| was| has been)|was|been) (?:agreed|decided|settled)\b/i,
  /\bwhenever\b(?! (?:you(?:'re| are) ready|possible|you can|convenient))|\b(?:every|each) time\b/i,
  /(?:^|[.;:,]\s*|\b(?:and|so|thing)\s+)for (?:every|each) [\w-]+(?: [\w-]+)?\s*[:,]/i,
  /\b(?:every|each|any new|all new) (?:[\w-]+ ){1,4}?(?:must|needs?|gets?|has to|have to|should|requires?|comes? with|goes? through)\b/i,
  /(?:^|[.!?;:]\s+|\b(?:please|we|you|and|but|so|says?|said)\s+)(?:to )?(?:always|never)\b(?! mind\b)/i,
  /\bwe (?:no longer|only ever|always|never)\b/i,
  /\byou (?:missed|forgot|skipped|ignored|keep (?:doing|forgetting|breaking|adding|using))\b/i,
  /\b(?:i|we) (?:already )?(?:told|asked) you\b|\bnot again\b|\bhow many times\b|\bstop (?:doing|using|adding|running|touching|writing)\b/i,
  /\bremember(?: that|:)|\bfor the record\b|\bmake a note\b|\bfor future reference\b|\bone more thing for\b/i,
  // A rule for a while, not only for this task: "just for today I keep commits to one file".
  /\b(?:just|only) for (?:today|tonight|this week|the rest of the (?:day|week))\b|\b(?:today|tonight|this week) only\b/i,
];

export const SOFT = [
  /\b(?:like|as) i (?:said|mentioned|told you)\b|\bi already (?:said|told)\b/i,
  /\b[A-Z][a-zāēīūčšžģķļņ]+ (?:said|says|mentioned|wants|asked|decided|insists|prefers|needs)\b/,
  /\b(?:must(?: not|n't)?|have to|has to|not allowed|forbidden|no more|no new)\b/i,
  /\b(?:convention|policy|rule|standard|guideline)s?\b/i,
  /\b(?:oh,? and|by the way|btw|fyi|heads[- ]up|one more thing|unrelated)\b/i,
  /\b(?:in|around) here\b|\b(?:in|for|on) this (?:repo|repository|project|codebase)\b/i,
  /\bwe (?:don't|do not|usually|prefer)\b|\bany ?time\b/i,
  /\bnote that\b|\bkeep in mind\b|\bbear in mind\b/i,
];

/** @param {string} prompt */
export function sentences(prompt) {
  return String(prompt).split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
}

// A question, also one without its "?": "Explain why we never use axios." asks; it records nothing.
const ASKS = /^\s*(?:why|how come|who (?:decided|said|agreed)|what(?:'s| is| was| did| do| does| are)\b|(?:do|did|does|have|are|is) (?:we|you|they|i)\b|(?:can|could|would) you (?:explain|tell|remind|show|check)|explain (?:why|how|what)|tell me (?:why|what|how|who)|remind me\b|show me\b)/i;
/** @param {string} s */
const isQuestion = (s) => /\?\s*$/.test(s) || ASKS.test(s);

// 'strong' | 'soft' | 'none'. Questions record nothing; a bare "don't" (a task instruction) matches
// nothing; a prohibition only counts with a limit ("until", "for today") or as a soft cue.
/** @param {string} prompt @returns {'strong'|'soft'|'none'} */
export function cue(prompt) {
  /** @type {'soft'|'none'} */
  let level = 'none';
  for (const s of sentences(prompt)) {
    if (isQuestion(s)) continue;
    if (STRONG.some((re) => re.test(s))) return 'strong';
    if (HOLD_VERB.test(s)) { if (HOLD_LIMIT.test(s)) return 'strong'; level = 'soft'; continue; }
    if (SOFT.some((re) => re.test(s))) level = 'soft';
  }
  return level;
}

// The non-question sentences of a prompt (for matching against recorded lines).
/** @param {string} prompt */
export function statements(prompt) { return sentences(prompt).filter((s) => !isQuestion(s)); }

// Does the prompt ask why something is done a certain way?
export const WHY = /^\s*(?:why\b|how come\b|who decided\b|what(?:'s| is) the reason\b)/i;

// --- messages a tool wrote -----------------------------------------------------------------------

// Only what can be named exactly is a tool's, and only its own part; when in doubt it is the person's.
// Solo's timer types one tagged line into a session; Paseo's notes come in an element of their own.
// What a host injects by itself is for its adapter to name.
const TIMER_LINE = /^[ \t]*\[Solo timer #\d+\].*(?:\n|$)/gm;
const TOOL_ELEMENTS = /<(paseo-system)(?:\s[^<>]*)?>[\s\S]*?<\/\1>/g;

// The message without them: as it was when none is in it.
/** @param {string} text */
export function withoutToolText(text) {
  const s = String(text || '');
  const own = s.replace(TOOL_ELEMENTS, '\n').replace(TIMER_LINE, '');
  return own === s ? s : own.trim();
}
// Paseo puts a marker behind each message an agent, a schedule or a notice of its own sends into a session, with the length
// of the text it is about. A person's message gets one (user-message) when it holds such a marker itself, or goes out with
// others. Only what a person wrote: '' when none of it is, all of it unless markers account for every character, so that
// a marker someone quotes hides nothing they said.
const MARKER = /^<paseo-message((?: +[a-z-]+="[^"<>]*")+) *\/>$/;
/** The parts of a message that markers account for, to the last character; null: a person's, as it stands. @param {string} text @returns {{ kind: string, id: string, title: string, text: string }[]|null} */
function marked(text) {
  /** @type {{ kind: string, id: string, title: string, text: string }[]} */
  const parts = [];
  let rest = text.trimEnd();
  if (!rest.endsWith('/>')) return null;
  while (rest) {
    const at = rest.lastIndexOf('\n\n<paseo-message ');
    const marker = at < 0 ? null : MARKER.exec(rest.slice(at + 2));
    const field = (/** @type {string} */ name) => new RegExp(` ${name}="([^"]*)"`).exec(marker?.[1] || '')?.[1] || '';
    const start = at - Number(field('length') || NaN);
    if (!(start >= 0) || !field('kind') || (start > 0 && rest[start - 1] !== '\n')) return null;
    parts.unshift({ kind: field('kind'), id: field('source-agent-id'), title: field('source-agent-title'), text: rest.slice(start, at) });
    rest = rest.slice(0, start).trimEnd();
  }
  return parts;
}
/** @param {string} text */
export function personWrote(text) {
  const all = String(text || ''), parts = marked(all);
  return parts ? parts.filter((p) => p.kind === 'user-message').map((p) => p.text).join('\n') : all;
}
// Where a sentence starts and ends, by its signs alone: the ends of the text and of a line, what ends a sentence in any
// script, a quote that opens or closes, a mark of a list. No word of any language counts.
const TERM = '[\\p{Sentence_Terminal}…‥]', QUOTE = '\\p{Quotation_Mark}', CLOSED = `(?:${QUOTE}|[)\\]*_\`~])*`;
const MARK = '(?:[-*+•·‣◦▪●○■□–—>#]+|\\[[ xX]?\\]|(?:\\d{1,3}|\\p{L})[.)])';
const STARTS = new RegExp(`(?:^|\\n|${TERM}${CLOSED}\\s+|(?![.!?])${TERM}${CLOSED}\\s*|(?<![\\p{L}\\p{N}])${QUOTE}|[\\p{Pi}「『《]|«\\s)$|(?:^|\\n)\\s*(?:${MARK}\\s+)+$|(?:^|\\n)\\s+$`, 'u');
const ENDS = new RegExp(`^(?:[*_\`~]*[^\\S\\n]*(?:$|\\n)|[^\\S\\n]*${TERM}+${CLOSED}(?:$|\\s)|[^\\S\\n]*(?![.!?])${TERM}|${QUOTE}(?![\\p{L}\\p{N}])|[」』》]|\\s»)`, 'u');
const LISTED = new RegExp(`(?:^|\\n)\\s*(?:${MARK}\\s+)+$`, 'u');
const EDGES = [new RegExp(`^(?:\\s|${QUOTE}|${MARK}\\s)+`, 'u'), new RegExp(`(?:\\s|${QUOTE}|${TERM}|[*_\`~])+$`, 'u')];
const ASKED = /^[^\p{L}\p{N}]*?[?？﹖؟⁇⁈⁉‽՞፧⸮]/u;
// "etc. only when", "docs... not yet": behind a full stop in the line, a small letter goes on with the sentence, and so may a number.
const DOTS = '[.…‥．｡]', GOES_ON = [new RegExp(`${DOTS}${CLOSED}[^\\S\\n]+${CLOSED}$`, 'u'), new RegExp(`^[^\\S\\n]*${DOTS}+${CLOSED}[^\\S\\n]+${CLOSED}[\\p{Ll}\\p{Nd}]`, 'u')];
/** Do these words stand in the text as one or more whole sentences? Line breaks count in the text and not in the words. @param {string} text @param {string} words on one line */
export function wholeSentences(text, words) {
  const line = text.replace(/\n/g, ' '), core = words.replace(EDGES[0], ''), from = words.length - core.length, size = core.replace(EDGES[1], '').length;
  for (let at = size ? line.indexOf(words) : -1; at >= 0; at = line.indexOf(words, at + 1)) {
    const a = at + from, z = a + size;
    if ((/^\p{Ll}/u.test(core) && GOES_ON[0].test(text.slice(Math.max(0, a - 200), a)) && !LISTED.test(text.slice(Math.max(0, a - 200), a))) || GOES_ON[1].test(text.slice(z))) continue;
    if (STARTS.test(text.slice(Math.max(0, a - 200), a).replace(/^/, a > 200 ? 'x' : '')) && ENDS.test(text.slice(z)) && !ASKED.test(text.slice(at + words.length))) return true; // a question is no question without its sign
  }
  return false;
}
/** Does it hold a marker that can't be read: a line ending changed on the way, text added behind it? Then nobody can tell who wrote it. @param {string} text */
export const unreadMarker = (text) => /<paseo-message\b/i.test(text) && !marked(String(text));
/** What other agents wrote of it, each with its id. @param {string} text */
export const agentsWrote = (text) => (marked(String(text || '')) || []).filter((p) => p.kind === 'agent-message' && p.id);
// Kept text, its line breaks lost: surely all a tool's only when it is nothing but whole elements (what
// follows a timer's tag may be a line the person added).
/** @param {string} text */
export const onlyToolElements = (text) => !String(text).replace(TOOL_ELEMENTS, '').trim();

// --- topics ---------------------------------------------------------------------------------------

export const STOP = new Set(('a an the and or but if then else of to in on at by for from with without into over under as is are was were be been being it its this that these those there here we you i they he she them our your my me us not no do does did done dont can could should would will shall may might must have has had having just only also very more most some any all each every one two so than too out up down off about like e g eg etc via per use uses used using make makes made add adds added new get gets when where what which who why how yes ok please thanks now here').split(' '));

/** @type {Map<string, Set<string>>} */
const TOKEN_MEMO = new Map(); // one hook compares the same lines many times; the sets are never changed
/** @param {string} text @returns {Set<string>} */
export function tokens(text) {
  const key = String(text);
  const hit = TOKEN_MEMO.get(key);
  if (hit) return hit;
  if (TOKEN_MEMO.size > 5000) TOKEN_MEMO.clear();
  const out = new Set();
  TOKEN_MEMO.set(key, out);
  for (const w of String(text).toLowerCase().replace(/[`'’]/g, '').split(/[^a-z0-9]+/)) {
    if (w.length < 3 || STOP.has(w) || /^\d+$/.test(w)) continue;
    out.add(w.length > 5 ? w.slice(0, 5) : w.replace(/s$/, ''));
  }
  return out;
}

/** @param {Set<string>} a @param {Set<string>} b */
export function overlap(a, b) {
  let n = 0;
  for (const t of a) if (b.has(t)) n++;
  return { shared: n, ratio: n / Math.max(1, Math.min(a.size, b.size)) };
}

// A line the plugin wrote: "- <rule> — <who>, <YYYY-MM-DD>[: <why>]".
export const PROV = / — ([^—]{2,80}?), (\d{4}-\d{2}-\d{2})(?:: (.+))?$/;
/** @param {string} line */
export const rulePart = (line) => String(line).replace(/^\s*(?:[-*]|\d+\.)\s+/, '').replace(PROV, '').trim();

// At least three shared words, covering most of the shorter line and half of the longer one (so a
// short line like "run the tests with npm test" doesn't match every longer line about tests).
/** @param {string} a @param {string} b */
export function sameTopic(a, b) {
  const ta = tokens(rulePart(a)), tb = tokens(rulePart(b));
  const o = overlap(ta, tb);
  return o.shared >= 3 && o.ratio >= 0.6 && o.shared / Math.max(ta.size, tb.size) >= 0.5;
}
/** @param {string} a @param {string} b */
export function topicScore(a, b) { return overlap(tokens(rulePart(a)), tokens(rulePart(b))); }

// --- lines that belong elsewhere -------------------------------------------------------------------

// A line reduced to its words, for hashing (refuse-once keys, "is this the line sutarta place printed").
/** @param {string} s */
export const normLine = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// The person asks for a check of what goes into a commit ("a commit check", "a pre-commit hook", "check
// our commits before they go in"). Names the hook to the agent (session.js) and lets it be installed (cli.js).
export const COMMIT_ASK = /\bpre-?commit\b|\bcommit[- ](?:checks?|hooks?|guards?)\b|\b(?:check|guard|block|stop|hook)s?\b[^.?!\n]{0,40}\bcommit(?:s|ting)?\b/i;
