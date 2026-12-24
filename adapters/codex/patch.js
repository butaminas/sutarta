// @ts-check
// Codex edits files with one tool, apply_patch: a text that adds, changes, deletes and moves files. A hook gets
// that text and not the files' new text, so it is worked out here the way Codex does it (codex-rs/apply-patch),
// without writing anything.
import fs from 'node:fs';
import path from 'node:path';
import { readSafe } from '../../core/lines.js';

/** One changed place: the line it comes after, the lines that go and those that come. @typedef {{ after: string|null, from: string[], to: string[], atEnd: boolean }} Chunk */
/** @typedef {{ op: 'add'|'delete'|'update', file: string, moveTo: string|null, chunks: Chunk[] }} Part */
/** What a patch does to one file. edit: null when it doesn't fit the file as it is; text: the lines it adds. @typedef {{ file: string, edit: { before: string, after: string }|null, text: string }} Change */

/** The parts of a patch, or null when it isn't one that can be read. @param {string} patch @returns {Part[]|null} */
export function parts(patch) {
  const lines = String(patch).replace(/\r\n/g, '\n').trim().split('\n');
  if (/^<<(['"]?)EOF\1$/.test(lines[0]) && lines.at(-1)?.endsWith('EOF')) { lines.shift(); lines.pop(); }
  if (lines.shift()?.trim() !== '*** Begin Patch' || lines.pop()?.trim() !== '*** End Patch') return null;
  /** @type {Part[]} */
  const out = [];
  for (const line of lines) {
    const part = out.at(-1), chunk = part?.chunks.at(-1), head = /^\*\*\* (Add|Delete|Update) File: (.+)$/.exec(line.trimEnd());
    const open = (/** @type {string|null} */ after) => { const c = { after, from: [], to: [], atEnd: false }; part?.chunks.push(c); return /** @type {Chunk} */ (c); };
    if (head) out.push({ op: /** @type {Part['op']} */ (head[1].toLowerCase()), file: head[2], moveTo: null, chunks: [] });
    else if (!part || part.op === 'delete') return null;
    else if (part.op === 'add') {
      if (line[0] !== '+') return null;
      (chunk || open(null)).to.push(line.slice(1));
    } else if (!chunk && line.startsWith('*** Move to: ')) part.moveTo = line.slice(13).trim();
    else if (/^@@(?: |$)/.test(line)) open(line.slice(3) || null);
    else if (line.trimEnd() === '*** End of File') { if (!chunk) return null; chunk.atEnd = true; }
    else {
      const c = chunk || open(null), text = line.slice(1);
      if (line !== '' && !/^[ +-]/.test(line)) return null;
      if (line[0] !== '+') c.from.push(text);
      if (line[0] !== '-') c.to.push(text);
    }
  }
  return out.length ? out : null;
}

const plain = (/** @type {string} */ s) => s.trim().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u2018-\u201b]/g, "'").replace(/[\u201c-\u201f]/g, '"').replace(/[\u00a0\u2002-\u200a\u202f\u205f\u3000]/g, ' ');
/** Where these lines stand, from a line on: as written, else with other spaces, else with other dashes and quotes; -1: nowhere. @param {string[]} lines @param {string[]} want @param {number} from @param {boolean} [atEnd] */
function seek(lines, want, from, atEnd = false) {
  const start = atEnd ? Math.max(from, lines.length - want.length) : from;
  for (const as of [(/** @type {string} */ s) => s, (/** @type {string} */ s) => s.trimEnd(), (/** @type {string} */ s) => s.trim(), plain]) {
    const w = want.map(as);
    for (let i = start; i + w.length <= lines.length; i++) if (w.every((x, k) => as(lines[i + k]) === x)) return i;
  }
  return -1;
}

/** A file's text with these changes, or null when they don't fit it. @param {string} text @param {Chunk[]} chunks */
function changed(text, chunks) {
  const lines = text.replace(/\n$/, '').split('\n');
  if (text === '') lines.pop();
  /** @type {[number, number, string[]][]} */
  const swaps = [];
  let at = 0;
  for (const { after, from, to, atEnd } of chunks) {
    if (after !== null) { const i = seek(lines, [after], at); if (i < 0) return null; at = i + 1; }
    if (!from.length) { swaps.push([lines.length, 0, to]); continue; }
    let old = from, now = to, i = seek(lines, old, at, atEnd);
    if (i < 0 && old.at(-1) === '') { // the end of the file's last line, written as a line of its own
      old = old.slice(0, -1); if (now.at(-1) === '') now = now.slice(0, -1);
      i = seek(lines, old, at, atEnd);
    }
    if (i < 0) return null;
    swaps.push([i, old.length, now]);
    at = i + old.length;
  }
  for (const [i, n, to] of swaps.sort((a, b) => a[0] - b[0]).reverse()) lines.splice(i, n, ...to);
  return lines.length ? lines.join('\n') + '\n' : '';
}

/** What a patch does, file by file (a move is two), from the files as they are now; null when it can't be read. @param {string} patch @param {string} cwd @returns {Change[]|null} */
export function changesOf(patch, cwd) {
  /** @type {Map<string, string>} */
  const now = new Map(); // a patch may change a file twice
  /** @type {Change[]} */
  const out = [];
  const read = (/** @type {string} */ f) => now.get(f) ?? readSafe(f);
  const put = (/** @type {string} */ file, /** @type {string|null} */ after, /** @type {string} */ text) => {
    out.push({ file, edit: after === null ? null : { before: read(file), after }, text });
    if (after !== null) now.set(file, after);
  };
  const all = parts(patch);
  for (const { op, file: name, moveTo, chunks } of all || []) {
    const file = path.resolve(cwd, name), text = chunks.flatMap((c) => c.to.filter((l) => !c.from.includes(l))).join('\n');
    if (op === 'add') { put(file, chunks.flatMap((c) => c.to).map((l) => `${l}\n`).join(''), text); continue; }
    if (op === 'delete') { put(file, '', ''); continue; }
    const after = now.has(file) || fs.existsSync(file) ? changed(read(file), chunks) : null;
    if (moveTo) put(file, '', '');
    put(moveTo ? path.resolve(cwd, moveTo) : file, after, text);
  }
  return all && out;
}
