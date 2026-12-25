// @ts-check
// pi's tools as the calls core knows. A path and an edit are read as pi reads them (its core/tools/path-utils.js and
// edit-diff.js, 1.11.0): what is checked has to be the file that changes, and the text it ends up with.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** @import { ToolCall } from '../../core/host.js' */
/** @typedef {{ command?: string, path?: string, content?: string, edits?: { oldText?: string, newText?: string }[] }} ToolInput */

const SPACES = /[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g;
/** @param {string} file @param {string} cwd */
function resolve(file, cwd) {
  if (/^file:\/\//.test(file)) return fileURLToPath(file);
  return path.resolve(cwd, file.replace(/^~(?=[\\/]|$)/, () => os.homedir()));
}
/** The other names pi tries for a file that isn't there as written. @param {string} p */
function variants(p) {
  const nfd = p.normalize('NFD');
  return [p, p.replace(/ (AM|PM)\./gi, '\u202F$1.'), nfd, p.replace(/'/g, '\u2019'), nfd.replace(/'/g, '\u2019')];
}
/** The file a path stands for. @param {string} file @param {string} cwd @param {boolean} exists read and edit look for one that is there */
export function fileOf(file, cwd, exists) {
  const abs = resolve(file, cwd);
  if (!exists) return abs;
  const names = [file, ...(/^file:\/\//.test(file) ? [abs] : [])].flatMap((f) => [...variants(f), ...variants(f.replace(SPACES, ' '))]).map((f) => { try { return resolve(f, cwd); } catch { return abs; } });
  return names.find((f) => { try { fs.lstatSync(f); return true; } catch { return false; } }) || abs;
}

const lf = (/** @type {string} */ s) => s.replace(/\r\n?/g, '\n');
/** Text as pi compares it when it isn't found as written. @param {string} s */
const loose = (s) => s.normalize('NFKC').split('\n').map((l) => l.trimEnd()).join('\n')
  .replace(/[\u2018-\u201B]/g, "'").replace(/[\u201C-\u201F]/g, '"').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/[\u00A0\u2002-\u200A\u202F\u205F\u3000]/g, ' ');

/** The text before and after, or null: pi would refuse the edit too. Each part is looked for in the text as it was. @param {string} was @param {{ oldText?: string, newText?: string }[]} edits @returns {ToolCall['edit']} */
export function edited(was, edits) {
  const list = edits.map((e) => ({ from: lf(String(e?.oldText ?? '')), to: lf(String(e?.newText ?? '')) }));
  const exact = list.every((e) => was.includes(e.from)), before = exact ? was : loose(was);
  const at = list.map((e) => { const from = before.includes(e.from) ? e.from : loose(e.from); return { start: from ? before.indexOf(from) : -1, length: from.length, to: e.to }; }).sort((a, b) => a.start - b.start);
  let after = '', done = 0;
  for (const e of at) {
    if (e.start < done || e.start < 0) return null;
    after += before.slice(done, e.start) + e.to;
    done = e.start + e.length;
  }
  return at.length ? { before, after: after + before.slice(done) } : null;
}

/** @param {string|undefined} tool @param {ToolInput} [input] @param {string} [cwd] @returns {ToolCall} */
export function callOf(tool, input = {}, cwd = process.cwd()) {
  if (tool === 'bash' || tool === 'powershell') return { kind: 'shell', command: String(input.command ?? '') };
  if (!input.path || typeof input.path !== 'string') return { kind: 'other' };
  if (tool === 'read') return { kind: 'read', file: fileOf(input.path, cwd, true) };
  if (tool !== 'write' && tool !== 'edit') return { kind: 'other' };
  const file = fileOf(input.path, cwd, tool === 'edit'), edits = Array.isArray(input.edits) ? input.edits : [];
  /** @type {string|null} */
  let was = null;
  try { was = lf(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { /* new */ }
  if (tool === 'write') { const text = lf(String(input.content ?? '')); return { kind: 'write', file, text, edit: { before: was || '', after: text } }; }
  return { kind: 'write', file, text: edits.map((e) => lf(String(e?.newText ?? ''))).join('\n'), edit: was === null ? null : edited(was, edits) };
}
