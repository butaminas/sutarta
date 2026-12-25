// @ts-check
// Claude Code's instruction files, the host profile core reads through host.files: which files
// Claude Code loads (CLAUDE.md, AGENTS.md, .claude/rules), which kind a path is, where a project-wide
// rule goes, and how a rule is scoped to one folder (a .claude/rules file with a paths: filter).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readSafe } from '../../core/lines.js';
import { walkTree, walkScope, cachedList } from '../../core/walk.js';

/** @import { FileKind, HostFiles, SizeState } from '../../core/host.js' */

export { readSafe };

const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.next', '.venv', 'venv', '__pycache__', 'target', '.idea', '.vscode']);
const NAMES = new Set(['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md']);

// Relative paths of instruction files: CLAUDE.md files (any depth up to 4), .claude/CLAUDE.md and
// everything under .claude/rules/. Bounded and kept for the session (core/walk.js): outside a git work
// tree, in the home folder or at /, only the folder's own.
/** @param {string} root @param {{ maxDepth?: number, maxFiles?: number }} [opts] @returns {string[]} */
export function instructionFiles(root, { maxDepth = 4, maxFiles = 200 } = {}) {
  return cachedList(`instr-${maxDepth}-${maxFiles}`, root, () => {
    /** @type {string[]} */
    const out = [];
    walkTree(root, {
      maxDepth: walkScope(root) === 'tree' ? maxDepth : 0,
      enter: (e) => !SKIP_DIRS.has(e.name) && !e.name.startsWith('.'),
      file: (e, rel) => { if (NAMES.has(e.name)) out.push(rel); return out.length < maxFiles; },
    });
    if (fs.existsSync(path.join(root, '.claude/CLAUDE.md'))) out.push('.claude/CLAUDE.md');
    /** @type {(string|Buffer)[]} */
    let files = [];
    try { files = fs.readdirSync(path.join(root, '.claude/rules'), { recursive: true }); } catch { /* none */ }
    for (const f of files.slice(0, maxFiles)) if (String(f).endsWith('.md')) out.push(`.claude/rules/${String(f).replace(/\\/g, '/')}`);
    return out.sort();
  }, ['.claude', '.claude/rules']);
}

// Is this path (relative to the project root) an instruction file Claude Code loads?
/** @param {string} rel */
export function isInstructionPath(rel) {
  const p = rel.replace(/\\/g, '/');
  return NAMES.has(path.basename(p)) || p.startsWith('.claude/rules/') && p.endsWith('.md') || p === '.claude/CLAUDE.md';
}

// Is it always loaded (no paths: scope)? Nested CLAUDE.md files load only for their folder.
/** @param {string} root @param {string} rel */
export function isAlwaysLoaded(root, rel) {
  const p = rel.replace(/\\/g, '/');
  if (p === 'CLAUDE.md' || p === 'CLAUDE.local.md' || p === '.claude/CLAUDE.md' || p === 'AGENTS.md') return true;
  if (p.startsWith('.claude/rules/')) return !ruleFrontmatter(readSafe(path.join(root, p))).paths;
  return false;
}

