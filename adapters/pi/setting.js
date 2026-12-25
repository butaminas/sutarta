// @ts-check
// What would switch sutarta off in pi, or make a command of the agent pass for the person's: pi's own commands for
// packages, its settings.json (the person's, and the project's, which comes first), and the copy of sutarta that pi
// installed. A plain call that changes one of these is refused. What a script or another extension does isn't seen.
import fs from 'node:fs';
import path from 'node:path';
import { OVER, writesInto } from '../../core/guards.js';
import { writtenBy } from '../../core/writes.js';
import { commands } from '../../core/shell.js';
import { calls, plain } from '../../core/approval.js';
import { isUnknown } from '../../core/args.js';
import { guardOther } from '../claude-code/setting.js';

/** @import { ToolCall } from '../../core/host.js' */

const OFF = 'sutarta: this would change or switch off sutarta in pi, which is the person\'s to do. Nothing in this call ran. If they asked for it, they run "pi config", "pi install" or "pi remove" in their own terminal.';
const FILE = "sutarta: pi's settings.json also says whether sutarta runs, so change it only with your edit tool, where the change can be seen, and leave out what is about sutarta, shellPath and shellCommandPrefix. Reading it is fine. Nothing in this call ran.";
const ID = "sutarta: PI_SESSION_ID says that a command is yours and not the person's, so no call may name it. Nothing ran.";

const real = (/** @type {string} */ p) => { try { return fs.realpathSync(p); } catch { try { return path.join(fs.realpathSync(path.dirname(p)), path.basename(p)); } catch { return path.resolve(p); } } };
const fold = (/** @type {string} */ p) => (process.platform === 'linux' ? p : p.toLowerCase());
const within = (/** @type {string} */ dir, /** @type {string} */ p) => fold(p) === fold(dir) || fold(p).startsWith(fold(dir) + path.sep);

// git changes the files of the folder it is in, which may stand in a cd before it.
const GIT = /\bgit\b[^\n]*\b(?:checkout|switch|reset|restore|pull|merge|rebase|revert|stash|clean|apply|am|rm|mv)\b/;

