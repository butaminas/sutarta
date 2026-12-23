// @ts-check
// Ordinary page and document links hold a long id that reads like a random string. This table says where:
// one row per site, with the whole host and the one place in the link where that id stands. Such an id is
// left out of the "looks random" check, and of nothing else: .env values, known key shapes, passwords in
// the address and named secrets are still looked for everywhere, and so is a random string anywhere else
// in the same link. A host or a shape that isn't here is treated as before: a long random path is removed.
// Not for links that act on being opened or called: webhooks, invites, resets, signed files.
import { secretEnvName } from './secrets.js';

const UUID = '[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}';
const HEX32 = '[0-9a-f]{32}', SHA = '[0-9a-f]{40}';
// What may follow an id: the end, the next part of the link, or the punctuation of the text around it.
const END = String.raw`(?=$|[/?#&.,;:!)\]}*|\\])`;
/** @param {string} before @param {string} id */
const at = (before, id) => new RegExp(`(${before})(?:${id})${END}`, 'y');
/** @param {string} before @param {string} id */
const more = (before, id) => new RegExp(`(${before})(?:${id})${END}`, 'g');

// page: the id in the path, from the start of the link. also: ids of the page's own in its query or fragment.
/** @type {{ page: RegExp, also?: RegExp }[]} */
const PAGES = [
  { page: at('https://claude\\.ai/(?:(?:public/|code/)?artifacts?|share|chat|project)/', UUID) },
  { page: at('https://claude\\.ai/code/', 'session_[A-Za-z0-9]{20,30}') },
  // A commit, also as the version of a file (a permalink) or both ends of a comparison.
  { page: at('https://github\\.com/[\\w.-]+/[\\w.-]+/(?:commits?|blob|tree|blame|raw|compare|pull/\\d+/(?:commits|changes|files))/', `${SHA}(?:\\.{2,3}${SHA})?`), also: more('#', `diff-[0-9a-f]{64}(?:[LR]\\d+(?:-[LR]\\d+)?)?`) },
  { page: at('https://github\\.com/[\\w.-]+/[\\w.-]+/(?:pull|issues)/', '\\d+'), also: more('#', 'diff-[0-9a-f]{64}(?:[LR]\\d+(?:-[LR]\\d+)?)?|(?:issuecomment|pullrequestreview)-\\d+') },
  { page: at('https://gist\\.github\\.com/[\\w-]+/', HEX32) },
  { page: at('https://gitlab\\.com/(?:[\\w.-]+/)+-/(?:commits?|blob|tree|blame|raw|compare)/', `${SHA}(?:\\.{2,3}${SHA})?`) },
  { page: at('https://(?:www\\.notion\\.so|notion\\.so|[\\w-]+\\.notion\\.site|app\\.notion\\.com/p)/(?!invite/|signed/|team/|[^?#]*[0-9a-f]{32}[^?#]+[0-9a-f]{32})(?:[\\w-]+/)?(?:[\\w%.-]*-)?', HEX32), also: more('[?&][vp]=|#', HEX32) },
  // A document's id starts with 0 or 1; a form's public address with 1FAIpQL.
  { page: at('https://docs\\.google\\.com/(?:document|spreadsheets|presentation|forms)/(?:u/\\d/)?d/(?:e/(?=1FAIpQL))?', '[01][\\w-]{24,70}') },
  { page: at('https://drive\\.google\\.com/(?:file/d|drive/(?:u/\\d/)?folders)/', '[01][\\w-]{16,60}') },
  { page: at('https://(?:www\\.)?figma\\.com/(?:design|file|board|proto|slides|make)/', '[A-Za-z0-9]{22}(?:/branch/[A-Za-z0-9]{22})?'), also: more('[?&]t=', '[A-Za-z0-9]{16}-\\d') },
  // A message: the channel and the time it was sent.
  { page: at('https://[\\w-]+\\.slack\\.com/archives/', '[CDG][A-Z0-9]{8,12}/p\\d{16}') },
  { page: at('https://(?:[\\w-]+\\.)?sentry\\.io/(?:organizations/[\\w-]+/)?issues/\\d+/events/', HEX32) },
  { page: at('https://(?:www\\.)?loom\\.com/share/', HEX32), also: more('[?&]sid=', UUID) },
  { page: at('https://(?:www\\.|music\\.)?youtube\\.com/', 'watch|playlist'), also: more('[?&]list=', '(?:PL|UU|OL|RD|LL|FL)[\\w-]{10,41}') },
];

