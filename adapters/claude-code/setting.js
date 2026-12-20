// @ts-check
// The plugin's own setting in Claude Code: the "Share rules with your other repos?" option, kept in
// the person's user settings under pluginConfigs["<plugin>@<marketplace>"]. Which id that is, what the
// person saved there, saving a location they named (sutarta shared use), and the guard that keeps
// any other command or edit of the agent's from changing it: a location there counts as their yes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { shellView } from '../../core/shell.js';
import { codeOf } from '../../core/store.js';
import { runHost } from '../../core/out.js';
import { configDir } from './knowledge.js';

/** @import { Env, SaveResult, ToolCall } from '../../core/host.js' */
/** @import { Parsed } from '../../core/shell.js' */

const MAX = 1 << 20;
export const MIN_VERSION = '2.1.285'; // the first Claude Code with `claude plugin configure`

// The plugin's id as Claude Code knows it. From its data folder (…/plugins/data/<plugin>-<marketplace>),
// which Claude Code names for every install; else from the install folder (…/plugins/cache/<marketplace>/
// <plugin>/<version>; a marketplace in a local folder runs from that folder instead). The command gets
// it from the session start (SUTARTA_PLUGIN_ID).
/** @param {Env} env */
export function pluginId(env) {
  const data = String(env.CLAUDE_PLUGIN_DATA || '').replace(/[\\/]+$/, '');
  const m = /[\\/]plugins[\\/]data[\\/]sutarta-([A-Za-z0-9._-]+)$/.exec(data);
  if (m) return `sutarta@${m[1]}`;
  const c = /[\\/]plugins[\\/]cache[\\/]([^\\/]+)[\\/]sutarta[\\/][^\\/]+[\\/]?$/.exec(String(env.CLAUDE_PLUGIN_ROOT || ''));
  if (c) return `sutarta@${c[1]}`;
  const given = env.SUTARTA_PLUGIN_ID || '';
  if (!env.CLAUDE_PLUGIN_ROOT && /^sutarta@[A-Za-z0-9._-]+$/.test(given)) return given;
  return 'sutarta@sutarta';
}

/** @param {Env} env @param {string|null} transcriptPath */
const settingsFile = (env, transcriptPath) => path.join(configDir(transcriptPath, env), 'settings.json');

// The locations the person saved for this plugin, from this marketplace: '' when none, null when the
// settings can't be read (then nothing is concluded from them). Only user settings: Claude Code never
// reads pluginConfigs from a project's, and managed ones are an admin's.
/** @param {Env} env @param {string|null} transcriptPath @returns {string|null} */
export function personSet(env, transcriptPath) {
  const o = savedOptions(env, transcriptPath);
  return o === null ? null : typeof o.shared_space === 'string' ? o.shared_space.trim() : '';
}
// Every option the person saved for this plugin ({} when none), or null when the settings can't be read.
/** @param {Env} env @param {string|null} transcriptPath @returns {Record<string, unknown>|null} */
export function savedOptions(env, transcriptPath) {
  let text;
  try {
    const file = settingsFile(env, transcriptPath);
    if (fs.statSync(file).size > MAX) return null;
    text = fs.readFileSync(file, 'utf8');
  } catch (e) { return codeOf(e) === 'ENOENT' ? {} : null; }
  try {
    const all = JSON.parse(text).pluginConfigs;
    if (all !== undefined && (!all || typeof all !== 'object' || Array.isArray(all))) return null;
    const id = pluginId(env);
    const mine = all && Object.hasOwn(all, id) ? all[id] : undefined;
    const o = mine === undefined ? {} : mine?.options ?? {};
    // Something else where the options belong: not read, so nothing is concluded from it.
    return (mine === undefined || (mine && typeof mine === 'object')) && typeof o === 'object' && !Array.isArray(o) ? o : null;
  } catch { return null; }
}

// Save the option (the whole value) with Claude Code's own command. { ok } | { unsupported } (no such
// command here: older than MIN_VERSION, or no claude on PATH) | { error }, never with the value in it.
/** @param {string} value @param {Env} env @param {string|null} transcriptPath @returns {SaveResult} */
export function saveShared(value, env, transcriptPath) {
  return saveOption({ shared_space: value }, () => personSet(env, transcriptPath) === value, env);
}
// "Keep usage stats" (usage_stats), saved the same way.
/** @param {boolean} on @param {Env} env @param {string|null} transcriptPath @returns {SaveResult} */
export function saveStats(on, env, transcriptPath) {
  return saveOption({ usage_stats: on }, () => (savedOptions(env, transcriptPath) || {}).usage_stats === on, env);
}
/** @param {Record<string, unknown>} values @param {() => boolean} saved @param {Env} env @returns {SaveResult} */
function saveOption(values, saved, env) {
  const r = runHost('claude', ['plugin', 'configure', pluginId(env), '--values-stdin'], JSON.stringify(values), { encoding: 'utf8', timeout: 60000, env });
  if ('refused' in r) return { error: 'what would be saved holds a value from a .env file' };
  if (r.error) return codeOf(r.error) === 'ENOENT' ? { unsupported: true } : { error: 'claude plugin configure did not finish' };
  const said = `${r.stderr || ''}\n${r.stdout || ''}`;
  if (r.status !== 0 && /unknown (?:command|option)/i.test(said)) return { unsupported: true };
  if (saved()) return { ok: true };
  if (/No installed plugin has the id/i.test(said)) return { error: `Claude Code has no installed plugin ${pluginId(env)} (a plugin loaded with --plugin-dir has no saved settings)` };
  return { error: `claude plugin configure ended with code ${r.status} and the setting isn't saved` };
}

