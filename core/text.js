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

// A likely candidate: a message in which something may be meant to last. Much wider than cue(): a hit
// decides nothing, it only means that the agent is asked, once, to save or to skip. So a miss here costs
// more than a false hit (one short "skip").
const LASTING = [
  /\b(?:always|never|ever again|agreed|agreement|decided|decision|settled|until|till|unless|whenever|every ?time|each time|any ?more|no longer|permanently|by default)\b/i,
  /\b(?:do(?:n[’']?t| not)|must(?:n[’']?t)?|should(?:n[’']?t)?|shall|have to|has to|supposed to|ought to|can(?:[’']?t|not) (?:have|be|go|use)|avoid|forbidden|not allowed|off[- ]limits|hands off)\b/i,
  /\b(?:from|as of) (?:now|here|today|tomorrow|this (?:point|week|month)|next \w+)\b|\bgoing forward\b|\bin (?:the )?future\b|\bnext time\b|\bfor now\b|\bfor the time being\b|\bremember\b|\bkeep in mind\b/i,
  // A time ("today only", "this week", "by friday"): holds for a while are said like this.
  /\b(?:(?:this|next) (?:week|month|sprint|release|quarter)|(?:by|on|before|after|til) (?:mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?|sun)(?:day)?|tomorrow|tonight|(?:only|just|for) today|today only|freeze|frozen)\b/i,
  // How a team speaks of its ways, and a reason given with it.
  /\b(?:rules?|policy|policies|conventions?|standards?|guidelines?|house style|our (?:way|style|habit)|the way we)\b/i,
  /\bwe(?:[’']re| are|[’']ve| have|[’']ll| will)? (?:use|using|do|don|keep|keeping|prefer|want|stick|stuck|moved|moving|switch|switched|switching|drop|dropped|dropping|stop|stopped|run|put|write|call|name|only|all|usually|no)\b/i,
  /\bstop (?:\w+ing)\b|\b(?:leave|keep) (?:\S+ ){1,6}?(?:alone|as (?:it|they|is)|out of|away)\b|\b(?:stay|keep) (?:out|away|off)\b/i,
];
// A sentence that only asks. "Could you leave the header alone until Friday?" asks for something: it counts.
const ONLY_ASKS = /^\s*(?:(?:and|so|but|ok|okay|hey|hi|also)[,\s]+)*(?:why|how|what|when|where|which|who|is|are|was|were|do|does|did|has|have|should|am)\b[^?]*\?\s*$/i;

// The person correcting the agent (only meaningful after something was done).
const CORRECTS = [
  /^\s*(?:no|nope|nah|wrong|stop|wait|hold on|hmm+|ugh|argh|hey|again|oops|not (?:that|this|like|there|what|quite))\b/i,
  /\b(?:that|this|it)(?:[’']s| is| was)(?: \w+)? (?:wrong|not (?:right|what|how|it|where|the)|incorrect|broken|backwards)\b|\bnot what (?:i|we)\b|\b(?:isn|wasn)[’']?t (?:right|what|how)\b/i,
  /\bi (?:said|meant|told|asked|wanted|didn[’']?t (?:ask|say|mean|want))\b|\b(?:like|as) i (?:said|mentioned|told)\b/i,
  /\byou (?:(?:just|also|still|again|already) )?(?:missed|forgot|skipped|ignored|broke|removed|deleted|changed|put|used|added|left|touched|shouldn|should(?:n[’']?t)? have|didn|did not|weren|were (?:not |supposed))\b|\bwhy (?:did|are|do|would|have) you\b/i,
  /\b(?:undo|revert|roll (?:it|that|this) back|(?:put|change|move|bring) (?:it|that|this|them|those) back|take (?:it|that|this|them|those) out)\b/i,
  /\b(?:instead|rather|actually|should(?:n[’']?t)? (?:be|have been)|belongs?)\b/i,
];

/**
 * May this message hold something for later sessions? after: something was done earlier in the session
 * (there is something to correct).
 * @param {string} prompt @param {{ after?: boolean }} [opts] @returns {'rule'|'correction'|null}
 */
export function candidate(prompt, { after = false } = {}) {
  if (after && CORRECTS.some((re) => sentences(prompt).some((s) => re.test(s)))) return 'correction';
  if (cue(prompt) !== 'none') return 'rule';
  return sentences(prompt).some((s) => !ASKS.test(s) && !ONLY_ASKS.test(s) && LASTING.some((re) => re.test(s))) ? 'rule' : null;
}

// The non-question sentences of a prompt (for matching against recorded lines).
/** @param {string} prompt */
export function statements(prompt) { return sentences(prompt).filter((s) => !isQuestion(s)); }

// Does the prompt ask why something is done a certain way?
export const WHY = /^\s*(?:why\b|how come\b|who decided\b|what(?:'s| is) the reason\b)/i;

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

// Does a sentence of the person's message touch a recorded line?
/** @param {string} sentence @param {string} line */
export function touches(sentence, line) {
  const o = overlap(tokens(sentence), tokens(rulePart(line)));
  return o.shared >= 2 && o.ratio >= 0.4;
}

// --- lines that belong elsewhere -------------------------------------------------------------------

// Temporary: it will end, so a line in a project file (which never ends) is the wrong home.
const TEMP_WORDS = /\bfor (?:now|today|tonight|this (?:week|sprint|release|iteration)|the (?:moment|time being))\b|\btemporar(?:y|ily)\b|\b(?:today|tomorrow|this week) only\b|\bfor the next \w+/i;
// A line that ends: plainly temporary ("for today"), or hands-off with a condition ("don't touch
// footer/ until the branch is merged"). A bare "until" doesn't count: "No new axios calls until the
// dependency audit; use fetch" is a convention with a reason, and refusing it would push a lasting
// decision into a hold.
/** What is asked of a pattern here (TEMP is two of them). @typedef {{ test: (s: string) => boolean, exec: (s: string) => RegExpExecArray|null }} Pattern */
/** @type {Pattern} */
export const TEMP = { test: (s) => TEMP_WORDS.test(s) || (HOLD_VERB.test(s) && /\b(?:until|till)\b/i.test(s)),
  exec: (s) => TEMP_WORDS.exec(s) || (HOLD_VERB.test(s) ? /\b(?:until|till)\b/i.exec(s) : null) };
// One moment: "before every commit", "after a deploy".
// Only moments a command marks, which the plugin can catch (not 'before merging': that happens on a server).
export const MOMENT = /\b(?:before|after|prior to)\s+(?:(?:any|every|each|a|an|the|you|we)\s+)?(?:commit|push|deploy|releas|tag|publish)\w*/i;
// One kind of task: "for every release", "when cutting a version".
export const TASK = /\b(?:for|on|with|in) (?:every|each|any) (?:release|deploy\w*|hotfix|migration|pull request|pr|merge|tag|version bump)\b|\b(?:when(?:ever)?|every time|each time) (?:(?:you|we|i|someone) )?(?:cut|releas|deploy|publish|ship|tag)\w*/i;

// A line reduced to its words, for hashing (refuse-once keys, "is this the line sutarta place printed").
/** @param {string} s */
export const normLine = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** @param {Pattern} re @param {string} text */
export function matched(re, text) { const m = re.exec(text); return m ? m[0] : null; }