const LINK = /(?<![a-z0-9+.-])[a-z0-9+.-]+:\/\/[^\s"'`<>]+/gi;

// A query or fragment name that says its value lets someone in (token, sig, code, authkey).
/** @param {string} name */
const opens = (name) => secretEnvName(name.replace(/-/g, '_')) || /^(?:.*[_-])?(?:sig|code|jwt|ticket|session|access)$/i.test(name);
/** @param {string} link */
const named = (link) => [...link.matchAll(/[?&#;]([\w.-]+)=/g)].some((q) => opens(q[1]));

// The links in a text that let whoever has them in: with a password in the address or a parameter whose name
// says so, or one that acts on being opened or called (a webhook, an invite, a reset, a private feed).
// A random string there is no guess (secrets.js).
const ACTS = /^(?:(?:web)?hooks?|webhookb?\d*|incomingwebhook|(?:\w+_)?invit(?:e|es|ation|ations)|(?:password-?)?reset.*|magic.*|verify.*|confirm.*|activate.*|signed|macros|private-.*|bot\d+:.*)$/i;
// Links that only touch (|a|b|, a,b) are judged one by one; one in another's query counts with it, and alone.
/** @param {string} run @returns {[number, string][]} */
function each(run) {
  /** @type {[number, string][]} */
  const out = [];
  let from = 0;
  for (const piece of run.split(/(?<=[|)\],;*}\\!(\[{])(?=[a-z0-9+.-]+:\/\/)/i)) {
    // At most a few links stand in each other's queries.
    for (const m of [...piece.matchAll(/(?<![a-z0-9+.-])[a-z0-9+.-]+:\/\//gi)].slice(0, 8)) out.push([from + m.index, piece.slice(m.index)]);
    from += piece.length;
  }
  return out;
}
/** @param {string} text @returns {[number, number][]} */
export function opensAt(text) {
  /** @type {[number, number][]} */
  const out = [];
  for (const m of text.matchAll(LINK)) for (const [from, url] of each(m[0])) {
    const [, host, rest] = /^[^/]*\/\/(?:[^/?#@]*@)?([^/?#]*)([^?#]*)/.exec(url) || ['', '', ''];
    const acts = [...host.split('.'), ...rest.split('/')].some((part) => ACTS.test(part)) || /^hc-ping\.com$/i.test(host) || /\/services\/T[A-Z0-9]+\/B/.test(rest);
    if (acts || /^[^/]*\/\/[^/?#@]*:[^/?#@]+@/.test(url) || named(url)) out.push([m.index + from, m.index + from + url.length]);
  }
  return out;
}

// What follows the page's id and is still this link: the rest of the path, one query, one fragment. Another
// link touching it, or in its query, is not: a second "?" or "#", a "|", ")", "," or "]", the next "https://".
const OWN = /^[\p{L}\p{N}_/.~%+@:=&-]*(?:\?[\p{L}\p{N}_/.~%+@:=&-]*)?(?:#[\p{L}\p{N}_/.~%+@:=&-]*)?/u;
/** @param {string} rest */
const ownEnd = (rest) => {
  const own = /** @type {RegExpExecArray} */ (OWN.exec(rest))[0].length, next = rest.search(/(?<![a-z0-9+.-])[a-z0-9+.-]+:\/\//i);
  return next < 0 ? own : Math.min(own, next);
};

// The text with the ids of known page links blanked out, same length, for the "looks random" check.
/** @param {string} text */
export function withoutPageIds(text) {
  // Whole links, left to right: one inside another link's query is that link's, not a page of its own.
  return text.replace(LINK, (url) => {
    for (const { page, also } of PAGES) {
      page.lastIndex = 0;
      const m = page.exec(url);
      if (!m) continue;
      const rest = url.slice(m[0].length);
      if (named(rest)) return url;
      const blank = (/** @type {string} */ whole, /** @type {string} */ before) => before + ' '.repeat(whole.length - before.length);
      const end = ownEnd(rest);
      return blank(m[0], m[1]) + (also ? rest.replace(also, (whole, before, from) => (from + whole.length <= end ? blank(whole, before) : whole)) : rest);
    }
    return url;
  });
}