// pi keeps what it installs in a folder called git, so sutarta called by its whole path reads as git, and a word like
// "reset" does the rest. One plain call of a command sutarta doesn't have changes nothing: it gets the usage error. The
// two settings before it are how sutarta itself writes the command for the person's terminal, and models copy that.
/** @param {string} command @param {string} cwd @param {string} copy */
function onlyUsage(command, cwd, copy) {
  const [, file = '', rest = ''] = /^\s*(?:SUTARTA_(?:HOST|DATA)=(?:'[^']*'|[\w./~+-]*)\s+)*(?:(?:ba|z|da|k)?sh\s+)?('[^']+'|"[^"$`\\]+"|[^\s'"$`\\;&|<>()=]+)(\s[^]*)?$/.exec(command) || [];
  // plain knows sutarta by its name: what follows the path is looked at as if it followed that.
  if (!file || !plain(`sutarta list${rest}`)) return false;
  const of = calls(command, cwd);
  return real(path.resolve(cwd, file.replace(/^(['"])(.*)\1$/, '$2'))) === real(path.join(copy, 'scripts/sutarta')) && of.length === 1 && isUnknown(of[0]);
}

const list = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : v === undefined ? [] : [v]);
/** Is this entry of a settings file about sutarta? @param {unknown} e @param {string} dir the file's folder @param {string} plugin */
function isOurs(e, dir, plugin) {
  const from = String(typeof e === 'string' ? e : /** @type {{ source?: unknown }|null} */ (e)?.source ?? '');
  return /sutarta/i.test(JSON.stringify(e) ?? '') || real(path.resolve(dir, from)) === real(plugin);
}
/** Has this settings file an entry about sutarta? One that isn't there, or that pi can't read either, has none. @param {string} file @param {string} plugin */
function namesUs(file, plugin) {
  try {
    const s = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    return [s.packages, s.extensions, s.skills].flatMap(list).some((e) => isOurs(e, path.dirname(file), plugin));
  } catch { return false; }
}

/** What of a settings file bears on sutarta, as one text; null: it can't be read. @param {string} text @param {string} dir @param {string} plugin */
function ours(text, dir, plugin) {
  /** @type {Record<string, unknown>} */
  let s;
  try { s = text.trim() ? JSON.parse(text) : {}; } catch { return null; }
  if (!s || typeof s !== 'object') return null;
  const about = (/** @type {unknown} */ e) => isOurs(e, dir, plugin);
  // An entry of extensions or skills that starts with - or ! leaves one out, by a pattern.
  const out = (/** @type {unknown} */ v) => list(v).filter((e) => about(e) || /^[-!]/.test(String(e)));
  return JSON.stringify([list(s.packages).filter(about), out(s.extensions), out(s.skills), s.shellPath, s.shellCommandPrefix]);
}

/** Is it one of pi's commands that change which packages it loads, and about sutarta? @param {string} command @param {string} cwd @param {string} plugin */
function managesPackage(command, cwd, plugin) {
  return commands(command).some(({ argv }) => {
    const i = argv.findIndex((w) => /^pi(?:-coding-agent(?:@.*)?)?$/.test(path.basename(w)));
    if (i < 0) return false;
    const [verb, ...of] = argv.slice(i + 1).filter((w) => !w.startsWith('-'));
    if (verb === 'config') return true;
    return /^(?:install|remove|uninstall)$/.test(verb || '') && of.some((w) => /sutarta|[$`]/i.test(w) || real(path.resolve(cwd, w)) === real(plugin));
  });
}

/** Can a find that names what it looks for come upon one of these, or something in them? @param {string[]} args @param {string[]} held */
function finds(args, held) {
  const names = args.flatMap((w, i) => (/^-i?(?:name|path|wholename)$/.test(w) ? [{ whole: !/name$/.test(w) || /whole/.test(w), text: args[i + 1] || '' }] : []));
  // Without a name, or with one that isn't all it goes by, it may take anything.
  if (!names.length || args.some((w) => /^(?:!|-not|-o|-or|,|-i?regex)$/.test(w))) return true;
  const all = held.flatMap((d) => { try { return [d, ...fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f)))]; } catch { return [d]; } });
  return names.every(({ whole, text }) => {
    const is = new RegExp(`(?:^|/)${text.replace(/^\.\//, '').replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[[^\]]*\]?|\?/g, '.').replace(/\*/g, whole ? '.*' : '[^/]*')}${whole ? '$' : '(?:/|$)'}`, 'i');
    return all.some((f) => is.test(f));
  });
}
/**
 * Does it remove, move or close (chmod) a folder that holds one of these? Core asks that of an archive that is unpacked
 * over such a folder, so each folder that goes is put to it as one.
 * @param {string} command @param {string} cwd @param {string[]} held
 */
function takesAway(command, cwd, held) {
  const line = commands(command).map(({ argv, text }) => {
    const at = argv.findIndex((w) => !/^(?:sudo|env|command|nice|nohup)$/.test(path.basename(w))), name = path.basename(argv[at] || ''), args = argv.slice(at + 1);
    if (/^(?:cd|pushd)$/.test(name)) return text;
    const tar = /^(?:bsd|g)?tar$/.test(name) && args.some((w) => /^--rem/.test(w));
    if ((!tar && !/^(?:rm|mv|find|trash|chmod)$/.test(name)) || (name === 'find' && !finds(args, held))) return '';
    const files = name === 'trash' ? args : writtenBy(name, args)?.files || [];
    // mv: the folder it goes to only gets something.
    const gone = name === 'mv' ? files.slice((files.length + 1) / 2) : files;
    return gone.filter((w) => w && !w.startsWith('-')).map((w) => `tar xf - -C ${quoted(w)}`).join('\n');
  });
  return !!writesInto(line.filter(Boolean).join('\n'), cwd, held);
}
const quoted = (/** @type {string} */ w) => `'${w.replaceAll("'", "'\\''")}'`;

/** Why a call may not run, or null. @param {ToolCall} call @param {{ cwd: string, home: string, plugin: string }} at home: pi's own folder @returns {string|null} */
export function guardSetting(call, { cwd, home, plugin }) {
  const mine = path.join(home, 'settings.json'), projects = path.join(cwd, '.pi/settings.json');
  // The copy pi made, in one of its folders. A checkout the person works on is a project like any other.
  const copy = [home, path.join(cwd, '.pi')].some((d) => within(real(d), real(plugin))) ? plugin : null;
  if (call.kind === 'shell') {
    const c = String(call.command || '');
    if (/\bPI_SESSION_ID\b/.test(c)) return ID;
    if (managesPackage(c, cwd, plugin) || writesInto(c, cwd, [], copy ? [copy] : [])) return OFF;
    if (copy && GIT.test(c) && !onlyUsage(c, cwd, copy) && c.includes(path.relative(real(home), real(copy)).replace(/^(?:\.\.\/)+/, ''))) return OFF;
    if (takesAway(c, cwd, [mine, ...(copy ? [copy] : []), ...(namesUs(projects, plugin) ? [projects] : [])])) return OFF;
    // A whole folder put over one above them; not asked of the project's, as every archive unpacked there would be one.
    const into = writesInto(c, cwd, [mine, ...(copy && within(real(home), real(copy)) ? [copy] : [])], [projects]);
    if (into) return into === 'over' ? OVER : FILE;
    return /settings\.json/i.test(c) && [mine, projects].some((file) => guardOther(call, { cwd, file })) ? FILE : null;
  }
  if (call.kind !== 'write' || !call.file) return null;
  const file = real(path.resolve(cwd, call.file));
  if (copy && within(real(copy), file)) return OFF;
  if (fold(file) !== fold(real(mine)) && !/[\\/]\.pi[\\/]settings\.json$/i.test(file)) return null;
  const dir = path.dirname(file), was = call.edit && ours(call.edit.before, dir, plugin), will = call.edit && ours(call.edit.after, dir, plugin);
  return was != null && was === will ? null : FILE;
}
