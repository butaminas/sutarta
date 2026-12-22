// @ts-check
// Does what stands around a random-looking string in the person's own files call it a secret? A secret word
// on its line, or in the label, heading or table header it belongs to (secrets.js, splitGuesses). Nothing here says
// that a string is harmless: that can't be told from the text, so the agent is asked to judge it (guess.js).

import { randomPart } from './secrets.js';

const SECRET = /^(?:passwords?|passwd|passphrase|passcode|pwd|pw|secrets?|tokens?|credentials?|creds|bearer|apikeys?|keys?)$/;

/** @param {string} text @returns {string[]} */
const words = (text) => text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z]+/g) || [];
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

// text: the whole file. start, end: where the string stands in it.
/** @param {string} text @param {number} start @param {number} end @returns {boolean} */
export function calledSecret(text, start, end) {
  const { lines, starts, fenced } = byLine(text);
  let i = 0, high = starts.length - 1;
  while (i < high) { const mid = (i + high + 1) >> 1; if (starts[mid] <= start) i = mid; else high = mid - 1; }
  const col = start - starts[i], at = col + end - start;
  // What the string is glued to counts as said before or after it: NAME=x, --token=x.
  const token = lines[i].slice(col, at), part = randomPart(token), own = col + token.indexOf(part);
  // On a very long line (a minified file, a log) only what is near.
  return callsSecret(lines[i].slice(Math.max(0, own - NEAR), own)) || callsSecret(lines[i].slice(own + part.length, at + NEAR)) || above(lines, i, col, fenced[i]).some(callsSecret);
}
