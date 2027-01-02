// @ts-check
// Checks on what the agent is about to write into the project's instruction files, its own memory
// or the plugin's own folder, before the write happens. Every check except the secret check asks once: the same edit,
// made again, goes through. Only what is certain counts as a secret here; what may be one the agent judges (guess.js).
// The texts name the file and the matched words, never a rule's content beyond them; a deny reason is a tool result, so it never lingers as standing context.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { certainAt, findSecrets, CERTAIN } from './secrets.js';
import { shortHash } from './store.js';
import { sameTopic, normLine as norm, PROV } from './text.js';
import { rel as relPath, addedLines, rawAdded, stripFrontmatterWithOffset, readSafe } from './lines.js';
import { commands, isShell, readings, simple, substitutions, words } from './shell.js';
import { realish } from './repos.js';
import { comesUpon, startsOf } from './find.js';
import { readsOnly } from './strict.js';
import { writtenBy } from './writes.js';

const P = 'sutarta: ';
const MAX_RULE_LINES = 15;

/** @import { Host, HostFiles, ToolCall } from './host.js' */
/** @import { EnvEntry, Turn } from './types.js' */
/** @import { FileLine } from './lines.js' */
/** What a check says: a refusal (null: none), and the refuse-once keys it used. @typedef {{ out: { deny: string }|null, keys?: string[] }} Check */

// A refusal of the tool call, in core's own terms; the adapter turns it into what its host reads.
/** @param {string} reason */
export function deny(reason) { return { deny: reason }; }

