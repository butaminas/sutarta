// @ts-check
// What a random-looking string is, by what stands around it in the person's own files (secrets.js, splitGuesses).
// The rules, in this order:
//   1. Named: right after the word "id", or after a word for a hash when it is one, it is what that says.
//   2. Placed: inside a link or a path, after a folder with a name, or as a file's name, it is an id.
//   3. A secret word on its line, or in the label, heading or table header it belongs to, makes it a secret.
//   4. A UUID with words around it is a UUID.
//   5. Anything else is a guess, and so is one that is named or placed as an id and called a secret as well.
import { randomPart, wordLike } from './secrets.js';

/** 'secret': taken out. 'plain': left without a word. 'unsure': left, and asked about (guess.js). @typedef {'secret'|'plain'|'unsure'} Standing */

const SECRET = /^(?:passwords?|passwd|passphrase|passcode|pwd|pw|secrets?|tokens?|credentials?|creds|bearer|apikeys?|keys?)$/;
const HASH = /^(?:commits?|sha\d*|md\d|checksums?|digests?|hash|hashes|revision|rev)$/;

/** @param {string} text @returns {string[]} */
const words = (text) => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\b(sha|md)[-_ ]?(\d+)\b/gi, '$1$2').toLowerCase().match(/[a-z]+(?:\d+(?![a-z0-9]))?/g) || [];
// Links and paths are places, not words said about the string.
const PLACES = /\S*[/\\]\S*/g;
/** @param {string} text */
const callsSecret = (text) => words(text.replace(PLACES, ' ')).some((w) => SECRET.test(w));

const MARKUP = /[*~`"']+|(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g;
/** @param {string} l */
const bare = (l) => l.replace(/^[\s>]*(?:[-*+]\s+(?:\[[ x]\]\s+)?|\d+[.)]\s+)?/, '').replace(MARKUP, '').trim();
const FENCE = /^\s*(?:>\s*)*(?:```|~~~)/;
const COMMENT = /^\s*(?:#|\/\/|--|;|<!--|\/\*)\s*\S/;
/** @param {string} l */
const indent = (l) => /^[\s>]*/.exec(l)?.[0].replace(/\t/g, '    ').length || 0;
/** @param {string} l @returns {string|null} */
const heading = (l) => /^\s{0,3}#{1,6}\s+(.*?)[\s#]*$/.exec(l)?.[1] ?? /^\s*(?:\*\*|__)([^*_]+)(?:\*\*|__):?\s*$/.exec(l)?.[1] ?? null;
const RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-*:?\s*)*\|?\s*$/;
/** @param {string} row */
const cells = (row) => row.replace(/^\s*\|/, '').split(/(?<!\\)\|/);

// The labels that reach line i from above, the closest first: a table's header for the column, what introduces a
// code block or a list, a parent key, a comment, the sentence it goes on from, and last the section's heading.
/** @param {string[]} lines @param {number} i @param {number} col where the string starts @param {boolean} fenced in a code fence @returns {string[]} */
function above(lines, i, col, fenced) {
  /** @type {string[]} */
  const labels = [];
  const MAX = 60;
  if (lines[i].includes('|')) {
    let k = i - 1;
    while (k > 0 && i - k < 200 && lines[k].includes('|') && !RULE.test(lines[k])) k--;
    if (k > 0 && RULE.test(lines[k])) labels.push(cells(lines[k - 1])[cells(lines[i].slice(0, col)).length - 1] || '');
  }
  let at = i, depth = indent(lines[i]);
  if (fenced) {
    let open = i;
    while (open > 0 && !FENCE.test(lines[open])) open--;
    for (let k = i - 1; k > open && i - k < MAX; k--) {
      const l = lines[k];
      if (k === i - 1 && COMMENT.test(l)) labels.push(bare(l));
      else if (l.trim() && indent(l) < depth) { depth = indent(l); labels.push(bare(l)); }
    }
    at = open;
    let k = open - 1;
    while (k >= 0 && !lines[k].trim()) k--;
    if (k >= 0 && heading(lines[k]) === null && !FENCE.test(lines[k])) { labels.push(bare(lines[k])); at = k; }
    depth = indent(lines[at]);
  } else if (i > 0 && !words(lines[i].slice(0, col)).length && lines[i - 1].trim() && heading(lines[i - 1]) === null && !RULE.test(lines[i - 1]) && !/^\s*(?:[-*+]|\d+[.)])\s/.test(lines[i])) {
    labels.push(bare(lines[i - 1])); // wrapped: "the token is⏎x", a definition's term
  }
  let introduced = false;
  for (let k = at - 1; k >= 0 && at - k < 2000; k--) {
    const l = lines[k];
    if (!l.trim()) continue;
    if (FENCE.test(l)) { do k--; while (k >= 0 && !FENCE.test(lines[k])); introduced = true; continue; }
    const head = heading(l);
    if (head !== null) { labels.push(head); break; }
    if (introduced || at - k > MAX) continue;
    if (indent(l) < depth || (/:[*_\s]*$/.test(l) && indent(l) <= depth)) { labels.push(bare(l)); depth = indent(l); introduced = depth === 0; } else if (!/^[\s>]*(?:[-*+]|\d+[.)]|\|)\s/.test(l)) introduced = depth === 0;
  }
  return labels;
}

