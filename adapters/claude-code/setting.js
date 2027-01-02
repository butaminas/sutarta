// @ts-check
// The plugin's own setting in Claude Code: the "Share rules with your other repos?" option, kept in
// the person's user settings under pluginConfigs["<plugin>@<marketplace>"]. Which id that is, what the
// person saved there, saving a location they named (sutarta shared use), and the guard that keeps
// any other command or edit of the agent's from changing it: a location there counts as their yes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { commands, inQuotes, simple, splitCommands, substitutions } from '../../core/shell.js';
import { strictParts, runOf, runsText, inlineCode, setsSpecial, readsOnly, onlyShows, onlyWritesText } from '../../core/strict.js';
import { codeOf } from '../../core/store.js';
import { writesInto, copiesPlainly, OVER } from '../../core/guards.js';
import { closes, writtenBy } from '../../core/writes.js';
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
const DENY_FILE = `sutarta: this names Claude Code's own settings file, which holds a choice that is the person's, so a shell command may only read it, or copy it somewhere else, and plainly so. ${ALONE} Change other settings in it with the Edit tool; where repos share rules only with sutarta shared use <a place the person named>.`;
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
// Programs that take a text they are given as something to do, so a path in it isn't only mentioned.
const TAKES_CODE = /^(?:(?:ba|z|da|k|mk|tc|c|fi|a)?sh|python[\d.]*|node|deno|bun|tsx|ts-node|perl|ruby|php|lua|osascript|[gmn]?awk|g?sed|tclsh|expect|swift|Rscript|pwsh|ed|ex|vim?|nvim|emacs|sqlite3|psql|mysql|make|find|fd|ssh|su|doas|watch|parallel|xargs|script|tmux|screen|at|batch|crontab|setsid|stdbuf|caffeinate|chroot|docker|npm|pnpm|yarn|npx|pnpx|bunx|uvx|entr|nodemon|hyperfine|concurrently)$/;
const CODE_OPTION = /^(?:-[ce]|--(?:eval|exec|command|call|run))(?:=|$)/;
// Is it plain that a line leaves this file as it is? Each part of it then shows or copies it, to a place that can be read
// off and is another, or doesn't name it. A script that is given the path can do anything with it.
// strict, for the session's own file: a part that doesn't name it must also plainly have nothing to do with it. It is
// written out in full, runs no code given in the line, gets nothing from a pipe, and names neither the file's folder nor
// one above it.
/** @param {string} command @param {string} cwd @param {string} file @param {boolean} strict */
function leavesIt(command, cwd, file, strict) {
  try { return everyPart(command, cwd, file, strict); } catch { return false; }
}
/** @param {string} command @param {string} cwd @param {string} file @param {boolean} strict */
function everyPart(command, cwd, file, strict) {
  const parts = strictParts(command, 0, true), until = Date.now() + LONGEST;
  if (!parts) return false;
  /** @type {Map<string, string>} */
  const known = new Map();
  const at = (/** @type {string} */ p) => {
    if (Date.now() > until) throw new Error('too long');
    let to = known.get(p);
    if (to === undefined) known.set(p, to = fold(real(p)));
    return to;
  };
  const target = at(file), dir = `${at(path.dirname(file))}/`;
  const inside = (/** @type {string} */ p) => `${at(p)}/`.startsWith(dir);
  const above = (/** @type {string} */ p) => dir.startsWith(`${at(p).replace(/\/$/, '')}/`);
  const homed = (/** @type {string} */ w) => tilde(w.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, '~'));
  // Every folder the line may be in when a command runs.
  let bases = [path.resolve(cwd || '.')];
  const runs = parts.map((part) => ({ part, run: runOf(part) }));
  const again = parts.some((p) => p.words.some((w) => /^(?:for|while|until)$/.test(w.raw)));
  for (const { run: { name, words } } of runs) {
    if (name !== 'cd') continue;
    const [to, more] = words.slice(1).filter((w) => !/^-[A-Za-z-]/.test(w.text)), into = homed(to ? to.text : '~');
    // zsh's cd old new, cd -2 and cd +2; a step up that a loop repeats.
    if ((to?.live && /[$`*?[{]/.test(into)) || (strict && (more || /^(?:[-+]|~[^/])/.test(into) || (again && !into.startsWith('/'))))) return false;
    bases = [...new Set([...bases, ...bases.map((b) => path.resolve(b, into))])];
    if (bases.length > 32) return false;
  }
  const overIt = bases.some(above);
  const apart = (/** @type {import('../../core/strict.js').Word} */ { text, live }) => !live && !/^~[^/]/.test(text)
    && [text, ...text.split(/[=:,]/), /[~/.].*/.exec(text)?.[0] || ''].every((w) => !w || bases.every((b) => { const p = path.resolve(b, tilde(w)); return !inside(p) && !above(p); }));
  const isIt = (/** @type {string} */ w) => bases.some((b) => at(path.resolve(b, homed(w))) === target);
  // What a variable, a $(…) or a pattern makes of a target isn't known, but often where it is: /tmp/copy-$(date).json.
  const elsewhere = (/** @type {{ text: string, live: boolean }} */ { text, live }) => {
    const w = homed(text), i = live ? w.search(/[$`*?[{]/) : -1;
    if (i < 0) return !isIt(text);
    const start = w.slice(0, i), to = start.slice(0, start.lastIndexOf('/') + 1);
    return !!to && !w.slice(i).includes('..') && bases.every((b) => !target.startsWith(fold(path.join(real(path.resolve(b, to)), start.slice(to.length)))));
  };
  const writes = (/** @type {string[]} */ [program, ...rest]) => (path.basename(program || '') === 'find' ? null : writtenBy(path.basename(program || ''), rest)); // find: only its start folders are known
  // The files the line writes from a text that may name the file, also when copied on: to run one is to run that text.
  /** @type {Set<string>} */
  const made = new Set();
  const isMade = (/** @type {string} */ w) => made.size > 0 && bases.some((b) => made.has(at(path.resolve(b, homed(w)))));
  if (strict) for (const { part, run } of runs) {
    const argv = run.words.map((w) => w.text);
    if (!part.piped && !part.raw.includes('<<') && !/settings\.json|\.claude\b/i.test(part.raw) && !NAMES.test(part.raw) && !argv.some(isMade)) continue;
    for (const w of [...part.out.map((o) => o.text), ...(writes(argv)?.files || [])]) for (const b of bases) made.add(at(path.resolve(b, homed(w))));
  }
  let before = '', held = false; // the line up to here sets the variables and the folder a part's own words are read with; held: one of them is the file
  return runs.every(({ part, run }) => {
    const { name, words, wrapped } = run, args = words.slice(1), argv = words.map((w) => w.text);
    if (strict && (setsSpecial(run) || runsText(run) || isMade(argv[0] || '/'))) return false;
    if (!name || name === 'cd' || name === 'export') { before += `${part.raw}; `; held ||= name !== 'cd' && namesFile(part.raw, cwd, file, before); }
    if (!name || name === 'cd') return part.out.every(elsewhere);
    // Inside a longer text in quotes the path is only mentioned, unless the program runs such text.
    const runsIt = wrapped || TAKES_CODE.test(name) || args.some((w) => TAKES_CODE.test(path.basename(w.text)) || (strict && CODE_OPTION.test(w.text)));
    const said = new Set(runsIt ? [] : args.filter((w) => /^(?:'[^']*'|"[^"]*")$/.test(w.raw) && /\s/.test(w.text) && !w.live && !isIt(w.text)));
    const raw = [...said].reduce((r, w) => r.replace(w.raw, () => 'Q'), runsIt ? part.raw : part.raw.replace(/<<[\s\S]*/, (m) => m.split('\n')[0]));
    const names = namesFile(raw, cwd, file, before) || args.some((w) => w.live && [...w.raw.matchAll(/\$\{?(\w+)/g)].some((m) => new RegExp(`\\b${m[1]}(?:=| in )[^;\\n]*settings\\.json`, 'i').test(command)));
    const about = names || held || /settings\.json|\.claude\b/i.test(raw) || NAMES.test(raw);
    if (!part.out.every(strict && !names ? apart : elsewhere)) return false;
    if (part.raw.includes('<<') && runsIt) return false; // a script in the line itself
    if (!strict && part.piped && (runsText(run) || inlineCode(run) || wrapped || /^(?:xargs|parallel)$/.test(name))) return false; // it may be given the path
    if (!wrapped && (readsOnly(argv) || onlyShows(argv))) return !(strict && about && /^(?:export|for)$/.test(name));
    if (names && !wrapped && name === 'chmod' && !closes(argv.slice(1), (w) => bases.some((b) => { try { return fs.statSync(path.resolve(b, homed(w))).isDirectory(); } catch { return false; } }))) return true;
    const written = writes(argv), to = written && [...written.files, ...written.trees];
    if (to && (names || !strict)) {
      const live = new Map(args.map((w) => [w.text, w.live]));
      if (strict && (wrapped || !copiesPlainly(name, argv.slice(1)))) return false;
      return !(name === 'ln' && !args.some((w) => /^(?:-\w*s|--symbolic)/.test(w.text))) && !args.some((w) => /^--rem/.test(w.text)) && to.every((text) => elsewhere({ text, live: !!live.get(text) || /[$`*?[{]/.test(text) }));
    }
    if (!strict || names) return !names && !held;
    if (!to && !(name === 'sed' && !args.some((w) => /^(?:-\w*f|--file)/.test(w.text))) && args.some((w) => w.text.split('=').some(isMade))) return false; // sed only reads what it is given
    if (inlineCode(run) || /\.claude\b/i.test(raw) || (to ? part.piped && written.trees.length : about || part.piped || part.raw.includes('<<')) || bases.some(inside) || !part.words.every((w) => said.has(w) || apart(w))) return false;
    if (wrapped && part.words.some((w) => w.text === 'xargs' || /^-\w*S/.test(w.text))) return false; // what it runs comes from elsewhere
    if (/^(?:pushd|popd|ln|mount)$/.test(name)) return false; // another folder, under a name not known here
    const programs = part.words.map((w) => path.basename(w.text));
    return !programs.some((p) => ANYWHERE.test(p) || (overIt && UNPACKS.test(p))) && !(/tar$/.test(name) && part.words.some((w) => /^-?[A-Za-z]*P|^--(?:abs|to-c|check|use-c)/.test(w.text)));
  });
}
// Does the line name this settings file: by its path, from the folder it goes to, through ~, $HOME or
// a variable set in the same line, or joined from the home folder in a one-liner? before: what the line did up to there.
/** @param {string} command @param {string} cwd @param {string} file @param {string} [before] */
function namesFile(command, cwd, file, before = '') {
  const home = os.homedir();
  /** @type {Record<string, string>} */
  const vars = { HOME: home, PWD: path.resolve(cwd || '.'), CLAUDE_CONFIG_DIR: path.dirname(file) };
  const fill = (/** @type {string} */ text) => {
    for (let i = 0; i < 3; i++) text = text.replace(/\$(?:\{(\w+)(?::?-([^{}]*))?\}|(\w+))/g, (m, a, or, b) => (Object.hasOwn(vars, a || b) ? vars[a || b] : or ?? m));
    return text;
  };
  for (const m of (before + command).matchAll(/(?:^|[;&\n(]|\bexport\s)\s*([A-Za-z_]\w*)=("[^"]*"|'[^']*'|[^\s;&|]*)(?=\s*(?:$|[;&\n]))/g)) {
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
  for (const { argv } of commands(fill(before) + line)) {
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
/** Is a heredoc in this line given to a program that runs it? @param {string} line */
const givenTo = (line) => commands(line).some((c) => c.argv.some((w) => TAKES_CODE.test(path.basename(w))));
/** The line without what a quoted heredoc holds: that is no command, unless it is given to a program that runs it. @param {string} command */
export const withoutTexts = (command) => command.replace(/^(.*<<-?\s*(['"])([\w.-]+)\2.*\n)[\s\S]*?\n\s*\3(?=\n|$)/gm, (all, line) => (givenTo(line) ? all : line));
/** Do eval, source or . run it? @param {string} line */
const evals = (line) => splitCommands(line).some(({ text }) => /^(?:eval|source|\.)$/.test(simple(text).argv[0] || ''));
/**
 * What the shell runs of a line, in each way it may be read (readings in core/shell.js reads each of them on): without
 * the text of its heredocs, but with the $(…) and backticks in an unquoted one; the same with a heredoc that is run, or
 * whose << stands in quotes; and the text of each that is run on its own, where its quotes hide nothing else.
 * @param {string} command
 */
export function commandsIn(command) {
  /** @type {string[]} */
  const run = [];
  const read = (/** @type {(line: string, before: string, body: string) => boolean} */ keeps) => {
    const c = command.replace(/^((.*)<<-?\s*(['"])([\w.-]+)\3.*\n)([\s\S]*?)\n\s*\4(?=\n|$)/gm, (all, line, before, _q, _end, body, at) => (keeps(line, command.slice(0, at) + before, body) ? all : line));
    return c.replace(/^((.*)(?<!<)<<-?[ \t]*([A-Za-z_][\w.-]*).*\n)((?:.*\n)*?)[ \t]*\3(?=\n|$)/gm, (all, line, before, _end, body, at) => (keeps(line, c.slice(0, at) + before, body) ? all : line + substitutions(body, false).join('\n')));
  };
  const plain = read(givenTo), careful = read((line, before, body) => { const runs = givenTo(line) || evals(line); if (runs) run.push(body); return runs || inQuotes(before); });
  return [...new Set([plain, careful, ...run])];
}
// What a shell command does to a settings file: 'set' (with Claude Code's own command), 'in' (writes it), 'over' (puts a
// folder over one above it), 'untold' (it names the file, and what it does can't be told), or null: nothing. A script that
// never names the file isn't seen here.
/** @param {string} command @param {string} cwd @param {string} file @param {boolean} [strict] */
function shellChanges(command, cwd, file, strict = false) {
  if (configures(onlyWritesText(command) ? withoutTexts(command) : command)) return 'set';
  if (plainlyReads(command)) return null;
  const text = withoutTexts(command);
  const into = writesInto(text, cwd, [file]);
  if (into) return into;
  // strict: whichever settings.json it is, as its path may not resolve here, and a heredoc's text that writes there: the line may run it.
  const about = /settings\.json/i.test(command) && (namesFile(command, cwd, file) || (strict && NAMES.test(command)));
  if (!about && !(strict && text !== command && writesInto(command, cwd, [file]))) return null;
  // "$(cat <<'EOF' … EOF)" is a text in quotes, written another way.
  const plain = command.replace(/"\$\(cat <<-?\s*(['"])(\w+)\1\n([\s\S]*?)\n\s*\2\s*\)"/g, (m, q, end, said) => `'${said.replace(/'/g, '’')}'`);
  return leavesIt(plain, cwd, file, strict) ? null : 'untold';
}

// Why this call may not run (it would change the setting some other way than sutarta shared use), or null.
/** @param {ToolCall} call @param {{ cwd: string, env: Env, transcriptPath: string|null }} at @returns {string|null} */
export function guardSetting(call, { cwd, env, transcriptPath }) {
  const file = settingsFile(env, transcriptPath);
  if (call.kind === 'shell') {
    const c = String(call.command || ''), does = shellChanges(c, cwd, file, true);
    if (!does || does === 'set') return does && DENY;
    if (does === 'over') return OVER;
    return /settings\.json/i.test(c) && NAMES.test(c) ? `${DENY} Reading the settings file is fine, and so is a copy somewhere else. ${ALONE}` : DENY_FILE;
  }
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
/** @param {ToolCall} call @param {{ cwd: string, file: string }} at @returns {string|null} */
export function guardOther(call, { cwd, file }) {
  if (call.kind === 'shell') {
    const does = shellChanges(String(call.command || ''), cwd, file);
    return does && (does === 'over' ? OVER : does === 'untold' ? UNTOLD : OTHER);
  }
  if (!call.file || fold(real(path.resolve(cwd || '.', call.file))) !== fold(real(file))) return null;
  const [before, after] = call.edit ? [ours(call.edit.before, { env: true }), ours(call.edit.after, { env: true })] : [null, null];
  return (before != null && after != null ? before !== after : /SUTARTA_/.test(String(call.text || '')) || NAMES.test(String(call.text || ''))) ? OTHER : null;
}