// Lines of the other instruction files, for the near-duplicate check.
/** @param {string} root @param {HostFiles} files @param {string} except */
function otherLines(root, files, except) {
  /** @type {FileLine[]} */
  const out = [];
  for (const f of files.list(root)) {
    if (f === except) continue;
    for (const { n, line } of stripFrontmatterWithOffset(readSafe(path.join(root, f))).lines) {
      if (line.trim() && !/^\s*#/.test(line)) out.push({ file: f, line: n, text: line });
    }
  }
  return out;
}

// The checks for a write (a tool call of kind 'write', see host.js). Returns a deny or null. `turn` is
// this prompt's state (or {}), `refused` the session's refuse-once keys; `remember(key...)` adds keys.
/**
 * @param {{ host: Host, call: ToolCall, cwd?: string, root: string, data: string|null, spaces?: string[], envValues: EnvEntry[], turn: Turn, refused: string[] }} input
 * @returns {Check}
 */
export function checkWrite({ host, call, cwd, root, data, spaces = [], envValues, turn, refused }) {
  const file = call.file;
  if (!file) return { out: null };
  const abs = path.resolve(cwd || root, file);

  // The plugin's store and the shared-space folders it keeps rules in, also through a link.
  const spelled = [abs, realParent(abs), realish(abs)].map(fold);
  for (const d of [data, ...spaces].filter(Boolean).map((x) => path.resolve(String(x)))) {
    if (spelled.some((a) => [d, realish(d)].map(fold).some((x) => a === x || a.startsWith(x + path.sep)))) {
      return { out: deny(P + (d === path.resolve(String(data)) ? 'this folder is the plugin\'s own store.' : 'this folder is a shared space sutarta keeps rules in.') + ' Use sutarta (sutarta help) instead of editing it.') };
    }
  }

  const edit = call.edit;
  const kind = host.writeKind(abs, root, edit ? edit.after : null);
  const r = kind === 'automem' ? null : relPath(root, abs);
  // A template of the .env file (.env.example and the like) is committed: a real value has no place in it.
  if (kind === 'env' && /(?:^|[\\/])\.env\.(?:example|sample|template|dist|defaults?)$/i.test(abs)) {
    const text = edit ? rawAdded(edit.before, edit.after).join('\n') : String(call.text || '');
    const at = certainAt(text, { envValues });
    if (at) return { out: deny(`${P}${path.basename(abs)} is committed for everyone to read, and this would put a real secret in it (${at} of the new text). Write a placeholder instead (KEY=changeme).`) };
  }
  if (kind === 'env' || kind === 'outside') return { out: null };

  const label = r || path.basename(abs);
  if (kind !== 'other' && findSecrets(r || path.basename(abs), { envValues, kinds: CERTAIN }).length) {
    return { out: deny(`${P}the file's name holds a secret, so nothing was written. Name the file after what it is about.`) };
  }
  const added = edit ? addedLines(edit.before, edit.after) : String(call.text || '').split('\n').map((l) => l.trim()).filter(Boolean);

  // 1. Secret: what is certain (secrets.js) is refused, with its kind and line, never the value. Every new line
  // counts, headings, fences and frontmatter included; lines are numbered as the file would have them.
  const text = edit ? edit.after : String(call.text || '');
  const fresh = edit ? new Set(rawAdded(edit.before, edit.after)) : null;
  const at = (/** @type {Omit<Parameters<typeof certainAt>[1] & {}, 'only'>} */ opts) => certainAt(text, { ...opts, only: (l) => !fresh || fresh.has(l) });
  const secret = (/** @type {string} */ where) => deny(`${P}nothing was written to ${label}: it would put a secret in it (${where}). Write it again without that value; name the variable instead.`);
  if (kind === 'other') {
    // In code an ordinary name from .env is no leak, and one that is only strong is asked about once.
    const firm = at({ envValues: envValues.filter((e) => e.firm), scope: 'code' });
    if (firm) return { out: secret(firm) };
    const soft = at({ envValues: envValues.filter((e) => e.strong && !e.firm), scope: 'code', kinds: ['env'] });
    const key = `x:code:${shortHash(label + '\0' + text, 12)}`;
    if (!soft || refused.includes(key)) return { out: null };
    return { out: deny(`${P}nothing was written to ${label}: it holds ${soft.replace(/^line \d+, /, '')} (${soft.split(',')[0]}). Read it from the environment instead (name the variable). If it isn't a secret (a test fixture, a placeholder), make the same edit again and it will go through.`), keys: [key] };
  }
  const where = at({ envValues });
  if (where) return { out: secret(where) };
  if (kind === 'knowledge' || !edit || !added.length) return { out: null };

  const p = turn.p || 'none';
  const once = (/** @type {string} */ check, /** @type {string} */ why) => {
    const keys = [`t:${p}:${check}:${shortHash(label, 8)}`, ...added.map((l) => `x:${check}:${shortHash(norm(l))}`)];
    if (keys.some((k) => refused.includes(k))) return null;
    return { out: deny(why), keys };
  };

  // 7. The agent's own memory: a remark about the project belongs in the project's files.
  if (kind === 'automem') {
    if (path.basename(abs) === host.memoryIndex) return { out: null }; // the index of what already went through
    if (turn.recorded_project) {
      return { out: deny(`${P}this was already recorded in this turn (in the project's files). A copy in ${host.words.agentMemory} would drift from it. If this note is personal and not about the project, say so and leave it out.`) };
    }
    if (turn.cue === 'strong') {
      return once('automem', `${P}a remark about the project goes in the project's own files, where the team gets it and it can be replaced or ended later (${host.words.remember}). A copy in ${host.words.agentMemory} would drift from it. If this note is personal and not about the project, write it again and it will go through.`) || { out: null };
    }
    return { out: null };
  }

  // A whole file being written (an /init, a rewrite) is not a rule being recorded: only secrets are checked.
  if (added.length > MAX_RULE_LINES) return { out: null };

  // A line `sutarta place` printed for this file in this turn.
  const placed = turn.placed_line && added.some((l) => shortHash(norm(l)) === turn.placed_line);

  // 6. Near-duplicate: two versions of one rule. Only lines the edit leaves in the file count: the one it
  // replaces is gone. Line numbers are the file's as it is on disk.
  const addedSet = new Set(added);
  const left = new Set(edit.after.split('\n').map((l) => l.trim()));
  const others = [
    ...stripFrontmatterWithOffset(edit.before).lines
      .filter(({ line }) => line.trim() && !/^\s*#/.test(line) && !addedSet.has(line.trim()) && left.has(line.trim()))
      .map(({ n, line }) => ({ file: label, line: n, text: line })),
    ...otherLines(root, host.files, label),
  ];
  // A line sutarta place printed may sit next to a hand-written line on the same topic: place keeps a
  // person's line as it is and adds the new one after it, rather than put a name and date on it.
  const twin = (() => { for (const l of added) for (const o of others) if (sameTopic(l, o.text) && !(placed && !PROV.test(o.text))) return o; return null; })();
  return (twin && once('dup', `${P}nothing was written to ${label} yet. It would leave two versions of one rule: ${twin.file}, line ${twin.line}, and the new line. Replace that line instead (${host.words.editLine}), or delete it in the same turn.\nIf it is right as it is, make the same edit again and it will go through.`)) || { out: null };
}

const STORE_WRITE = /(?:>>?|\btee\b|\brm\b|\bmv\b|\bcp\b|\bsed\s+(?:-\w*i|--in-place)|\bperl\s+-\w*i|\btouch\b|\bmkdir\b|\bln\b|\bchmod\b|\btruncate\b|\bdd\b|\binstall\b|\brsync\b|\bunlink\b|\bgit\s+(?:-C\s+\S+\s+)?(?:rm|mv|checkout|restore|reset|clean|commit|push)\b)/;
// A redirect that writes to no file: 2>/dev/null, &>/dev/null, 2>&1, >&2. Only with nothing behind it that could make it
// another name (/dev/null/../x, >&2x), and a digit that ends a word (a1>/dev/null) is the word's.
const NO_FILE = /(?<!\\)(?:(?<![^\s;|&()])\d+|&)?>(?:[>|&]?[ \t]*\/dev\/null|&[ \t]*(?:\d+|-))(?=[\s;|&)]|$)/g;
// Does the command name one of these folders: as written, from the home folder (~, $HOME), or through
// the variable the session exports for it?
/** @param {string} c @param {(string|null|undefined)[]} dirs */
function storeNamed(c, dirs) {
  if (/\$\{?SUTARTA_DATA\b/.test(c)) return true;
  const home = os.homedir();
  return dirs.filter(Boolean).some((d) => {
    const s = String(d).replace(/\/+$/, '');
    const forms = [s];
    if (home && s.startsWith(home + '/')) { const rest = s.slice(home.length); forms.push(`~${rest}`, `$HOME${rest}`, `\${HOME}${rest}`, `"$HOME"${rest}`); }
    return forms.some((f) => c.includes(f) || (/\s/.test(f) && c.replace(/[\\'"]/g, '').includes(f.replace(/"/g, '')))); // a space in it, quoted or escaped
  });
}
// The folder a path is in, with links resolved (the nearest one that exists), and the path's name.
/** @param {string} abs */
function realParent(abs) {
  for (let d = path.dirname(abs), rest = path.basename(abs); ; rest = path.join(path.basename(d), rest), d = path.dirname(d)) {
    try { return path.join(fs.realpathSync(d), rest); } catch { if (path.dirname(d) === d) return abs; }
  }
}

const fold = (/** @type {string} */ p) => (process.platform === 'linux' ? p : p.toLowerCase());
// Programs that write only when they are told to, next to STORE_WRITE.
const BRINGS = /\b(?:curl|wget|scp|ditto|unzip|(?:bsd|g)?tar|find|json\.tool)\b/;
/** @param {string} w a name with * ? [ in it, as the shell matches it: a dot at the start only when it is written. Too many of them to try: any name */
const pattern = (w) => (w.match(/[*?[]/g) || []).length > 8 ? /^/ : new RegExp(`^${/^[*?[]/.test(w) ? '(?!\\.)' : ''}${w.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[[^\]]*\]?|\?/g, '.').replace(/\*/g, '.*')}$`, process.platform === 'linux' ? '' : 'i');
// Does the command write into one of these folders (or files), however the path is spelled: with quotes, // or .. in it,
// through a link, or from a folder it goes to first? 'over': it puts a whole folder, or an archive, over one that is above
// them, so what lands in them isn't in the line (not asked of `inner`, folders that may be in a project). It reads plain
// commands, and is no shell: what a variable, a loop or a script makes of them isn't seen.
/** @param {string} command @param {string|undefined} cwd @param {(string|null|undefined)[]} dirs @param {string[]} [inner] @returns {'in'|'over'|null} */
export function writesInto(command, cwd, dirs, inner = []) {
  const known = (/** @type {(string|null|undefined)[]} */ of) => [...new Set(of.flatMap((d) => (d ? [path.resolve(d), realish(d)] : [])).map(fold))];
  const outer = known(dirs), all = [...outer, ...known(inner)];
  let here = path.resolve(cwd || '.');
  const full = (/** @type {string} */ w) => path.resolve(here, w.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, (m) => (m !== '~' && /\bHOME=/.test(command) ? m : os.homedir())));
  const isDir = (/** @type {string} */ w) => { try { return fs.statSync(full(w)).isDirectory(); } catch { return false; } };
  const ways = (/** @type {string} */ w) => { const p = full(w); return [p, realish(p)].map(fold); };
  const below = (/** @type {string} */ d, /** @type {string} */ p) => d.startsWith(p.endsWith(path.sep) ? p : p + path.sep);
  // The guarded paths a word with a pattern as its last part can stand for, or be above.
  const matched = (/** @type {string} */ w, /** @type {boolean} */ tree) => /[*?[]/.test(path.basename(w)) && ways(path.dirname(w)).some((p) => (tree ? outer : all).some((d) => {
    const rest = below(d, p) ? path.relative(p, d).split(path.sep) : [];
    return rest.length > 0 && (tree || rest.length === 1) && pattern(path.basename(w)).test(rest[0]);
  }));
  const inside = (/** @type {string} */ w) => ways(w).some((x) => all.some((d) => x === d || below(x, d))) || matched(w, false);
  const over = (/** @type {string} */ w) => ways(w).some((x) => outer.some((d) => below(d, x))) || matched(w, true);
  /** @type {'over'|null} */
  let found = null;
  for (const { argv, text } of commands(command)) {
    const name = path.basename(argv[0]), args = argv.slice(1);
    if (/^(?:cd|pushd)$/.test(name)) { here = full(args.find((w) => !w.startsWith('-')) || '~'); continue; }
    const bare = words(text.replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\[\s\S]/g, (m) => m.replace(/>/g, ''))); // a > in quotes writes nothing
    const to = bare.flatMap((w, i) => { const m = /^[^>]*>>?[|&]?(.*)$/.exec(w); return m ? [m[1] || bare[i + 1] || ''] : []; });
    const written = writtenBy(name, args.filter((w) => !/[<>]/.test(w)), isDir);
    if (written) to.push(...written.files, ...written.trees);
    else if (name === 'git') to.push(...args.filter((w) => /^[~/]/.test(w) && STORE_WRITE.test(argv.join(' '))));
    if (to.some((w) => w && inside(w))) return 'in';
    if (written?.trees.some(over)) found = 'over';
  }
  return found;
}
export const OVER = `${P}this puts a whole folder, or an archive, over one that also holds what is the person's to choose in sutarta, or sutarta's own files, and what it changes there can't be seen. Put it in a folder of its own first, then copy what is needed from there by name.`;

// --- the copy of sutarta an agent CLI installed ---------------------------------------------------

// git changes the files of the folder it is in, which may stand in a cd before it.
const GIT = /\bgit\b[^\n]*\b(?:checkout|switch|reset|restore|pull|merge|rebase|revert|stash|clean|apply|am|rm|mv)\b/;

/**
 * Does it remove, move or close (chmod) a folder that holds one of these? Core asks that of an archive that is unpacked
 * over such a folder, so each folder that goes is put to it as one.
 * @param {string} command @param {string} cwd @param {string[]} held
 */
function takesAway(command, cwd, held) {
  let here = path.resolve(cwd);
  const full = (/** @type {string} */ w) => path.resolve(here, w.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, () => os.homedir()));
  const isDir = (/** @type {string} */ w) => { try { return fs.statSync(full(w)).isDirectory(); } catch { return false; } };
  // Of a folder, only what takes it with all that is in it counts; of a file, every change.
  const changes = (/** @type {string[]} */ words, /** @type {boolean} */ dir, /** @type {boolean} */ inDir) => {
    const run = isShell(simple(words.map(quoted).join(' ')).argv[0] || '') ? words : unredirected(words);
    const does = path.basename(run[0] || '');
    if (dir && (/^(?:sed|perl|tee|touch|truncate)$/.test(does) || (does === 'rm' && !run.some((w) => /^(?:-\w*[rR]|--rec)/.test(w))))) return false;
    return !!writtenBy('find', ['-exec', ...run, ';'])?.files.length && (!onlyReads(run, inDir) || !!writesInto(run.map((w) => quoted(w.replaceAll('{}', 'x'))).join(' '), here, held));
  };
  const line = commands(command).map(({ argv, text }) => {
    const at = argv.findIndex((w) => !/^(?:sudo|env|command|nice|nohup)$/.test(path.basename(w))), name = path.basename(argv[at] || ''), args = argv.slice(at + 1);
    if (/^(?:cd|pushd)$/.test(name)) { here = full(args.find((w) => !w.startsWith('-')) || '~'); return text; }
    const tar = /^(?:bsd|g)?tar$/.test(name) && args.some((w) => /^--rem/.test(w));
    if ((!tar && !/^(?:rm|unlink|mv|find|trash|chmod)$/.test(name)) || (name === 'find' && !comesUpon(args, held, full, changes))) return '';
    const files = name === 'trash' ? args : name === 'find' ? startsOf(args) : writtenBy(name, args, isDir)?.files || [];
    // mv: the folder it goes to only gets something.
    const gone = name === 'mv' ? files.slice((files.length + 1) / 2) : files;
    return gone.filter((w) => w && !w.startsWith('-')).map((w) => `tar xf - -C ${quoted(w)}`).join('\n');
  });
  return !!writesInto(line.filter(Boolean).join('\n'), cwd, held);
}
/** The words of a command without its redirects: they are the shell's. @param {string[]} run */
function unredirected(run) {
  const out = [];
  for (let i = 0; i < run.length; i++) {
    const m = /^([^<>]*)[<>]+[|&]?([^]*)$/.exec(run[i]);
    if (!m || !/^\d*$/.test(m[1])) out.push(m ? m[1] : run[i]);
    if (m && !m[2]) i++; // 2> file
  }
  return out;
}
/** Does a program that find starts only read what it is given, {}, or copy it to another place? inDir: it runs in the folder of each (-execdir). @param {string[]} run @param {boolean} inDir */
function onlyReads(run, inDir) {
  const { argv: [name = '', ...args] } = simple(run.map(quoted).join(' ')), program = path.basename(name), plain = args.filter((w) => !w.startsWith('-'));
  if (/^(?:cp|ln|rsync|scp|ditto|install)$/.test(program)) {
    const to = !/^(?:cp|ln|install)$/.test(program) || !args.some((w) => /^(?:-\w*t|--target)/.test(w)) ? plain.at(-1) || '' : args.filter((w, i) => /^(?:-\w*t.|--target\S*=)/.test(w) || /^(?:-\w*t|--target[\w-]*)$/.test(args[i - 1] || '')).map((w) => w.replace(/^(?:-\w*?t|--target[\w-]*=)/, '')).join(' ');
    if (args.some((w) => /^--rem/.test(w))) return false; // rsync --remove-source-files
    if (/^\{\}[\w.-]+$/.test(to)) return true; // {}.bak is a new file
    if (inDir && !/^(?:\/|(?:~|\$HOME|\$\{HOME\})\/)/.test(to)) return false;
    return !to.includes('{}');
  }
  if (/^python[\d.]*$/.test(program)) return args[0] === '-m' && args[1] === 'json.tool' && !writtenBy(program, args)?.files.length;
  if (program === 'node') return /^(?:-c|--check)$/.test(args[0] || '');
  if (!isShell(program)) return false;
  if (args[0] === '-n') return true;
  const at = args.findIndex((w) => /^-\w*c$/.test(w)), code = (args[at + 1] || '').replace(/\d?>\s*(?:&\d|\/dev\/null)/g, '');
  return at === 0 && !!code && !/[>`]|\$\(/.test(code) && commands(code).every(({ argv }) => readsOnly(argv));
}
/**
 * The calls of a program in a line, each as the words after its name; also behind env by its path, `pnpm dlx`, in a line
 * that goes on after a backslash, and in $(…). What xargs gives it isn't in the line: it may be sutarta.
 * @param {string} command @param {RegExp} program @returns {string[][]}
 */
export function callsOf(command, program) {
  return readings(command).map((l) => l.replace(/\\\r?\n/g, ' ')).flatMap((line) => [line, ...substitutions(line)]).flatMap((l) => commands(l).flatMap(({ argv, text }) => {
    const given = /\bxargs\b/.test(text) && (/sutarta/i.test(l) || !/^\s*(?:echo|printf)\b/.test(l)) ? ['sutarta'] : [];
    // By its path, a wrapper's own options are still in the way.
    if (/\/(?:env|sudo|nice)$/.test(argv[0])) return callsOf([path.basename(argv[0]), ...argv.slice(1)].map(quoted).join(' '), program).map((words) => [...words, ...given]);
    const at = argv.findIndex((w) => !/^(?:-.*|\w+=.*|(?:.*\/)?(?:env|sudo|command|exec|nohup|nice|time|xargs|npx|pnpm|npm|yarn|bun|bunx)|dlx|x)$/.test(w));
    if (at < 0 || !program.test(argv[at])) return [];
    return [[...argv.slice(at + 1).filter((w) => w !== '{}'), ...given]];
  }));
}
const quoted = (/** @type {string} */ w) => `'${w.replaceAll("'", "'\\''")}'`;

/**
 * Does a line change the copy of sutarta that an agent CLI installed, or take it or one of these files away? home: the
 * CLI's own folder; copy: null for one the person works on, a project like any other.
 * @param {string} command @param {string} cwd @param {{ home: string, copy: string|null, files: string[] }} at
 */
export function undoes(command, cwd, { home, copy, files }) {
  return readings(command).some((line) => undoesAsRead([line, ...substitutions(line)].join('\n'), cwd, { home, copy, files }));
}
/** @param {string} command @param {string} cwd @param {{ home: string, copy: string|null, files: string[] }} at */
function undoesAsRead(command, cwd, { home, copy, files }) {
  if (copy && writesInto(command, cwd, [], [copy])) return true;
  if (copy && GIT.test(command) && command.includes(path.relative(realish(home), realish(copy)).replace(/^(?:\.\.\/)+/, ''))) return true;
  return takesAway(command, cwd, [...files, ...(copy ? [copy] : [])]);
}

// Copying plainly: with these programs, and no option but these. Others write to more places than the copy (a log, a list),
// or give what is copied a second name (cp -l and -s; rsync's -l only copies links as links).
/** @type {Record<string, RegExp>} */
const COPIERS = { cp: /^-[aprRfinv]+$/, scp: /^-[Cpqrv]+$/, rsync: /^-[avzrltpoghPn]+$/, ditto: /^-[vV]$/, dd: /^-$/, tee: /^-a?$/, tar: /^-?(?:[cvzjJ]*f?|C)$/, python: /^(?:-m?|--(?:indent(?:=\d+)?|tab|no-indent|compact|sort-keys|no-ensure-ascii|json-lines))$/ };
/** @param {string} name @param {string[]} args */
export function copiesPlainly(name, args) {
  const plain = COPIERS[name.replace(/^python[\d.]*$/, 'python')];
  return !!plain && args.every((w, i) => (!w.startsWith('-') && !(name === 'tar' && !i)) || plain.test(w));
}
/** The line with the variable the session exports for its data folder filled in. @param {string} c @param {string|null} data */
const withData = (c, data) => c.replace(/\$(?:SUTARTA_DATA\b|\{SUTARTA_DATA\})/g, (m) => (data ? data.replace(/\s/g, '\\$&') : m));
// Does a line that names one of these folders only copy it somewhere else? Then every part is a plain copy, or makes,
// lists or goes to a folder. A variable other than $HOME and $SUTARTA_DATA, or a $(...) other than a date, isn't read.
/** @param {string} c @param {string|undefined} cwd @param {string|null} data @param {string[]} dirs */
function copiesOut(c, cwd, data, dirs) {
  const line = withData(c.replace(/\$\(date(?: [^()$`]*)?\)/g, 'DATE'), data);
  return !/`|\$(?!HOME\b|\{HOME\})|\bxargs\b/.test(line) && commands(line).every(({ argv: [name, ...args] }) => /^(?:mkdir|cd|ls)$/.test(name) || (/^(?:cp|rsync|ditto|tar)$/.test(name) && copiesPlainly(name, args))) && !writesInto(line, cwd, [data, ...dirs]);
}
// A shell command that writes into the host's knowledge files (host.writesKnowledge): the command text itself is what
// lands there, so what is certain to be a secret in it is refused before it runs. The rest the agent judges.
/** @param {{ host: Host, command: string, cwd?: string, envValues: EnvEntry[], data: string|null, spaces?: string[], rooms?: string[] }} input rooms: shared folders, maybe inside the project */
export function checkBash({ host, command, cwd, envValues, data, spaces = [], rooms = [] }) {
  const c = String(command || '');
  const line = c.replace(NO_FILE, ' ');
  const into = !(data || spaces.length || rooms.length) ? null : STORE_WRITE.test(line) && storeNamed(line, [data, ...spaces, ...rooms]) && !copiesOut(line, cwd, data, [...spaces, ...rooms]) ? 'in' : STORE_WRITE.test(c) || BRINGS.test(c) ? writesInto(withData(line, data), cwd, [data, ...spaces], rooms) : null;
  if (into) {
    return deny(into === 'over' ? OVER : P + 'this folder is the plugin\'s own store or a shared space it keeps rules in. Use sutarta (sutarta help) instead of changing it.');
  }
  const at = host.writesKnowledge.test(c) ? certainAt(c, { envValues }) : '';
  return at ? deny(`${P}nothing in this command ran: it would write a secret into an instruction file or memory (${at} of the command). Run it again without that value; name the variable instead. Keep the rest as it is.`) : null;
}

// sutarta commands the agent runs to record: approved without a prompt (no pipes, redirects or substitutions).
// Read the way the shell reads it: ; & | < > ( ) are plain text inside quotes and refused outside them.
// $ and a backtick are text inside single quotes only, and refused anywhere else, escaped or not. So is a new line
// anywhere, and a quote that never closes: what counts here may be run outside a CLI's sandbox.
const SUTARTA_HEAD = /^\s*sutarta\s+(?:place|remember|end|restore|trust|list|status|help|move|team|shared|why|check|hook|stats)\b/;
/** @param {string} command */
export function sutartaSafe(command) {
  const s = String(command);
  if (!SUTARTA_HEAD.test(s) || s.includes('\n')) return false;
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote === "'") {
      if (c === quote) quote = '';
    } else if (/[$`]/.test(c)) return false;
    else if (c === '\\') { // \" doesn't close a quote; a blank after \ is easily misread at the end or before a #
      if (++i >= s.length || (!quote && /^\s+(?:#|$)/.test(s.slice(i))) || (quote ? /[$`]/ : /[$`;&|<>()]/).test(s[i])) return false;
    } else if (quote) {
      if (c === quote) quote = '';
    } else if (c === "'" || c === '"') quote = c;
    else if (/[;&|<>()]/.test(c)) return false;
  }
  return !quote;
}
// The ones that wait for the person all the same: ending a rule, taking one out of a shared space or
// saying yes to one. Read as words, so quotes around one of them change nothing.
/** @param {string} command */
export const asksFirst = (command) => /^\s*sutarta\s+(?:end\b|move\b.*--to[\s=]+me\b|(?:team|shared)\s+(?:remove|accept)\b|hook\s+(?:install|remove)\b)/.test(words(command).join(' '));

