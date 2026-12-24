// @ts-check
// Codex's instruction files: AGENTS.md, one per folder, and AGENTS.override.md, which Codex reads in place of the
// AGENTS.md next to it. It loads those from the project's root down to the folder it was started in.
import fs from 'node:fs';
import path from 'node:path';
import { readSafe, rel as relPath } from '../../core/lines.js';
import { walkTree, walkScope, cachedList } from '../../core/walk.js';
import { scopedFor } from '../claude-code/scoped.js';
import { instructionFiles, ruleFrontmatter } from '../claude-code/files.js';

/** @import { FileKind, HostFiles, ScopedRule, WriteKind } from '../../core/host.js' */

const MAIN = 'AGENTS.md', OVERRIDE = 'AGENTS.override.md';
const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'target', 'venv', '__pycache__']);
const isMain = (/** @type {string} */ f) => /^agents(\.override)?\.md$/i.test(path.basename(f));

/** @param {string} root */
const list = (root) => cachedList('codex-instr', root, () => {
  /** @type {string[]} */
  const out = [];
  walkTree(root, {
    maxDepth: walkScope(root) === 'tree' ? 4 : 0,
    enter: (e) => !SKIP.has(e.name) && !e.name.startsWith('.'),
    file: (e, rel) => { if (isMain(e.name)) out.push(rel); return out.length < 200; },
  });
  return out.sort();
});

/** The one of the two that Codex reads in this folder: the override only when it is there. @param {string} root @param {string} dir */
const readIn = (root, dir) => path.posix.join(dir, readSafe(path.join(root, dir, OVERRIDE)).trim() ? OVERRIDE : MAIN);

// 'knowledge': what else Codex, or another agent, reads as instructions.
/** @param {string} rel @returns {FileKind} */
function kind(rel) {
  if (/(^|\/)\.env(\.[^/]+)?$/i.test(rel)) return 'env';
  if (isMain(rel)) return rel.includes('/') ? 'scoped' : 'always';
  return /^\.(?:codex|agents|claude)\/|(^|\/)CLAUDE(?:\.local)?\.md$|^GEMINI\.md$|^\.cursorrules$|^\.cursor\/rules\/|^\.github\/copilot-instructions\.md$/i.test(rel) ? 'knowledge' : 'other';
}

// Claude Code's instruction files, which Codex doesn't read, with the folders each is for. The person's own
// (CLAUDE.local.md) is for Claude Code alone, and one that is a link to AGENTS.md is read.
/** @param {string} root @returns {{ file: string, paths: string[] }[]} */
function unloaded(root) {
  const real = (/** @type {string} */ f) => { try { return fs.realpathSync(path.join(root, f)); } catch { return f; } };
  const read = new Set(list(root).map(real));
  return instructionFiles(root).filter((f) => !/(^|\/)(?:AGENTS|CLAUDE\.local)\.md$/.test(f) && !read.has(real(f))).map((file) => {
    if (file.startsWith('.claude/')) return { file, paths: ruleFrontmatter(readSafe(path.join(root, file))).paths || [] };
    return { file, paths: file.includes('/') ? [`${path.posix.dirname(file)}/**`] : [] };
  });
}

/** @type {HostFiles} */
export const files = {
  list,
  kind,
  main: (root) => readIn(root, ''),
  folderFile(root, glob) {
    const file = readIn(root, glob.replace(/\/?[*?{[].*$/, ''));
    return { file, isNew: !fs.existsSync(path.join(root, file)) };
  },
  folderBody: (glob, line) => `${line}\n`,
  unloaded,
  ownDirs: ['.codex', '.agents'],
  longLines: 300,
};

/** Codex's own notes, in its folder. @param {string} home @param {string} abs */
export const isMemory = (home, abs) => abs.startsWith(path.join(home, 'memories') + path.sep);

/** @param {string} home @param {string} abs @param {string} root @returns {WriteKind} */
export function writeKind(home, abs, root) {
  if (isMemory(home, abs)) return 'automem';
  const rel = relPath(root, abs);
  return rel != null ? kind(rel) : isMain(abs) || abs.startsWith(home + path.sep) ? 'knowledge' : 'outside';
}

export const WRITES_KNOWLEDGE = /(?:>>?|\btee\b(?:\s+-a)?|\bsed\s+-i\S*|\bcp\b|\bmv\b)[^|;&]*(?:AGENTS(?:\.override)?\.md|CLAUDE\.md|\.codex\/|\.agents\/)/;

// The files of the folders below: Codex loads them only when it is started there, so their rules are given to the
// agent when it is about to work there, once a session.
/** @param {string} root @returns {ScopedRule[]} */
export const folderRules = (root) => list(root).filter((f) => f.includes('/') && f === readIn(root, path.posix.dirname(f)))
  .flatMap((file) => { const body = readSafe(path.join(root, file)).trim(); return body ? [{ file, paths: [`${path.posix.dirname(file)}/**`], body }] : []; });
const MAX = 2000;
export const scoped = {
  /** @param {string} command @param {{ root: string, cwd: string, told: string[] }} at */
  due: (command, at) => scopedFor(command, at, () => folderRules(at.root)),
  /** @param {ScopedRule[]} rules */
  text: (rules) => `sutarta: this works in a folder with instructions of its own, which Codex loads only when it is started there. Follow them for this work:\n\n${rules.map((r) => `From ${r.file} (for ${r.paths.join(', ')}):\n${r.body.length > MAX ? `${r.body.slice(0, MAX)}\n…` : r.body}`).join('\n\n')}`,
};
