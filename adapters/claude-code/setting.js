// @ts-check
// The plugin's own setting in Claude Code: the "Share rules with your other repos?" option, kept in
// the person's user settings under pluginConfigs["<plugin>@<marketplace>"]. Which id that is, what the
// person saved there, saving a location they named (sutarta shared use), and the guard that keeps
// any other command or edit of the agent's from changing it: a location there counts as their yes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { commands } from '../../core/shell.js';
import { strictParts, runOf, runsText, inlineCode, setsSpecial, readsOnly } from '../../core/strict.js';
import { codeOf } from '../../core/store.js';
import { writesInto, writtenBy, OVER } from '../../core/guards.js';
import { configDir } from './knowledge.js';

/** @import { Env, SaveResult, ToolCall } from '../../core/host.js' */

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
    const id = pluginId(env);
    const o = (all && Object.hasOwn(all, id) && all[id] && all[id].options) || {};
    return o && typeof o === 'object' ? o : {};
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
  const r = spawnSync('claude', ['plugin', 'configure', pluginId(env), '--values-stdin'], { input: JSON.stringify(values), encoding: 'utf8', timeout: 60000, env });
  if (r.error) return codeOf(r.error) === 'ENOENT' ? { unsupported: true } : { error: 'claude plugin configure did not finish' };
  const said = `${r.stderr || ''}\n${r.stdout || ''}`;
  if (r.status !== 0 && /unknown (?:command|option)/i.test(said)) return { unsupported: true };
  if (saved()) return { ok: true };
  if (/No installed plugin has the id/i.test(said)) return { error: `Claude Code has no installed plugin ${pluginId(env)} (a plugin loaded with --plugin-dir has no saved settings)` };
  return { error: `claude plugin configure ended with code ${r.status} and the setting isn't saved` };
}

// --- the guard -----------------------------------------------------------------------------------

const DENY = 'sutarta: where this person\'s repos share rules is theirs to choose, so this setting isn\'t changed directly. When they have named a folder or git URL in their own message: sutarta shared use <it>. To take one out, they clear it in /config.';
const ALONE = 'In a longer command, run the part that reads it on its own.';
const DENY_FILE = `sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, plainly: cat, head, grep, less or jq, with no redirect or $(…). ${ALONE} Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.`;
const NAMES = /pluginConfigs|sutarta@|shared_space/;
const real = (/** @type {string} */ p) => { try { return fs.realpathSync(p); } catch { try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { return path.resolve(p); } } };
// What the settings text says about sutarta, for comparing (null: not readable as settings).
// env: with the variables it sets for sutarta.
/** @param {string} text @param {{ env?: boolean }} [opts] */
function ours(text, { env = false } = {}) {
  if (!String(text || '').trim()) return '{}';
  try {
    const all = JSON.parse(text), of = (/** @type {object} */ o, /** @type {RegExp} */ re) => Object.entries(o || {}).filter(([k]) => re.test(k)).sort();
    return JSON.stringify(Object.fromEntries([...of(all.pluginConfigs, /^sutarta@/), ...(env ? of(all.env, /^SUTARTA_/) : [])]));
  } catch { return null; }
}

