// @ts-check
// pi's instruction files. In each folder it reads one: the first of NAMES that is there. It does so in the folder it
// was started in, in those above it, and in its own (~/.pi/agent).
import fs from 'node:fs';
import path from 'node:path';
import { readSafe, rel as relPath } from '../../core/lines.js';
import { walkTree, walkScope, cachedList } from '../../core/walk.js';
import { scopedFor } from '../claude-code/scoped.js';
import { instructionFiles, ruleFrontmatter } from '../claude-code/files.js';

/** @import { FileKind, HostFiles, ScopedRule, WriteKind } from '../../core/host.js' */

const NAMES = ['AGENTS.override.md', 'AGENTS.md', 'AGENTS.MD', 'CLAUDE.md', 'CLAUDE.MD'], MAIN = 'AGENTS.md';
const SKIP = new Set(['node_modules', 'vendor', 'dist', 'build', 'target', 'venv', '__pycache__']);

/** The file pi reads in this folder, or null. @param {string} root @param {string} dir */
function readIn(root, dir) {
  /** @type {string[]} */
  let there = [];
  try { there = fs.readdirSync(path.join(root, dir)); } catch { /* no such folder */ }
  const name = NAMES.find((n) => there.includes(n));
  return name ? path.posix.join(dir, name) : null;
}

/** @param {string} root */
const list = (root) => cachedList('pi-instr', root, () => {
  /** The file read in each folder. @type {Map<string, string>} */
  const out = new Map();
  walkTree(root, {
    maxDepth: walkScope(root) === 'tree' ? 4 : 0,
    enter: (e) => !SKIP.has(e.name) && !e.name.startsWith('.'),
    file: (e, rel) => {
      const dir = path.posix.dirname(rel), rank = NAMES.indexOf(e.name), was = out.get(dir);
      if (rank >= 0 && (!was || rank < NAMES.indexOf(path.basename(was)))) out.set(dir, rel);
      return out.size < 200;
    },
  });
  return [...out.values()].sort();
});

// 'knowledge': what else pi, or another agent, reads as instructions.
/** @param {string} rel @returns {FileKind} */
function kind(rel) {
  if (/(^|\/)\.env(\.[^/]+)?$/i.test(rel)) return 'env';
  if (/(^|\/)(?:AGENTS(?:\.override)?|CLAUDE)\.md$/i.test(rel) && !rel.startsWith('.')) return rel.includes('/') ? 'scoped' : 'always';
  return /^\.(?:codex|agents|claude)\/|^\.pi\/.*\.md$|(^|\/)CLAUDE\.local\.md$|^GEMINI\.md$|^\.cursorrules$|^\.cursor\/rules\/|^\.github\/copilot-instructions\.md$/i.test(rel) ? 'knowledge' : 'other';
}

// What Claude Code or Codex reads here and pi doesn't, with the folders each is for: a file next to the one pi reads,
// and Claude Code's rules. The person's own (CLAUDE.local.md) is for Claude Code alone.
/** @param {string} root @returns {{ file: string, paths: string[] }[]} */
function unloaded(root) {
  const real = (/** @type {string} */ f) => { try { return fs.realpathSync(path.join(root, f)); } catch { return f; } };
  const read = new Set(list(root).map(real));
  return instructionFiles(root).filter((f) => !/(^|\/)CLAUDE\.local\.md$/.test(f) && !read.has(real(f))).map((file) => {
    if (file.startsWith('.claude/')) return { file, paths: ruleFrontmatter(readSafe(path.join(root, file))).paths || [] };
    return { file, paths: file.includes('/') ? [`${path.posix.dirname(file)}/**`] : [] };
  });
}

/** @type {HostFiles} */
export const files = {
  list,
  kind,
  main: (root) => readIn(root, '') || MAIN,
  folderFile(root, glob) {
    const dir = glob.replace(/\/?[*?{[].*$/, ''), file = readIn(root, dir);
    return { file: file || path.posix.join(dir, MAIN), isNew: !file };
  },
  folderBody: (glob, line) => `${line}\n`,
  unloaded,
  ownDirs: ['.pi', '.agents'],
  longLines: 300,
};

/** @param {string} home pi's own folder @param {string} abs @param {string} root @returns {WriteKind} */
export function writeKind(home, abs, root) {
  const rel = relPath(root, abs);
  if (rel != null) return kind(rel);
  return NAMES.includes(path.basename(abs)) || (abs.startsWith(home + path.sep) && /\.md$/i.test(abs)) ? 'knowledge' : 'outside';
}

export const WRITES_KNOWLEDGE = /(?:>>?|\btee\b(?:\s+-a)?|\bsed\s+-i\S*|\bcp\b|\bmv\b)[^|;&]*(?:AGENTS(?:\.override)?\.md|CLAUDE\.md|\.pi\/|\.agents\/)/;

// The files of the folders below: pi loads them only when it is started there, so their rules are given to the agent
// when it is about to work there, once a session.
/** @param {string} root @returns {ScopedRule[]} */
export const folderRules = (root) => list(root).filter((f) => f.includes('/'))
  .flatMap((file) => { const body = readSafe(path.join(root, file)).trim(); return body ? [{ file, paths: [`${path.posix.dirname(file)}/**`], body }] : []; });
const MAX = 2000;
export const scoped = {
  /** @param {string} command @param {{ root: string, cwd: string, told: string[] }} at */
  due: (command, at) => scopedFor(command, at, () => folderRules(at.root)),
  /** @param {ScopedRule[]} rules */
  text: (rules) => `sutarta: this works in a folder with instructions of its own, which pi loads only when it is started there. Follow them for this work:\n\n${rules.map((r) => `From ${r.file} (for ${r.paths.join(', ')}):\n${r.body.length > MAX ? `${r.body.slice(0, MAX)}\n…` : r.body}`).join('\n\n')}`,
};
