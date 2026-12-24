// @ts-check
// What Claude Code reads as knowledge beyond the project's instruction files: its auto memory, the
// person's own files in its config folder, and the files the sweep checks after every change.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rel as relPath } from '../../core/lines.js';
import { instructionFiles, classify } from './files.js';

/** @import { Env, WriteKind } from '../../core/host.js' */

const MAX_FILES = 400;
export const ROOT_FILES = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'GEMINI.md', '.cursorrules', '.github/copilot-instructions.md'];
const SKIP = new Set(['node_modules', '.git', 'worktrees', 'plugins', 'projects', 'cache', 'todos', 'shell-snapshots', 'statsig', 'ide', 'debug', 'file-history', 'session-env']);

// Claude Code's config folder, from the transcript path (<config>/projects/<slug>/<id>.jsonl), so a
// custom CLAUDE_CONFIG_DIR is found without guessing.
/** @param {string|null} [transcriptPath] @param {Env} [env] */
export function configDir(transcriptPath, env = process.env) {
  if (transcriptPath) {
    const projects = path.dirname(path.dirname(transcriptPath));
    if (path.basename(projects) === 'projects') return path.dirname(projects);
  }
  return env.CLAUDE_CONFIG_DIR || path.join(env.HOME || '', '.claude');
}

/** @param {string} dir @param {(name: string) => boolean} keep @param {Set<string>} out @param {number} depth */
function walk(dir, keep, out, depth) {
  if (out.size >= MAX_FILES || depth < 0) return;
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP.has(e.name)) walk(abs, keep, out, depth - 1); }
    else if ((e.isFile() || e.isSymbolicLink()) && keep(e.name)) out.add(abs);
    if (out.size >= MAX_FILES) return;
  }
}

const md = (/** @type {string} */ n) => n.endsWith('.md');

// The files the sweep checks: what Claude Code reads as instructions for this project. The project's
// instruction files, the .md files of its .claude/skills, agents, commands, agent memory and plans (never
// settings*.json or any other file under .claude/), this project's auto memory, and the files this
// session wrote that are of these kinds (`wrote`, absolute paths): any .md file of the person's own profile
// (CLAUDE.md, rules, skills, plans) or of another .claude folder only then, because another session, a tool or the person
// may change those at any time; a new file in the project, because the walk is kept for the session.
const SUBS = ['skills', 'agents', 'commands', 'agent-memory', 'plans'];
/** @param {string} root @param {string|null} transcriptPath @param {Env} [env] @param {{ wrote?: string[] }} [opts] */
export function knowledgeFiles(root, transcriptPath, env = process.env, { wrote = [] } = {}) {
  /** @type {Set<string>} */
  const out = new Set();
  // A session in the home folder: its .claude is the person's own profile (or one like it), swept only
  // once this session writes there, as below.
  const profileHere = isHome(root) || same(path.join(root, '.claude'), configDir(transcriptPath, env));
  for (const f of instructionFiles(root)) if (!profileHere || !f.startsWith('.claude/')) out.add(path.join(root, f));
  for (const f of ROOT_FILES) if (fs.existsSync(path.join(root, f))) out.add(path.join(root, f));
  if (!profileHere) for (const sub of SUBS) walk(path.join(root, '.claude', sub), md, out, 3);
  if (transcriptPath) walk(path.join(path.dirname(transcriptPath), 'memory'), md, out, 1);
  for (const f of wrote) if (isSwept(f, root, transcriptPath, env)) out.add(f);
  return [...out];
}

// Is this file (absolute) of a kind the sweep checks once this session writes it?
/** @param {string} abs @param {string} root @param {string|null} transcriptPath @param {Env} [env] */
export function isSwept(abs, root, transcriptPath, env = process.env) {
  if (!abs) return false;
  if (inClaudeFolder(abs, transcriptPath, env) || isAutoMemory(abs, transcriptPath)) return true;
  const r = root ? relPath(root, abs) : null;
  if (r == null) return false;
  return ROOT_FILES.includes(r) || /(^|\/)(CLAUDE(\.local)?|AGENTS)\.md$/i.test(r);
}

const real = (/** @type {string} */ p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const same = (/** @type {string} */ a, /** @type {string} */ b) => !!a && !!b && real(a) === real(b);
const isHome = (/** @type {string} */ root) => same(root, os.homedir());

// Is this an .md file in the person's profile or in a project's .claude folder (instructions, plans)? Not what Claude
// Code or a plugin keeps there for itself, nor a checkout under .claude/worktrees.
/** @param {string} abs @param {string|null} transcriptPath @param {Env} env */
function inClaudeFolder(abs, transcriptPath, env) {
  const cfg = configDir(transcriptPath, env) + path.sep;
  const r = abs.startsWith(cfg) && !/[/\\]\.claude[/\\]/.test(abs.slice(cfg.length)) ? abs.slice(cfg.length) : /^.*[/\\]\.claude[/\\](.+)$/s.exec(abs)?.[1];
  return !!r && md(r) && !SKIP.has(r.split(/[/\\]/)[0]);
}

// Is this file in Claude Code's auto memory for any project?
/** @param {string} abs @param {string|null} transcriptPath */
export function isAutoMemory(abs, transcriptPath) {
  if (transcriptPath && abs.startsWith(path.join(path.dirname(transcriptPath), 'memory') + path.sep)) return true;
  return /[/\\]projects[/\\][^/\\]+[/\\]memory[/\\][^/\\]+\.md$/.test(abs);
}

// Outside the project: the person's own Claude Code files, a parent folder's CLAUDE.md, another
// project's .claude/ folder. Transcripts are the one thing in the config folder that is not knowledge.
/** @param {string} abs @param {string|null} transcriptPath */
function outsideKnowledge(abs, transcriptPath) {
  if (/[/\\]settings\.local\.json$/.test(abs)) return false; // the file meant for a person's keys
  const cfg = configDir(transcriptPath);
  if (abs.startsWith(cfg + path.sep)) return !/[/\\]projects[/\\][^/\\]+[/\\][^/\\]+\.jsonl$/.test(abs);
  return /^(CLAUDE(\.local)?|AGENTS)\.md$/i.test(path.basename(abs)) || /[/\\]\.claude[/\\]/.test(abs);
}

// The kind of file a write goes to, for the core write guards: the project's own files by
// files.kind, plus 'automem' (Claude Code's auto memory), 'knowledge' (Claude Code's own files
// outside the project) and 'outside' (anything else outside the project).
/** @param {string} abs @param {string} root @param {string|null|undefined} afterText @param {string|null} transcriptPath @returns {WriteKind} */
export function writeKind(abs, root, afterText, transcriptPath) {
  if (isAutoMemory(abs, transcriptPath)) return 'automem';
  const r = relPath(root, abs);
  return r == null ? (outsideKnowledge(abs, transcriptPath) ? 'knowledge' : 'outside') : classify(r, afterText);
}

// Bash commands that write into instruction files, .claude/ (not settings.local.json, the file meant
// for a person's keys) or auto memory: the command text itself is what lands there, so a secret in it
// is refused before it runs.
export const WRITES_KNOWLEDGE = /(?:>>?|\btee\b(?:\s+-a)?|\bsed\s+-i\S*|\bcp\b|\bmv\b|\bcat\s*<<)[^|;&]*(?:CLAUDE(?:\.local)?\.md|AGENTS\.md|\.claude\/(?!settings\.local\.json)|\/memory\/[^/\s]+\.md)/;
