// What Claude Code reads as knowledge beyond the project's instruction files: its auto memory, the
// person's own files in its config folder, and the files the sweep checks after every change.
import fs from 'node:fs';
import path from 'node:path';
import { rel as relPath } from '../../core/lines.js';
import { instructionFiles, classify } from './files.js';

const MAX_FILES = 400;
export const ROOT_FILES = ['CLAUDE.md', 'CLAUDE.local.md', 'AGENTS.md', 'GEMINI.md', '.cursorrules', '.github/copilot-instructions.md'];
const SKIP = new Set(['node_modules', '.git', 'worktrees', 'plugins', 'projects', 'cache', 'todos', 'shell-snapshots', 'statsig', 'ide', 'debug', 'file-history', 'session-env']);

// Claude Code's config folder, from the transcript path (<config>/projects/<slug>/<id>.jsonl), so a
// custom CLAUDE_CONFIG_DIR is found without guessing.
export function configDir(transcriptPath, env = process.env) {
  if (transcriptPath) {
    const projects = path.dirname(path.dirname(transcriptPath));
    if (path.basename(projects) === 'projects') return path.dirname(projects);
  }
  return env.CLAUDE_CONFIG_DIR || path.join(env.HOME || '', '.claude');
}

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

const md = (n) => n.endsWith('.md');

// Every file Claude Code reads as knowledge for this project: the project's instruction files,
// everything under .claude/, this project's auto memory, and the person's own
// CLAUDE.md, rules, skills, agents and commands.
export function knowledgeFiles(root, transcriptPath, env = process.env) {
  const out = new Set();
  for (const f of instructionFiles(root)) out.add(path.join(root, f));
  for (const f of ROOT_FILES) if (fs.existsSync(path.join(root, f))) out.add(path.join(root, f));
  walk(path.join(root, '.claude'), () => true, out, 4);
  if (transcriptPath) walk(path.join(path.dirname(transcriptPath), 'memory'), md, out, 1);
  const cfg = configDir(transcriptPath, env);
  if (fs.existsSync(path.join(cfg, 'CLAUDE.md'))) out.add(path.join(cfg, 'CLAUDE.md'));
  for (const sub of ['rules', 'skills', 'agents', 'commands']) walk(path.join(cfg, sub), md, out, 3);
  return [...out];
}

// Is this file in Claude Code's auto memory for any project?
export function isAutoMemory(abs, transcriptPath) {
  if (transcriptPath && abs.startsWith(path.join(path.dirname(transcriptPath), 'memory') + path.sep)) return true;
  return /[/\\]projects[/\\][^/\\]+[/\\]memory[/\\][^/\\]+\.md$/.test(abs);
}

// Outside the project: the person's own Claude Code files, a parent folder's CLAUDE.md, another
// project's .claude/ folder. Transcripts are the one thing in the config folder that is not knowledge.
function outsideKnowledge(abs, transcriptPath) {
  const cfg = configDir(transcriptPath);
  if (abs.startsWith(cfg + path.sep)) return !/[/\\]projects[/\\][^/\\]+[/\\][^/\\]+\.jsonl$/.test(abs);
  return /^(CLAUDE(\.local)?|AGENTS)\.md$/i.test(path.basename(abs)) || /[/\\]\.claude[/\\]/.test(abs);
}

// The kind of file a write goes to, for the core write guards: the project's own files by
// files.kind, plus 'automem' (Claude Code's auto memory), 'knowledge' (Claude Code's own files
// outside the project) and 'outside' (anything else outside the project).
export function writeKind(abs, root, afterText, transcriptPath) {
  if (isAutoMemory(abs, transcriptPath)) return 'automem';
  const r = relPath(root, abs);
  return r == null ? (outsideKnowledge(abs, transcriptPath) ? 'knowledge' : 'outside') : classify(r, afterText);
}

// Bash commands that write into instruction files, .claude/ or auto memory: the command text itself
// is what lands there, so a secret in it is refused before it runs.
export const WRITES_KNOWLEDGE = /(?:>>?|\btee\b(?:\s+-a)?|\bsed\s+-i\S*|\bcp\b|\bmv\b|\bcat\s*<<)[^|;&]*(?:CLAUDE(?:\.local)?\.md|AGENTS\.md|\.claude\/|\/memory\/[^/\s]+\.md)/;