// Does a label say that a string is an id, or its hash? By its last word, right before it ("id 7: x" is not one).
/** @param {string} label @param {string} value */
function named(label, value) {
  const said = label.replace(PLACES, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/\b(sha|md)[-_ ]?(\d+)\b/gi, '$1$2');
  const last = (/([a-z]+\d*)[^a-z0-9]*(?:(?:is|was|the|a|to|at|in)[^a-z0-9]+)*$/i.exec(said)?.[1] || '').toLowerCase();
  return /^ids?$/.test(last) || (HASH.test(last) && /^[0-9a-f]{32,128}$/i.test(value)) || /\bsha-?\d{3}-$/i.test(label);
}

// A name of letters, as folders have: not what a random string happens to hold between two slashes.
const NAME = /^[@.~]*(?:[A-Z]?[a-z]{3,}|[A-Z]{4,})(?:[-_.](?:[A-Z]?[a-z]+|\d{1,4}))*$/;
// In a link: right after a folder with a name, or as an "…id" of its query. In a path: after such a folder, with only
// words and numbers for the others. A base64 key can begin with abc/ by chance, so where the string has capitals the
// name needs five letters.
// Or as a file's name. A link or a path that says secret itself is no such place.
/** @param {string} line @param {number} start @param {number} end @param {string} part the random part of what stands there @returns {boolean} */
function placed(line, start, end, part) {
  let from = start, to = end;
  while (from > 0 && !/[\s"'`<>()|,]/.test(line[from - 1])) from--;
  while (to < line.length && !/[\s"'`<>()|,]/.test(line[to])) to++;
  const whole = line.slice(from, to), link = /[a-z][a-z0-9+.-]*:\/\//i.exec(whole);
  if (words(whole.split(part).join(' ')).some((w) => SECRET.test(w))) return false;
  if (/^(?:\.[a-z][a-z0-9]{0,7}){1,2}(?![\w-]|\.\w)/.test(line.slice(end))) return true;
  const [address, ...query] = (link ? whole.slice(link.index + link[0].length) : whole).split(/[?#]/);
  const folders = address.split(/[/\\]/), at = folders.findIndex((f) => f.includes(part));
  if (at < 0) return query.some((q) => q.split('&').some((p) => p.includes(part) && /^(?:\w*[_-])?id=|^\w*Id=/.test(p)));
  if (link) return at > 1 && NAME.test(folders[at - 1]);
  const least = /[A-Z]/.test(part) ? 5 : 3;
  return folders.slice(0, at).some((f) => f.length >= least && NAME.test(f)) && folders.every((f, k) => k === at || f.split(/[-_.@~]+/).every((w) => !w || wordLike(w)));
}

const NEAR = 400;
// The text last looked at, by line: where each starts, and whether it is inside a code fence.
let seen = { text: '', lines: [''], starts: [0], fenced: [false] };
/** @param {string} text */
function byLine(text) {
  if (seen.text === text) return seen;
  const lines = text.split('\n'), starts = [], fenced = [];
  let at = 0, open = false;
  for (const l of lines) { starts.push(at); fenced.push(open); at += l.length + 1; if (FENCE.test(l)) open = !open; }
  return (seen = { text, lines, starts, fenced });
}

const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/i;
// text: the whole file. start, end: where the string stands in it. random: does a text look random?
/** @param {string} text @param {number} start @param {number} end @param {(value: string) => boolean} random @returns {Standing} */
export function standing(text, start, end, random) {
  const { lines, starts, fenced } = byLine(text);
  let i = 0, high = starts.length - 1;
  while (i < high) { const mid = (i + high + 1) >> 1; if (starts[mid] <= start) i = mid; else high = mid - 1; }
  // On a very long line (a minified file, a log) only what is near.
  const col = start - starts[i], cut = Math.max(0, col - NEAR), line = lines[i].slice(cut, col + end - start + NEAR);
  const from = col - cut, to = from + end - start, token = line.slice(from, to), part = randomPart(token);
  // What the string is glued to counts as said before or after it: NAME=x, --token=x.
  const own = from + token.indexOf(part), before = line.slice(0, own), after = line.slice(own + part.length);

  const over = above(lines, i, col, fenced[i]);
  const label = before.split(/[|;,(]/).pop() || '';
  const isId = named(words(label).length ? label : over[0] || '', part) || placed(line, from, to, part);
  const isSecret = callsSecret(before) || callsSecret(after) || over.some(callsSecret);
  if (isId) return isSecret ? 'unsure' : 'plain';
  if (isSecret) return 'secret';
  return UUID.test(token) && !random(token.replace(UUID, '')) && !/:\/\/\S*$/.test(before) ? 'plain' : 'unsure';
}
