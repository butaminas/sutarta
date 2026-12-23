// @ts-check
// Does what stands around a random-looking string in the person's own files call it a secret? A secret word
// on its line, or in the label, heading or table header it belongs to (secrets.js, splitGuesses). Nothing here says
// that a string is harmless: that can't be told from the text, so the agent is asked to judge it (guess.js).

import { randomPart, secretWord } from './secrets.js';

/** @param {string} text @returns {string[]} */
const words = (text) => text.replace(/([a-z0-9])([A-Z])|([A-Z])(?=[A-Z][a-z])/g, '$1$3 $2').toLowerCase().match(/[a-z]+/g) || [];
// Links and paths are places, not words said about the string. One ends where a value or a tag begins.
const PLACES = /[^\s:=<>|"'`]*[/\\][^\s:=<>|"'`]*/g;
// Two words with a slash between them are a label (user/password), not a place.
const PAIR = /^[*_([]*([A-Za-z]+)\/([A-Za-z]+)[*_)\],.]*$/;
/** @param {string} text */
const withoutPlaces = (text) => text.replace(PLACES, (p) => PAIR.test(p) ? p.replace('/', ' ') : ' ');
const OPTION = /(?:^|\s)--?([A-Za-z][\w-]*)[\s=][\s="'`]*$/, SEPARATOR = /(?:[:=|>→—–]+|\s-)[\s"'`*_]*$/;
// What a text ends with when that names the string after it: an option (--auth x), or the last words before a
// colon, an arrow, a tag's end or a cell's ("Pass for staging: x").
/** @param {string} text @returns {string} */
function labelOf(text) {
  const t = text.slice(-200).replace(/\([^()]*\)/g, ''), option = OPTION.exec(t), sep = SEPARATOR.exec(t);
  if (option || !sep) return option?.[1] || '';
  const name = t.slice(0, sep.index).split(/[.,;:=|<>(){}[\]→—–]|\s-\s/).filter((x) => x.trim()).pop() || '';
  return words(name.replace(/\s(?:for|of|on|in|to|at)\s.*$/i, '')).slice(-3).join(' ');
}
/** @param {string} text @param {boolean} [before] does it stand before the string? */
function callsSecret(text, before = true) {
  const t = withoutPlaces(text);
  return words(t).some((w) => secretWord(w, false)) || (before && words(labelOf(t)).some((w) => secretWord(w, true)));
}

const MARKUP = /[*~`"']+|(?<![A-Za-z0-9])_+|_+(?![A-Za-z0-9])/g;
/** @param {string} l */
const bare = (l) => l.replace(/^[\s>]*(?:[-*+]\s+(?:\[[ x]\]\s+)?|\d+[.)]\s+)?/, '').replace(MARKUP, '').trim();
const FENCE = /^\s*(?:>\s*)*(?:`{3,}(?!.*`)|~~~)/; // not ```one line```
const COMMENT = /^\s*(?:#|\/\/|--(?![a-z])|;|<!--|\/\*)\s*\S/, SECTION = /^\s*\[[^\]]+\]+\s*$/;
/** @param {string} l */
const indent = (l) => /^[\s>]*/.exec(l)?.[0].replace(/\t/g, '    ').length || 0;
// The level and text of the heading in line k, if it is one; a line in bold is one below them all.
/** @param {string[]} lines @param {number} k @returns {[number, string]|null} */
function heading(lines, k) {
  const l = lines[k], under = /^(?:\s*>)*\s{0,3}(?:(=+)|-{2,})\s*$/.exec(lines[k + 1] || '');
  if (under && /[A-Za-z]/.test(l) && !/^[\s>]*(?:[-*+|]|\d+[.)])\s/.test(l) && k + 1 !== frontEnd(lines)) return [under[1] ? 1 : 2, l];
  const m = /^(?:\s*>)*\s{0,3}(#{1,6})\s+(.*?)[\s#]*$/.exec(l), bold = m ? null : /^\s*(?:\*\*|__)([^*_]+)(?:\*\*|__):?\s*$/.exec(l);
  return m ? [m[1].length, m[2]] : bold ? [7, bold[1]] : null;
}
/** Where the frontmatter ends: the line above that is no heading. @param {string[]} lines */
const frontEnd = (lines) => (lines[0].trim() === '---' ? lines.findIndex((l, k) => k > 0 && l.trim() === '---') : -1);
const RULE = /^\s*\|?\s*:?-{2,}:?\s*(?:\|\s*:?-*:?\s*)*\|?\s*$/;
/** @param {string} row */
const cells = (row) => row.replace(/^\s*\|/, '').split(/(?<!\\)\|/);

// The labels that reach line i from above, the closest first: a table's header for the column, what introduces a
// code block, a table or a list, a parent key, a comment, the sentence it goes on from, and last the headings it is under.
/** @param {string[]} lines @param {number} i @param {string} before what stands before the string in its line @param {boolean} fenced in a code fence @returns {string[]} */
function above(lines, i, before, fenced) {
  /** @type {string[]} */
  const labels = [];
  const MAX = 60;
  let block = -1; // the first line of the table or code block it is in
  if (before.includes('|') || lines[i].includes('|')) {
    let k = i - 1;
    while (k > 0 && i - k < 200 && lines[k].includes('|') && !RULE.test(lines[k])) k--;
    if (k > 0 && RULE.test(lines[k])) {
      block = k - 1;
      labels.push(`${cells(lines[block])[cells(before).length - 1] || ''}:`);
    }
  }
  let at = i, depth = indent(lines[i]);
  if (fenced) {
    let open = i;
    while (open > 0 && !FENCE.test(lines[open])) open--;
    // The nearest comment (all its lines) and the [section] cover what follows them.
    let comment = 'none', section = false;
    for (let k = i - 1; k > open && i - k < MAX; k--) {
      const l = lines[k], is = COMMENT.test(l) || (k === i - 1 && !words(before).length && /^\s*--/.test(l)); // --token \⏎x
      if (comment === 'here' && !is) comment = 'read';
      if (!section && SECTION.test(l)) { labels.push(bare(l)); section = true; }
      else if (is) { if (comment !== 'read' && !section) { labels.push(bare(l)); comment = 'here'; } }
      else if (l.trim() && indent(l) < depth) { depth = indent(l); labels.push(bare(l)); }
    }
    block = open;
  }
  if (block >= 0) {
    at = block;
    let k = block - 1;
    while (k >= 0 && !lines[k].trim()) k--;
    if (k >= 0 && heading(lines, k) === null && !FENCE.test(lines[k])) { labels.push(bare(lines[k])); at = k; }
    depth = indent(lines[at]);
  } else if (i > 0 && !words(before).length && lines[i - 1].trim() && heading(lines, i - 1) === null && !RULE.test(lines[i - 1]) && !/^\s*(?:[-*+]|\d+[.)])\s/.test(lines[i])) {
    labels.push(bare(lines[i - 1])); // wrapped: "the token is⏎x", a definition's term
  }
  let introduced = false, level = 8;
  for (let k = at - 1; k >= 0 && at - k < 2000; k--) {
    const l = lines[k];
    if (!l.trim()) continue;
    if (FENCE.test(l)) { do k--; while (k >= 0 && !FENCE.test(lines[k])); introduced = true; continue; }
    const head = heading(lines, k);
    if (head) { if (head[0] < level) labels.push(head[1]); level = Math.min(level, head[0]); introduced = true; continue; }
    if (introduced || at - k > MAX) continue;
    if (indent(l) < depth || (/:[*_\s]*$/.test(l) && indent(l) <= depth)) { labels.push(bare(l)); depth = indent(l); introduced = depth === 0; } else if (!/^[\s>]*(?:[-*+]|\d+[.)]|\|)\s/.test(l)) introduced = depth === 0;
  }
  return labels;
}

const NEAR = 400;
// The text last looked at, by line: a very long one cut short to read as a label, where each starts, and whether it is inside a code fence.
let seen = { text: '', lines: [''], short: [''], starts: [0], fenced: [false] };
/** @param {string} text */
function byLine(text) {
  if (seen.text === text) return seen;
  /** @type {number[]} */
  const starts = [];
  /** @type {boolean[]} */
  const fenced = [];
  const lines = text.split('\n'), short = lines.map((l) => (l.length > 2 * NEAR ? `${l.slice(0, NEAR)} ${l.slice(-NEAR)}` : l));
  let at = 0, open = false;
  lines.forEach((l, i) => { starts.push(at); fenced.push(open); at += l.length + 1; if (FENCE.test(short[i])) open = !open; });
  return (seen = { text, lines, short, starts, fenced });
}

// text: the whole file. start, end: where the string stands in it.
/** @param {string} text @param {number} start @param {number} end @returns {boolean} */
export function calledSecret(text, start, end) {
  const { lines, short, starts, fenced } = byLine(text);
  let i = 0, high = starts.length - 1;
  while (i < high) { const mid = (i + high + 1) >> 1; if (starts[mid] <= start) i = mid; else high = mid - 1; }
  const col = start - starts[i], at = col + end - start;
  // What the string is glued to counts as said before or after it: NAME=x, --token=x.
  const token = lines[i].slice(col, at), part = randomPart(token), own = col + token.indexOf(part);
  // Of a very long line (a minified file, a log) only what is near.
  return callsSecret(lines[i].slice(Math.max(0, own - NEAR), own)) || callsSecret(lines[i].slice(own + part.length, at + NEAR), false) || above(short, i, lines[i].slice(0, col), fenced[i]).some((l) => callsSecret(l.slice(-NEAR)));
}
