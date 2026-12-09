// Claude Code's instruction files, the host profile core reads through host.files: which files
// Claude Code loads (CLAUDE.md, AGENTS.md, .claude/rules), which kind a path is, where a project-wide
// rule goes, and how a rule is scoped to one folder (a .claude/rules file with a paths: filter).
import fs from 'node:fs';
import path from 'node:path';
import { readSafe } from '../../core/lines.js';

export { readSafe };

const SKIP_DIRS = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', '.next', '.venv', 'venv', '__pycache__', 'target', '.idea', '.vscode']);
const NAMES = new Set(['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md']);

// Relative paths of instruction files: CLAUDE.md files (any depth up to 4), .claude/CLAUDE.md and
// everything under .claude/rules/.
export function instructionFiles(root, { maxDepth = 4, maxFiles = 200 } = {}) {
  const out = [];
  const walk = (dir, depth) => {
    if (out.length >= maxFiles || depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (rel === '.claude') { walkRules(); continue; }
        if (SKIP_DIRS.has(e.name) || e.name.startsWith('.')) continue;
        walk(rel, depth + 1);
      } else if (NAMES.has(e.name)) out.push(rel);
    }
  };
  const walkRules = () => {
    if (fs.existsSync(path.join(root, '.claude/CLAUDE.md'))) out.push('.claude/CLAUDE.md');
    const rulesDir = path.join(root, '.claude/rules');
    let files = [];
    try { files = fs.readdirSync(rulesDir, { recursive: true }); } catch { return; }
    for (const f of files) if (String(f).endsWith('.md')) out.push(`.claude/rules/${String(f).replace(/\\/g, '/')}`);
  };
  walk('', 0);
  return out.sort();
}

// Is this path (relative to the project root) an instruction file Claude Code loads?
export function isInstructionPath(rel) {
  const p = rel.replace(/\\/g, '/');
  return NAMES.has(path.basename(p)) || p.startsWith('.claude/rules/') && p.endsWith('.md') || p === '.claude/CLAUDE.md';
}

// Is it always loaded (no paths: scope)? Nested CLAUDE.md files load only for their folder.
export function isAlwaysLoaded(root, rel) {
  const p = rel.replace(/\\/g, '/');
  if (p === 'CLAUDE.md' || p === 'CLAUDE.local.md' || p === '.claude/CLAUDE.md' || p === 'AGENTS.md') return true;
  if (p.startsWith('.claude/rules/')) return !ruleFrontmatter(readSafe(path.join(root, p))).paths;
  return false;
}

// The `paths:` list of a rule file, if any (YAML list or inline array).
export function ruleFrontmatter(text) {
  const m = String(text).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---/);
  if (!m) return {};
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
      out.paths = [];
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) out.paths.push(lines[++i].replace(/^\s*-\s+/, '').trim().replace(/^['"]|['"]$/g, ''));
    }
  }
  return out;
}

// The always-loaded project file and its length. Claude Code's docs: "target under 200 lines per
// CLAUDE.md file. Longer files consume more context and reduce adherence."
export const LONG_LINES = 200;
export function mainFile(root) {
  if (fs.existsSync(path.join(root, 'CLAUDE.md')) || !fs.existsSync(path.join(root, '.claude/CLAUDE.md'))) return 'CLAUDE.md';
  return '.claude/CLAUDE.md';
}
export function mainFileLines(root) {
  const file = mainFile(root);
  const text = readSafe(path.join(root, file));
  return { file, lines: text ? text.replace(/\n$/, '').split('\n').length : 0 };
}

// Said to the person once when the file is long, and again only after it grows by GROW more lines.
const GROW = 50;
export function sizeNotice(root, last) {
  const { file, lines } = mainFileLines(root);
  if (lines <= LONG_LINES) return { text: null, state: last && last.lines > LONG_LINES ? {} : last };
  if (last && last.lines && lines < last.lines + GROW) return { text: null, state: last };
  return {
    text: `sutarta: ${file} is ${lines} lines; Claude Code's docs suggest under ${LONG_LINES}, because longer files are followed less closely. For new rules, Claude now prefers editing a line already there, or a folder rule in .claude/rules/, over adding one. To shrink it, ask Claude to move folder-only sections into .claude/rules/. (Shown once; again only if it grows by ${GROW} more lines.)`,
    state: { lines },
  };
}

// The kind of file a path is, for the write guards.
//   always    CLAUDE.md, CLAUDE.local.md, AGENTS.md, .claude/CLAUDE.md, rules without paths:
//   scoped    a CLAUDE.md in a subfolder, rules with paths:
//   knowledge skills, commands, agents (no paths of their own)
//   env       .env files: Claude must be able to fix them
//   other     everything else in the project
const FOLD = process.platform === 'darwin' || process.platform === 'win32'; // case-insensitive file systems
export function classify(relPath, afterText = null) {
  const p = FOLD ? relPath.toLowerCase() : relPath;
  const is = (name) => p === (FOLD ? name.toLowerCase() : name);
  const re = (src) => new RegExp(src, FOLD ? 'i' : '');
  if (/(^|\/)\.env(\.[^/]+)?$/i.test(p)) return 'env';
  if (is('CLAUDE.md') || is('CLAUDE.local.md') || is('AGENTS.md') || is('.claude/CLAUDE.md')) return 'always';
  if (re('^\\.claude/rules/.+\\.md$').test(p)) return ruleFrontmatter(afterText ?? '').paths ? 'scoped' : 'always';
  if (re('(^|/)(CLAUDE(\\.local)?|AGENTS)\\.md$').test(p)) return 'scoped';
  // Everything else Claude Code or another agent reads as instructions: skills, commands, agents,
  // agent memory, settings, and other tools' instruction files.
  if (/^\.claude\//i.test(p) || is('GEMINI.md') || is('.cursorrules') || is('.github/copilot-instructions.md') || re('^\\.cursor/rules/').test(p)) return 'knowledge';
  return 'other';
}

// The rule file for a folder or glob: an existing .claude/rules file whose paths: equal it, or a
// new one named after the folder.
export function ruleFileFor(root, glob) {
  const dir = path.join(root, '.claude/rules');
  let files = [];
  try { files = fs.readdirSync(dir, { recursive: true }).map(String).filter((f) => f.endsWith('.md')); } catch { /* none yet */ }
  for (const f of files.sort()) {
    const paths = ruleFrontmatter(readSafe(path.join(dir, f))).paths || [];
    if (paths.length === 1 && paths[0] === glob) return { file: `.claude/rules/${f.replace(/\\/g, '/')}`, isNew: false };
  }
  const slug = glob.replace(/\/?\*\*.*$/, '').replace(/[*?{}[\]]/g, '').replace(/\/+$/, '').replace(/[/.]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase() || 'project';
  let name = `${slug}.md`, n = 2;
  while (files.includes(name)) name = `${slug}-${n++}.md`;
  return { file: `.claude/rules/${name}`, isNew: true };
}

// The text of a new folder-rule file holding one line.
export const folderBody = (glob, line) => `---\npaths:\n  - "${glob}"\n---\n\n${line}\n`;

// host.files for Claude Code.
export const files = {
  list: instructionFiles,
  kind: classify,
  main: mainFile,
  folderFile: ruleFileFor,
  folderBody,
  ownDirs: ['.claude'],
  longLines: LONG_LINES,
};
