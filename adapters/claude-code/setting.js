// The plugin's own setting in Claude Code: the "Share rules with your other repos?" option, kept in
// the person's user settings under pluginConfigs["<plugin>@<marketplace>"]. Which id that is, what the
// person saved there, saving a location they named (sutarta shared use), and the guard that keeps
// any other command or edit of the agent's from changing it: a location there counts as their yes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { commands } from '../../core/shell.js';
import { configDir } from './knowledge.js';

const MAX = 1 << 20;
export const MIN_VERSION = '2.1.285'; // the first Claude Code with `claude plugin configure`

// The plugin's id as Claude Code knows it. From its data folder (…/plugins/data/<plugin>-<marketplace>),
// which Claude Code names for every install; else from the install folder (…/plugins/cache/<marketplace>/
// <plugin>/<version>; a marketplace in a local folder runs from that folder instead). The command gets
// it from the session start (SUTARTA_PLUGIN_ID).
export function pluginId(env) {
  const data = String(env.CLAUDE_PLUGIN_DATA || '').replace(/[\\/]+$/, '');
  const m = /[\\/]plugins[\\/]data[\\/]sutarta-([A-Za-z0-9._-]+)$/.exec(data);
  if (m) return `sutarta@${m[1]}`;
  const c = /[\\/]plugins[\\/]cache[\\/]([^\\/]+)[\\/]sutarta[\\/][^\\/]+[\\/]?$/.exec(String(env.CLAUDE_PLUGIN_ROOT || ''));
  if (c) return `sutarta@${c[1]}`;
  if (!env.CLAUDE_PLUGIN_ROOT && /^sutarta@[A-Za-z0-9._-]+$/.test(env.SUTARTA_PLUGIN_ID || '')) return env.SUTARTA_PLUGIN_ID;
  return 'sutarta@sutarta';
}

const settingsFile = (env, transcriptPath) => path.join(configDir(transcriptPath, env), 'settings.json');

// The locations the person saved for this plugin, from this marketplace: '' when none, null when the
// settings can't be read (then nothing is concluded from them). Only user settings: Claude Code never
// reads pluginConfigs from a project's, and managed ones are an admin's. shared_space, once saved
// (also empty), replaces shared_memory, its name in 0.2.1.
export function personSet(env, transcriptPath) {
  let text;
  try {
    const file = settingsFile(env, transcriptPath);
    if (fs.statSync(file).size > MAX) return null;
    text = fs.readFileSync(file, 'utf8');
  } catch (e) { return e.code === 'ENOENT' ? '' : null; }
  try {
    const all = JSON.parse(text).pluginConfigs;
    const id = pluginId(env);
    const o = (all && Object.hasOwn(all, id) && all[id] && all[id].options) || {};
    const v = typeof o.shared_space === 'string' ? o.shared_space : o.shared_memory;
    return typeof v === 'string' ? v.trim() : '';
  } catch { return null; }
}

// Save the option (the whole value) with Claude Code's own command. { ok } | { unsupported } (no such
// command here: older than MIN_VERSION, or no claude on PATH) | { error }, never with the value in it.
export function saveShared(value, env, transcriptPath) {
  const r = spawnSync('claude', ['plugin', 'configure', pluginId(env), '--values-stdin'], { input: JSON.stringify({ shared_space: value }), encoding: 'utf8', timeout: 60000, env });
  if (r.error) return r.error.code === 'ENOENT' ? { unsupported: true } : { error: 'claude plugin configure did not finish' };
  const said = `${r.stderr || ''}\n${r.stdout || ''}`;
  if (r.status !== 0 && /unknown (?:command|option)/i.test(said)) return { unsupported: true };
  if (personSet(env, transcriptPath) === value) return { ok: true };
  if (/No installed plugin has the id/i.test(said)) return { error: `Claude Code has no installed plugin ${pluginId(env)} (a plugin loaded with --plugin-dir has no saved settings)` };
  return { error: `claude plugin configure ended with code ${r.status} and the setting isn't saved` };
}

// --- the guard -----------------------------------------------------------------------------------

const DENY = 'sutarta: where this person\'s repos share rules is theirs to choose, so this setting isn\'t changed directly. When they have named a folder or git URL in their own message: sutarta shared use <it>. To take one out, they clear it in /config.';
const NAMES = /pluginConfigs|sutarta@|shared_space|shared_memory/;
const READERS = new Set(['cat', 'head', 'tail', 'grep', 'egrep', 'rg', 'jq', 'less', 'more', 'wc', 'ls', 'stat', 'file', 'diff', 'echo', 'printf', 'git']);
const real = (p) => { try { return fs.realpathSync(p); } catch { try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { return path.resolve(p); } } };
// What the settings text says about sutarta, for comparing (null: not readable as settings).
function ours(text) {
  if (!String(text || '').trim()) return '{}';
  try {
    const all = JSON.parse(text).pluginConfigs || {};
    return JSON.stringify(Object.fromEntries(Object.entries(all).filter(([id]) => id.startsWith('sutarta@')).sort()));
  } catch { return null; }
}
const read = (f) => { try { return fs.statSync(f).size > MAX ? null : fs.readFileSync(f, 'utf8'); } catch { return null; } };

function shellChanges(command, cwd, file) {
  if (!/settings\.json|configure|--config/.test(command)) return false;
  const list = commands(command);
  for (const c of list) {
    const a = c.argv, rest = a.slice(1).join(' ');
    // `claude plugin configure sutarta@…`, also by path or through a variable; `install … --config`.
    const isClaude = path.basename(a[0] || '') === 'claude' || /^\$/.test(a[0] || '');
    if (isClaude && /\bplugins?\b/.test(rest) && (/\bconfigure\b/.test(rest) || /--config\b/.test(rest)) && /sutarta|[$`]/i.test(rest)) return true;
  }
  if (!/settings\.json/.test(command)) return false;
  const reads = !/>|\btee\b/.test(command.replace(/2>\s*(?:\/dev\/null|&1)/g, '')) && list.every((c) => READERS.has(path.basename(c.argv[0] || '')) || c.argv[0] === 'cd');
  if (reads) return false;
  if (NAMES.test(command)) return true;
  // A prepared file put over the settings: what it says about sutarta must be what is there now.
  const now = ours(read(file));
  const abs = (w) => real(path.resolve(cwd || '.', w.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/)/, os.homedir())));
  const named = list.flatMap((c) => c.argv.slice(1)).filter((w) => w && !w.startsWith('-')).map(abs);
  if (!named.includes(real(file))) return false;
  return named.some((f) => { if (f === real(file)) return false; const t = read(f); return t != null && NAMES.test(t) && ours(t) !== now; });
}

// Why this call may not run (it would change the setting some other way than sutarta shared use), or null.
export function guardSetting(call, { cwd, env, transcriptPath }) {
  const file = settingsFile(env, transcriptPath);
  if (call.kind === 'shell') return shellChanges(String(call.command || ''), cwd, file) ? DENY : null;
  if (call.kind !== 'write' || !call.file || path.basename(call.file) !== 'settings.json') return null;
  if (real(path.resolve(cwd || '.', call.file)) !== real(file)) return null;
  const before = call.edit ? ours(call.edit.before) : null, after = call.edit ? ours(call.edit.after) : null;
  if (before != null && after != null) return before === after ? null : DENY;
  return NAMES.test(String(call.text || '')) || (call.edit && NAMES.test(call.edit.before + call.edit.after) && before !== after) ? DENY : null;
}