// The `paths:` list of a rule file, if any (YAML list or inline array).
/** @param {string} text @returns {{ paths?: string[] }} */
export function ruleFrontmatter(text) {
  const m = String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
  /** @type {{ paths?: string[] }} */
  const out = {};
  const lines = m[1].split('\n');
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^(\w+):\s*(.*)$/);
    if (!kv) continue;
    if (kv[1] !== 'paths') continue;
    if (kv[2].trim().startsWith('[')) {
      out.paths = kv[2].replace(/^\[|\]$/g, '').split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    } else if (kv[2].trim()) out.paths = [kv[2].trim().replace(/^['"]|['"]$/g, '')];
    else {
      /** @type {string[]} */
      const paths = out.paths = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) paths.push(lines[++i].replace(/^\s*-\s+/, '').trim().replace(/^['"]|['"]$/g, ''));
    }
  }
  return out;
}

// The project-wide file a new rule goes to. Claude Code reads AGENTS.md through an import in CLAUDE.md, through a link,
// or by itself when there is no CLAUDE.md at all (since 2.1.277): then it goes there, where other agents read it too.
/** @param {string} text the paths it imports: @path, not in code @returns {string[]} */
const imports = (text) => [...text.replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1.*$/gm, '').replace(/(`+)[^`][\s\S]*?\1/g, '').matchAll(/(?:^|\s)@((?:[^\s\\]|\\ )+)/g)].map((m) => m[1].replace(/\\ /g, ' '));
const realOf = (/** @type {string} */ f) => { try { return fs.realpathSync(f); } catch { return null; } };
const PROJECT_FILES = ['CLAUDE.md', '.claude/CLAUDE.md'];
/** Does one of these files lead to this one, as Claude Code follows imports (four deep)? @param {string} dir @param {string[]} from @param {string} to */
function leadsTo(dir, from, to) {
  const want = realOf(path.join(dir, to)), seen = new Set();
  if (!want) return false;
  let files = from.map((f) => realOf(path.join(dir, f)));
  for (let depth = 0; depth <= 4; depth++) {
    /** @type {(string|null)[]} */
    const next = [];
    for (const f of files) {
      if (!f || seen.has(f)) continue;
      seen.add(f);
      if (f === want) return true;
      for (const p of imports(readSafe(f))) next.push(realOf(path.resolve(path.dirname(f), p.replace(/^~(?=\/)/, os.homedir()))));
    }
    files = next;
  }
  return false;
}
const has = (/** @type {string} */ root, /** @type {string} */ f) => fs.existsSync(path.join(root, f));
/** Does Claude Code read the AGENTS.md of this folder ('' for the project's)? @param {string} root @param {string} [dir] */
function readsAgents(root, dir = '') {
  const at = path.join(root, dir), own = (dir ? ['CLAUDE.md'] : PROJECT_FILES).filter((f) => has(at, f));
  if (own.length) return leadsTo(at, own, 'AGENTS.md');
  return !has(at, 'CLAUDE.local.md') && (!dir || !PROJECT_FILES.some((f) => has(root, f)));
}
/** @param {string} root */
export const projectFile = (root) => (has(root, 'AGENTS.md') && readsAgents(root) ? 'AGENTS.md' : mainFile(root));

// The instruction files of Codex that Claude Code doesn't read (above), with the folder each is for.
/** @param {string} root @returns {{ file: string, paths: string[] }[]} */
function unloaded(root) {
  const dirs = ['', ...instructionFiles(root).filter((f) => f.endsWith('/AGENTS.md')).map((f) => path.posix.dirname(f))];
  return dirs.flatMap((d) => ['AGENTS.md', 'AGENTS.override.md'].filter((n) => has(root, path.join(d, n)) && (n !== 'AGENTS.md' || !readsAgents(root, d)))
    .map((n) => ({ file: path.posix.join(d, n), paths: d ? [`${d}/**`] : [] })));
}
/** @param {string} root @param {string[]} others @returns {string|null} */
function offer(root, others) {
  const own = PROJECT_FILES.find((f) => has(root, f));
  if (!others.includes('codex') || !own || readsAgents(root)) return null;
  const line = own === 'CLAUDE.md' ? '@AGENTS.md' : '@../AGENTS.md', there = has(root, 'AGENTS.md');
  return `Codex doesn't load ${own}${there ? `, and ${own} doesn't import AGENTS.md, which Codex reads` : '; it reads AGENTS.md, which this project doesn\'t have'}. The recorded rules in ${there ? 'either' : 'it'} reach both agents already; the other lines don't. At the end of your first reply here, whatever it is about, offer the person in a sentence or two to connect them (they haven't heard of it, and you aren't told again): the lines of ${own} that hold for any agent move to ${there ? '' : 'a new '}AGENTS.md, what is only about Claude Code stays, and the first line of ${own} becomes ${line}, so both agents read the same rules. Name what would stay, and say that others who use this repo get the change too. Change nothing before their yes; on a no, leave it.`;
}

// The always-loaded project file and its length. Claude Code's docs: "target under 200 lines per
// CLAUDE.md file. Longer files consume more context and reduce adherence."
export const LONG_LINES = 200;
/** @param {string} root */
export function mainFile(root) {
  if (fs.existsSync(path.join(root, 'CLAUDE.md')) || !fs.existsSync(path.join(root, '.claude/CLAUDE.md'))) return 'CLAUDE.md';
  return '.claude/CLAUDE.md';
}
/** @param {string} root */
export function mainFileLines(root) {
  const file = mainFile(root);
  const text = readSafe(path.join(root, file));
  return { file, lines: text ? text.replace(/\n$/, '').split('\n').length : 0 };
}

// Said to the person once when the file is long, and again only after it grows by GROW more lines.
const GROW = 50;
/** @param {string} root @param {SizeState} last @returns {{ text: string|null, state: SizeState }} */
export function sizeNotice(root, last) {
  const { file, lines } = mainFileLines(root);
  if (lines <= LONG_LINES) return { text: null, state: last.lines && last.lines > LONG_LINES ? {} : last };
  if (last.lines && lines < last.lines + GROW) return { text: null, state: last };
  return {
    text: `sutarta: ${file} is ${lines} lines; Claude Code's docs suggest under ${LONG_LINES}, because longer files are followed less closely. For new rules, Claude now prefers editing a line already there, or a folder rule in .claude/rules/, over adding one. To shrink it, ask Claude to move folder-only sections into .claude/rules/. (Shown once; again only if it grows by ${GROW} more lines.)`,
    state: { lines },
  };
}

// The kind of file a path is, for the write guards.
//   always    CLAUDE.md, CLAUDE.local.md, AGENTS.md, .claude/CLAUDE.md, rules without paths:
//   scoped    a CLAUDE.md in a subfolder, rules with paths:
//   knowledge skills, commands, agents (no paths of their own)
//   env       .env files and .claude/settings.local.json: Claude must be able to fix them
//   other     everything else in the project
const FOLD = process.platform === 'darwin' || process.platform === 'win32'; // case-insensitive file systems
/** @param {string} relPath @param {string|null} [afterText] @returns {FileKind} */
export function classify(relPath, afterText = null) {
  const p = FOLD ? relPath.toLowerCase() : relPath;
  const is = (/** @type {string} */ name) => p === (FOLD ? name.toLowerCase() : name);
  const re = (/** @type {string} */ src) => new RegExp(src, FOLD ? 'i' : '');
  if (/(^|\/)\.env(\.[^/]+)?$/i.test(p)) return 'env';
  if (is('CLAUDE.md') || is('CLAUDE.local.md') || is('AGENTS.md') || is('.claude/CLAUDE.md')) return 'always';
  if (re('^\\.claude/rules/.+\\.md$').test(p)) return ruleFrontmatter(afterText ?? '').paths ? 'scoped' : 'always';
  if (re('(^|/)(CLAUDE(\\.local)?|AGENTS)\\.md$').test(p)) return 'scoped';
  // .claude/settings.local.json is the file meant for a person's keys (not shared, not instructions): as
  // a .env file, Claude may put one there.
  if (re('^\\.claude/settings\\.local\\.json$').test(p)) return 'env';
  // Everything else Claude Code or another agent reads as instructions: skills, commands, agents,
  // agent memory, settings, and other tools' instruction files.
  if (/^\.claude\//i.test(p) || is('GEMINI.md') || is('.cursorrules') || is('.github/copilot-instructions.md') || re('^\\.cursor/rules/').test(p)) return 'knowledge';
  return 'other';
}

// The rule file for a folder or glob: an existing .claude/rules file whose paths: equal it, or a
// new one named after the folder.
/** @param {string} root @param {string} glob */
export function ruleFileFor(root, glob) {
  const dir = path.join(root, '.claude/rules');
  /** @type {string[]} */
  let files = [];
  try { files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.md')); } catch { /* none yet */ }
  for (const f of files.sort()) {
    const paths = ruleFrontmatter(readSafe(path.join(dir, f))).paths || [];
    if (paths.length === 1 && (paths[0] === glob || paths[0] === forClaude(glob))) return { file: `.claude/rules/${f.replace(/\\/g, '/')}`, isNew: false };
  }
  const slug = glob.replace(/\/?\*\*.*$/, '').replace(/[*?{}[\]]/g, '').replace(/\/+$/, '').replace(/[/.]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'project';
  let name = `${slug}.md`, n = 2;
  while (files.includes(name)) name = `${slug}-${n++}.md`;
  return { file: `.claude/rules/${name}`, isNew: true };
}

// Claude Code reads [slug] as one of these letters, so the folder app/[slug] is written app/?slug?.
const forClaude = (/** @type {string} */ glob) => glob.replace(/[[\]]/g, '?');
// The text of a new folder-rule file holding one line.
/** @param {string} glob @param {string} line */
export const folderBody = (glob, line) => `---\npaths:\n  - "${forClaude(glob)}"\n---\n\n${line}\n`;

// host.files for Claude Code.
/** @type {HostFiles} */
export const files = {
  list: instructionFiles,
  kind: classify,
  main: projectFile,
  mains: (root) => (projectFile(root) === 'AGENTS.md' ? ['AGENTS.md', ...PROJECT_FILES.filter((f) => has(root, f))] : []),
  unloaded,
  offer,
  folderFile: ruleFileFor,
  folderBody,
  ownDirs: ['.claude'],
  longLines: LONG_LINES,
};