// --- the guard -----------------------------------------------------------------------------------

const DENY = 'sutarta: this setting isn\'t changed directly. Usage stats need approval through sutarta stats on or off. When they have named a folder or git URL in their own message: sutarta shared use <it>. To take one out, they clear it in /config.';
const DENY_FILE = 'sutarta: this names Claude Code\'s own settings file, which holds a choice that is the person\'s, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.';
const NAMES = /pluginConfigs|sutarta@|shared_space|shared_delivery|usage_stats/;
const real = (/** @type {string} */ p) => { try { return fs.realpathSync(p); } catch { try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { return path.resolve(p); } } };
// What the settings text says about sutarta, for comparing (null: not readable as settings).
/** @param {string} text */
function ours(text) {
  if (!String(text || '').trim()) return '{}';
  try {
    const all = JSON.parse(text).pluginConfigs || {};
    return JSON.stringify(Object.fromEntries(Object.entries(all).filter(([id]) => id.startsWith('sutarta@')).sort()));
  } catch { return null; }
}

// Commands that only read the files they are given, and the parts of a line that run nothing.
const READERS = new Set(['cat', 'head', 'tail', 'grep', 'egrep', 'fgrep', 'rg', 'jq', 'less', 'more', 'wc', 'ls', 'stat', 'file', 'diff', 'cmp', 'echo', 'printf', 'test', '[', 'cd', 'pwd', 'true', 'export', 'for']);
// Git commands that leave the files alone: a path there is read, or is words in a message.
const GIT = new Set(['log', 'diff', 'show', 'status', 'blame', 'grep', 'add', 'commit', 'tag']);
/** @param {string[]} argv */
function readsOnly(argv) {
  const name = path.basename(argv[0] || ''), rest = argv.slice(1);
  if (name === 'jq') return !rest.some((w) => /^(?:-[A-Za-z]*i|--in-?place)/.test(w));
  if (name === 'rg') return !rest.some((w) => /^--pre(?:=|$)/.test(w));
  if (name === 'less') return !rest.some((w) => /^(?:-[A-Za-z]*[oO]|--log-file)/i.test(w));
  if (name === 'git') {
    let i = 0;
    while (/^-/.test(rest[i] || '')) i += /^-[cC]$/.test(rest[i]) ? 2 : 1;
    return GIT.has(rest[i]) && !rest.some((w) => /^--output/.test(w));
  }
  if (name === 'gh') return /^(?:pr|issue)$/.test(rest[0] || ''); // words in a title or body
  return name === 'sutarta' || READERS.has(name);
}
// The same parsed words drive both the reader allowlist and path checks.
// An expansion can run another program even in a reader's argument.
/** @param {Parsed} part */
function plainlyReads(part) {
  return !part.incomplete && !part.substitution &&
    part.redirects.every(({ op, target }) => op === '<' || target === '/dev/null' || (op === '>&' && /^\d+$/.test(target))) &&
    (!part.argv.length || readsOnly(part.argv));
}

const ASK = { ask: 'sutarta: this command may change plugin settings. Review the command and its target before approving.' };