// Is the whole line plainly read-only? Text in quotes runs nothing, unless it holds a $(…).
/** @param {string} command */
function plainlyReads(command) {
  const bare = command
    .replace(/\$\(cat <<-?\s*(['"])(\w+)\1\n[\s\S]*?\n\s*\2\s*\)/g, 'Q') // a message passed as a quoted heredoc
    .replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\[\s\S]/g, (m) => {
      if (m[0] === '\\') return /\s/.test(m[1]) ? (m[1] === '\n' ? ' ' : 'Q') : /\w/.test(m[1]) ? m[1] : 'Q';
      if (m[0] === '"' && /`|\$\(/.test(m.replace(/\\[\s\S]/g, ''))) return m;
      return /^[\w@%+=:,./~-]+$/.test(m.slice(1, -1)) ? m.slice(1, -1) : 'Q';
    })
    .replace(/(?:\d|&)?>\s*\/dev\/null(?![\w/.])|\d?>&\d/g, ' ');
  return !/>|`|\$\(|<\(/.test(bare) && commands(bare).every((c) => readsOnly(c.argv));
}
const fold = (/** @type {string} */ p) => (process.platform === 'linux' ? p : p.toLowerCase());
// Programs that write files whose names stand in what they read (an archive, a patch, another version), not
// in the line. ANYWHERE: some of them also write outside the folder they run in.
const UNPACKS = /^(?:git|hg|svn|jj|(?:bsd|gnu|g|s)?tar|(?:bsd|g)?cpio|pax|(?:bsd)?unzip|7z\w*|unrar|rar|unar|unxar|xar|jar|ar|ditto|g?patch|aunpack|atool|dtrx|borg|restic|wget|uudecode|unshar|shar|stow)$/;
const ANYWHERE = /^(?:(?:bsd|g)?cpio|pax|g?patch|uudecode|unshar|shar)$/;
const LONGEST = 1000; // ms this reading may take; then the plain check decides
const tilde = (/** @type {string} */ w) => w.replace(/^~(?=\/|$)/, () => os.homedir());
// Does the line only read this file, next to commands that plainly have nothing to do with it? Each of
// those is written out in full, runs no code given in the line, gets nothing from a pipe, and names
// neither the file, its folder, nor a folder above it. Anything else is not clear, so no.
/** @param {string} command @param {string} cwd @param {string} file */
function readsBeside(command, cwd, file) {
  try { return besideOthers(command, cwd, file); } catch { return false; }
}
/** @param {string} command @param {string} cwd @param {string} file */
function besideOthers(command, cwd, file) {
  const parts = strictParts(command), until = Date.now() + LONGEST;
  if (!parts) return false;
  /** @type {Map<string, string>} */
  const known = new Map();
  const at = (/** @type {string} */ p) => {
    if (Date.now() > until) throw new Error('too long');
    let to = known.get(p);
    if (to === undefined) known.set(p, to = fold(real(p)));
    return to;
  };
  const dir = `${at(path.dirname(file))}/`;
  const inside = (/** @type {string} */ p) => `${at(p)}/`.startsWith(dir);
  const above = (/** @type {string} */ p) => dir.startsWith(`${at(p).replace(/\/$/, '')}/`);
  // Every folder the line may be in when a command runs.
  let bases = [path.resolve(cwd || '.')];
  const runs = parts.map((part) => ({ part, run: runOf(part) }));
  const again = parts.some((p) => p.words.some((w) => /^(?:for|while|until)$/.test(w.raw)));
  for (const { run: { name, words } } of runs) {
    if (name !== 'cd') continue;
    const [to, more] = words.slice(1).filter((w) => !/^-[A-Za-z-]/.test(w.text));
    // zsh's cd old new, cd -2 and cd +2; a step up that a loop repeats.
    if (more || to?.live || /^(?:[-+]|~[^/])/.test(to?.text || '') || (again && to && !/^[~/]/.test(to.text))) return false;
    bases = [...new Set([...bases, ...bases.map((b) => path.resolve(b, tilde(to ? to.text : '~')))])];
    if (bases.length > 32) return false;
  }
  if (bases.some(inside)) return false;
  const overIt = bases.some(above);
  const apart = (/** @type {import('../../core/strict.js').Word} */ { text, live }) => !live && !/^~[^/]/.test(text)
    && [text, ...text.split(/[=:,]/), /[~/.].*/.exec(text)?.[0] || ''].every((w) => !w || bases.every((b) => { const p = path.resolve(b, tilde(w)); return !inside(p) && !above(p); }));
  return runs.every(({ part, run }) => {
    const { name, words, wrapped } = run;
    const names = [part.raw, ...part.words.map((w) => w.text)].some((t) => /settings\.json|\.claude\b/i.test(t) || NAMES.test(t));
    if (!part.out.every(apart) || (names && part.out.length) || setsSpecial(run)) return false;
    if (!name || name === 'export' || name === 'for') return !names;
    if (runsText(run)) return false;
    if (!wrapped && readsOnly(words.map((w) => w.text))) return true;
    if (names || part.piped || inlineCode(run) || !part.words.every(apart)) return false;
    if (wrapped && part.words.some((w) => w.text === 'xargs' || /^-\w*S/.test(w.text))) return false; // what it runs comes from elsewhere
    if (/^(?:pushd|popd|ln|mount)$/.test(name)) return false; // another folder, under a name not known here
    const programs = part.words.map((w) => path.basename(w.text));
    return !programs.some((p) => ANYWHERE.test(p) || (overIt && UNPACKS.test(p))) && !(/tar$/.test(name) && part.words.some((w) => /^-?[A-Za-z]*P|^--(?:abs|to-c|check|use-c)/.test(w.text)));
  });
}
// Does the line name this settings file: by its path, from the folder it goes to, through ~, $HOME or
// a variable set in the same line, or joined from the home folder in a one-liner?
/** @param {string} command @param {string} cwd @param {string} file */
function namesFile(command, cwd, file) {
  const home = os.homedir();
  /** @type {Record<string, string>} */
  const vars = { HOME: home, PWD: path.resolve(cwd || '.'), CLAUDE_CONFIG_DIR: path.dirname(file) };
  const fill = (/** @type {string} */ text) => {
    for (let i = 0; i < 3; i++) text = text.replace(/\$(?:\{(\w+)(?::?-([^{}]*))?\}|(\w+))/g, (m, a, or, b) => (Object.hasOwn(vars, a || b) ? vars[a || b] : or ?? m));
    return text;
  };
  for (const m of command.matchAll(/(?:^|[;&\n(]|\bexport\s)\s*([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s;&|]*)(?=\s*(?:$|[;&\n]))/g)) {
    vars[m[1]] = tilde(fill(m[2].replace(/^(["'])([\s\S]*)\1$/, '$2')));
  }
  const line = fill(command);
  const target = fold(real(file));
  // Written out in full, also with a space in it.
  const spaced = fold(line.replace(/\\ /g, ' '));
  for (const p of [fold(file), target]) {
    for (let i = spaced.indexOf(p); i >= 0; i = spaced.indexOf(p, i + 1)) if (!/^[.-]*\w/.test(spaced.slice(i + p.length))) return true;
  }
  const bases = [path.resolve(cwd || '.')];
  for (const { argv } of commands(line)) {
    const to = /^(?:cd|pushd)$/.test(argv[0]) ? argv.slice(1).find((w) => !w.startsWith('-')) || home : argv[argv.indexOf('-C', 1) + 1 || argv.length];
    if (to) bases.push(path.resolve(bases[bases.length - 1], tilde(to)));
  }
  for (const w of line.split(/[\s"'`<>|;&()=,{}[\]]+/)) {
    const p = tilde(w.replace(/^@/, '').replace(/[.:!?]+$/, ''));
    if (/(?:^|\/)settings\.json$/i.test(p) && bases.some((b) => fold(real(path.resolve(b, p))) === target)) return true;
  }
  return fold(real(path.join(home, '.claude', 'settings.json'))) === target && /(?:homedir|\bhome|(?<!\$\{?)\bHOME)\W{1,12}\.claude\W{1,8}settings\.json(?![.-]*\w)/.test(command);
}

// `claude plugin configure sutarta@…`, also by path or through a variable; `install … --config`.
const configures = (/** @type {string} */ command) => /configure|--config/i.test(command) && commands(command).some(({ argv: a }) => {
  const rest = a.slice(1).join(' ');
  return (path.basename(a[0] || '') === 'claude' || /^\$/.test(a[0] || '')) && /\bplugins?\b/.test(rest) && /\bconfigure\b|--config\b/.test(rest) && /sutarta|[$`]/i.test(rest);
});
// Why a shell command may not run, or null. A script that never names the file isn't seen here.
/** @param {string} command @param {string} cwd @param {string} file */
function shellChanges(command, cwd, file) {
  if (configures(command)) return DENY;
  if (plainlyReads(command)) return null;
  const why = !/settings\.json/i.test(command) ? null : NAMES.test(command) ? `${DENY} Reading the settings file is fine: cat, head, grep, less or jq, with no redirect or $(…). ${ALONE}` // whichever settings.json it is: its path may not resolve here
    : namesFile(command, cwd, file) ? DENY_FILE : null;
  return why ? (readsBeside(command, cwd, file) ? null : why) : { in: DENY_FILE, over: OVER, no: null }[writesInto(command, cwd, [file]) || 'no'];
}

// Why this call may not run (it would change the setting some other way than sutarta shared use), or null.
/** @param {ToolCall} call @param {{ cwd: string, env: Env, transcriptPath: string|null }} at @returns {string|null} */
export function guardSetting(call, { cwd, env, transcriptPath }) {
  const file = settingsFile(env, transcriptPath);
  if (call.kind === 'shell') return shellChanges(String(call.command || ''), cwd, file);
  if (call.kind !== 'write' || !call.file || path.basename(call.file) !== 'settings.json') return null;
  if (real(path.resolve(cwd || '.', call.file)) !== real(file)) return null;
  const before = call.edit ? ours(call.edit.before) : null, after = call.edit ? ours(call.edit.after) : null;
  if (before != null && after != null) return before === after ? null : DENY;
  return NAMES.test(String(call.text || '')) || (call.edit && NAMES.test(call.edit.before + call.edit.after) && before !== after) ? DENY : null;
}

// The same for a settings file that isn't this session's: another agent's, or another profile's. What it sets for sutarta
// is left alone; the rest of the file is edited with the tool for that, where the change can be seen.
const OTHER = "sutarta: Claude Code's settings.json also says where this person's repos share rules, which is theirs to choose in Claude Code itself, so leave out what is about sutarta there and change other settings in that file only with your file editing tool, not in a shell command. Reading it is fine, and so is a copy somewhere else.";
const UNTOLD = "sutarta: whether this changes Claude Code's settings.json can't be told from the command, and that file also says where this person's repos share rules, which is theirs to choose. Reading it is fine: cat, grep or jq on its own, or a copy somewhere else. Change its other settings with your file editing tool.";
// Programs that take a text they are given as something to do, so a path in it isn't only mentioned.
const TAKES_CODE = /^(?:(?:ba|z|da|k|mk|tc|c|fi|a)?sh|python[\d.]*|node|deno|bun|tsx|perl|ruby|php|lua|osascript|[gmn]?awk|g?sed|tclsh|expect|swift|Rscript|pwsh|ed|ex|vim?|nvim|emacs|sqlite3|psql|mysql|make|find|fd|ssh|su|doas|watch|parallel|xargs|script|tmux|screen|at|batch|crontab|setsid|stdbuf|caffeinate|chroot|docker|npm|pnpm|yarn)$/;
// Is it plain that a line that names the file writes nothing there? Each part of it then shows or copies it, to a place
// that can be read off and is another, or doesn't name it. A script that is given the path can do anything with it.
/** @param {string} command @param {string} cwd @param {string} file */
function plainlyElsewhere(command, cwd, file) {
  const parts = strictParts(command) || strictParts(command, 0, true);
  if (!parts) return false;
  const runs = parts.map((part) => ({ part, run: runOf(part) })), target = fold(real(file));
  let before = '', here = path.resolve(cwd || '.');
  const full = (/** @type {string} */ w) => path.resolve(here, tilde(w.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, '~')));
  // What a variable, a $(…) or a pattern makes of a target isn't known, but often where it is: /tmp/copy-$(date).json.
  const elsewhere = (/** @type {{ text: string, live: boolean }} */ { text, live }) => {
    const w = text.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, '~'), at = live ? w.search(/[$`*?[{]/) : -1;
    if (at < 0) return fold(real(full(w))) !== target;
    const start = w.slice(0, at), dir = start.slice(0, start.lastIndexOf('/') + 1);
    if (!dir || w.slice(at).includes('..')) return false;
    return !target.startsWith(fold(path.join(real(full(dir)), start.slice(dir.length))));
  };
  return runs.every(({ part, run }) => {
    const { name, words, wrapped } = run, args = words.slice(1);
    // The line up to here sets the variables and the folder the part's own words are read with.
    // Inside a longer text in quotes the path is only mentioned, unless the program runs such text.
    const said = TAKES_CODE.test(name) || wrapped || args.some((w) => TAKES_CODE.test(path.basename(w.text))) ? part.raw : args.reduce((raw, w) => (/^(?:'[^']*'|"[^"]*")$/.test(w.raw) && /\s/.test(w.text) && !w.live && fold(real(full(w.text))) !== target ? raw.replace(w.raw, () => 'Q') : raw), part.raw.replace(/<<[\s\S]*/, (m) => m.split('\n')[0]));
    const names = namesFile(`${before}${said}`, cwd, file) || args.some((w) => w.live && [...w.raw.matchAll(/\$\{?(\w+)/g)].some((m) => new RegExp(`\\b${m[1]}(?:=| in )[^;\\n]*settings\\.json`, 'i').test(command)));
    if (name === 'cd') { here = full(args.find((w) => !w.text.startsWith('-'))?.text || '~'); before += `${part.raw}; `; return !args.some((w) => w.live && !/^\$\{?HOME\}?(?:\/|$)/.test(w.text)); }
    if (!name || name === 'export') { before += `${part.raw}; `; return part.out.every(elsewhere); }
    if (!part.out.every(elsewhere)) return false;
    const reads = !wrapped && readsOnly(words.map((w) => w.text));
    if (part.raw.includes('<<') && (TAKES_CODE.test(name) || wrapped)) return false; // a script in the line itself
    if (part.piped && (runsText(run) || inlineCode(run) || wrapped || /^(?:xargs|parallel)$/.test(name))) return false; // it may be given the path
    if (reads) return true;
    const live = new Map(args.map((w) => [w.text, w.live])), written = name === 'find' ? null : writtenBy(name, args.map((w) => w.text)), to = written && [...written.files, ...written.trees];
    if (to) return !(name === 'ln' && !args.some((w) => /^(?:-\w*s|--symbolic)/.test(w.text))) && !args.some((w) => /^--rem/.test(w.text)) && to.every((text) => elsewhere({ text, live: !!live.get(text) || /[$`*?[{]/.test(text) }));
    return !names;
  });
}
/** @param {ToolCall} call @param {{ cwd: string, file: string }} at @returns {string|null} */
export function guardOther(call, { cwd, file }) {
  if (call.kind === 'shell') {
    const c = String(call.command || '');
    if (configures(c)) return OTHER;
    if (plainlyReads(c)) return null;
    const text = c.replace(/(<<-?\s*(['"])([\w.-]+)\2[^\n]*\n)[\s\S]*?\n\s*\3(?=\n|$)/g, '$1'); // what a quoted heredoc holds is no command
    const into = writesInto(text, cwd, [file]);
    if (into) return into === 'over' ? OVER : OTHER;
    // "$(cat <<'EOF' … EOF)" is a text in quotes, written another way.
    const plain = c.replace(/"\$\(cat <<-?\s*(['"])(\w+)\1\n([\s\S]*?)\n\s*\2\s*\)"/g, (m, q, end, said) => `'${said.replace(/'/g, '’')}'`);
    return /settings\.json/i.test(c) && namesFile(c, cwd, file) && !readsBeside(c, cwd, file) && !plainlyElsewhere(plain, cwd, file) ? UNTOLD : null;
  }
  if (!call.file || fold(real(path.resolve(cwd || '.', call.file))) !== fold(real(file))) return null;
  const [before, after] = call.edit ? [ours(call.edit.before, { env: true }), ours(call.edit.after, { env: true })] : [null, null];
  return (before != null && after != null ? before !== after : /SUTARTA_/.test(String(call.text || '')) || NAMES.test(String(call.text || ''))) ? OTHER : null;
}
