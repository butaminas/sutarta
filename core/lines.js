// @ts-check
// Lines of instruction files, whatever the host: project-relative paths, which lines an edit adds,
// and which folder a line is about. Which files are instruction files is the host's (host.files).
import fs from 'node:fs';
import path from 'node:path';
import { PROV } from './text.js';

/** A line of an instruction file. @typedef {{ file: string, line: number, text: string }} FileLine */

const SKIP_TOP = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.github', '.idea', '.vscode', 'coverage', 'tmp', 'target', '.next', '.venv', 'venv']);

// Instruction files as text with \n line ends (a CRLF file reads the same; line numbers don't change).
/** @param {string} file */
export function readSafe(file) { try { return fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n'); } catch { return ''; } }

// The real path of a file that may not exist yet: the nearest existing ancestor resolved.
/** @param {string} abs */
export function realAbs(abs) {
  let dir = abs; const rest = [];
  while (true) {
    try { return path.join(fs.realpathSync(dir), ...rest); } catch { /* not there yet */ }
    const up = path.dirname(dir);
    if (up === dir) return abs;
    rest.unshift(path.basename(dir)); dir = up;
  }
}

// The project-relative path of a file, or null outside the project. Symlinked paths count.
/** @param {string} root @param {string} file @param {string} [cwd] */
export function rel(root, file, cwd = root) {
  const abs = path.resolve(cwd || root, file);
  const inside = (/** @type {string} */ r) => !(r.startsWith('..') || path.isAbsolute(r));
  let r = path.relative(root, abs);
  if (!inside(r)) {
    let realRoot = root;
    try { realRoot = fs.realpathSync(root); } catch { /* as is */ }
    r = path.relative(realRoot, realAbs(abs));
  }
  return inside(r) ? r.split(path.sep).join('/') : null;
}

/** @param {string} text */
export function stripFrontmatter(text) {
  const m = String(text).match(/^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/);
  return m ? String(text).slice(m[0].length) : String(text);
}

// Every line of `after` that is not a line of `before`, frontmatter, headings and fences included:
// what the secret check reads.
/** @param {string} before @param {string} after */
export function rawAdded(before, after) {
  const old = new Set(String(before).split(/\r?\n/).map((l) => l.trim()));
  return String(after).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !old.has(l));
}

// Lines of `after` that are not lines of `before` (frontmatter, blanks and headings left out).
/** @param {string} before @param {string} after */
export function addedLines(before, after) {
  const old = new Set(stripFrontmatter(before).split('\n').map((l) => l.trim()));
  return stripFrontmatter(after).split('\n').map((l) => l.trim())
    .filter((l) => l && !/^#/.test(l) && !/^```/.test(l) && !old.has(l));
}

/** @param {string} root */
export function topFolders(root) {
  try {
    return fs.readdirSync(root, { withFileTypes: true })
      .filter((e) => e.isDirectory() && !e.name.startsWith('.') && !SKIP_TOP.has(e.name)).map((e) => e.name).sort();
  } catch { return []; }
}

/** @param {string} root @param {string} p */
function isDir(root, p) { try { return fs.statSync(path.join(root, p)).isDirectory(); } catch { return false; } }

// The one folder a rule line is about, or null (none, or several: then it is project-wide).
// Paths in a backtick span with a space are a command ("node scripts/db.mjs fresh"): not a scope.
// ownDirs: the host's own folders, never a rule's scope.
/** @param {string} root @param {string} line @param {string[]} [ownDirs] @returns {string|null} */
export function folderOf(root, line, ownDirs = []) {
  const commandSpans = [...String(line).matchAll(/`([^`]*\s[^`]*)`/g)].map((m) => [m.index, m.index + m[0].length]);
  const inCommand = (/** @type {number} */ i) => commandSpans.some(([a, b]) => i >= a && i < b);
  const found = new Set();
  let pathTokens = 0;
  for (const m of String(line).matchAll(/(?:^|[\s`'"(])((?:\.?[\w@-]+\/)+)[\w.*@-]*/g)) {
    if (inCommand(m.index + 1)) continue;
    pathTokens++;
    const parts = m[1].replace(/\/$/, '').split('/');
    if (['.git', 'node_modules', ...ownDirs].includes(parts[0])) continue;
    let best = null;
    for (let n = parts.length; n >= 1; n--) { const p = parts.slice(0, n).join('/'); if (isDir(root, p)) { best = p; break; } }
    if (best) found.add(best);
  }
  if (!pathTokens) {
    const tops = topFolders(root);
    const lower = new Map(tops.map((t) => [t.toLowerCase(), t]));
    for (const m of String(line).matchAll(/\b(?:in|under|inside|within)\s+(?:the\s+)?`?([\w-]+)`?|\b`?([\w-]+)`?\s+(?:folder|directory)\b/gi)) {
      const w = (m[1] || m[2] || '').toLowerCase();
      const top = lower.get(w);
      if (top) found.add(top);
    }
  }
  if (found.size !== 1) {
    // "server/api" and "server/api/revision.js" name one folder: keep the shortest if all nest.
    const list = [...found].sort((a, b) => a.length - b.length);
    if (list.length > 1 && list.every((f) => f === list[0] || f.startsWith(list[0] + '/'))) return list[0];
    if (list.length > 1) {
      const tops = new Set(list.map((f) => f.split('/')[0]));
      if (tops.size > 1) return null;
    }
    return list.length === 1 ? list[0] : null;
  }
  return [...found][0];
}

// Every line the plugin wrote (it carries "— who, YYYY-MM-DD"), in all instruction files.
/** @param {string} root @param {import('./host.js').HostFiles} files @param {{ alwaysOnly?: boolean }} [opts] */
export function provenanceLines(root, files, { alwaysOnly = false } = {}) {
  /** @type {FileLine[]} */
  const out = [];
  for (const f of files.list(root)) {
    const text = readSafe(path.join(root, f));
    if (alwaysOnly && files.kind(f, text) !== 'always') continue;
    stripFrontmatterWithOffset(text).lines.forEach(({ n, line }) => { if (PROV.test(line)) out.push({ file: f, line: n, text: line }); });
  }
  return out;
}

/** The same for one file. @param {string} root @param {string} file @returns {FileLine[]} */
export const provenanceIn = (root, file) => stripFrontmatterWithOffset(readSafe(path.join(root, file))).lines.flatMap(({ n, line }) => (PROV.test(line) ? [{ file, line: n, text: line }] : []));

// Lines with their 1-based numbers in the file, frontmatter skipped.
/** @param {string} text */
export function stripFrontmatterWithOffset(text) {
  const all = String(text).split('\n');
  let start = 0;
  if (all[0] === '---') { const end = all.indexOf('---', 1); if (end > 0) start = end + 1; }
  return { lines: all.slice(start).map((line, i) => ({ n: start + i + 1, line })) };
}