// Resolve known variables and directory changes on parsed arguments. Never
// parse the joined words as shell source a second time.
/** @param {Parsed[]} parts @param {string} cwd @param {string} file */
function fileDecision(parts, cwd, file) {
  const home = os.homedir();
  /** @type {Record<string, string>} */
  const vars = { HOME: home, PWD: path.resolve(cwd || '.'), CLAUDE_CONFIG_DIR: path.dirname(file) };
  const fill = (/** @type {string} */ text) => text.replace(/\$(?:\{(\w+)(?::?-([^{}]*))?\}|(\w+))/g,
    (m, a, or, b) => Object.hasOwn(vars, a || b) ? vars[a || b] : or ?? m);
  const tilde = (/** @type {string} */ w) => w.replace(/^~(?=\/|$)/, () => home);
  const fold = (/** @type {string} */ p) => (process.platform === 'linux' ? p : p.toLowerCase());
  const target = fold(real(file));
  const bases = [path.resolve(cwd || '.')];
  let uncertain = false;
  for (const { tokens, argv, env, dynamic, incomplete, substitution } of parts) {
    for (const [k, v] of Object.entries(env)) vars[k] = tilde(fill(v));
    if (argv[0] === 'export') for (const arg of argv.slice(1)) {
      const match = /^(\w+)=(.*)$/s.exec(arg);
      if (match) vars[match[1]] = tilde(fill(match[2]));
    }
    const to = /^(?:cd|pushd)$/.test(argv[0]) ? argv.slice(1).find((w) => !w.startsWith('-')) || home : argv[argv.indexOf('-C', 1) + 1 || argv.length];
    if (to) bases.push(path.resolve(bases[bases.length - 1], tilde(fill(to))));
    for (const token of tokens) {
      const word = fill(token);
      const settings = /settings\.json/i.test(word);
      const unresolved = (dynamic && /[$`*?\[]/.test(word)) || incomplete || substitution;
      if (unresolved && (settings || word.includes(path.dirname(file) + '/') || /\.claude\//.test(word) ||
          bases.includes(path.dirname(file)) || NAMES.test(word))) uncertain = true;
      if (!settings) continue;
      const lower = fold(word);
      for (const p of [fold(file), target]) {
        for (let i = lower.indexOf(p); i >= 0; i = lower.indexOf(p, i + 1)) if (!/^[.-]*\w/.test(lower.slice(i + p.length))) return DENY_FILE;
      }
      // A path may be an argument, an option value or a literal in inline code.
      for (const w of [word, ...word.split(/[\s"'`<>|;&()=,{}[\]]+/)]) {
        const p = tilde(w.replace(/^@/, '').replace(/[.:!?]+$/, ''));
        if (/(?:^|\/)settings\.json$/i.test(p) && bases.some((b) => fold(real(path.resolve(b, p))) === target)) return DENY_FILE;
      }
      if (fold(real(path.join(home, '.claude', 'settings.json'))) === target && /(?:homedir|\bhome|(?<!\$\{?)\bHOME)\W{1,12}\.claude\W{1,8}settings\.json(?![.-]*\w)/.test(word)) return DENY_FILE;
    }
  }
  return uncertain ? ASK : null;
}

/** @param {string} command @param {string} cwd @param {string} file */
function shellChanges(command, cwd, file) {
  const { parts, text } = shellView(command);
  let uncertain = false;
  for (const part of parts) {
    const { argv, tokens, dynamic, incomplete, substitution } = part;
    const [program, ...args] = argv;
    const base = path.basename(program || '');
    const plugin = args.some((w) => w === 'plugin' || w === 'plugins');
    const config = args.some((w) => w === 'configure' || /^--config(?:=|$)/.test(w));
    if (base === 'claude' && plugin && config && args.some((w) => /sutarta/i.test(w))) return DENY;
    // Even when a variable, substitution or unfinished quote hides the
    // action or target, a possible plugin command must reach the person.
    if (dynamic || incomplete || substitution) {
      const line = tokens.join(' ');
      if ((base === 'claude' && (plugin || config || /[$`*?\[]/.test(args[0] || ''))) ||
          (plugin && /[$`]/.test(base)) || (!plainlyReads(part) && /\bclaude\s+plugins?\b|SUTARTA_PLUGIN_ID/.test(line))) uncertain = true;
    }
  }
  if (!parts.every(plainlyReads)) {
    if (/settings\.json/i.test(text) && NAMES.test(text)) return DENY;
    const decision = fileDecision(parts, cwd, file);
    if (decision) return decision;
  }
  return uncertain ? ASK : null;
}

// Why this call may not run (it would change the setting some other way than sutarta shared use), or null.
/** @param {ToolCall} call @param {{ cwd: string, env: Env, transcriptPath: string|null }} at @returns {string|{ ask: string }|null} */
export function guardSetting(call, { cwd, env, transcriptPath }) {
  const file = settingsFile(env, transcriptPath);
  if (call.kind === 'shell') return shellChanges(String(call.command || ''), cwd, file);
  if (call.kind !== 'write' || !call.file || path.basename(call.file) !== 'settings.json') return null;
  if (real(path.resolve(cwd || '.', call.file)) !== real(file)) return null;
  const before = call.edit ? ours(call.edit.before) : null, after = call.edit ? ours(call.edit.after) : null;
  if (before != null && after != null) return before === after ? null : DENY;
  return NAMES.test(String(call.text || '')) || (call.edit && NAMES.test(call.edit.before + call.edit.after) && before !== after) ? DENY : null;
}
