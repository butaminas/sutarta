// @ts-check
// Checks on what the agent is about to write into the project's instruction files, its own memory
// or the plugin's own folder, before the write happens. Every check except the secret check asks once: the same edit,
// made again, goes through. The texts name the file and the matched words, never a rule's content
// beyond them; a deny reason is a tool result, so it never lingers as standing context.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findSecrets } from './secrets.js';
import { shortHash } from './store.js';
import { sentences, TEMP, MOMENT, TASK, sameTopic, matched, normLine as norm, PROV } from './text.js';
import { rel as relPath, addedLines, rawAdded, folderOf, stripFrontmatterWithOffset, readSafe } from './lines.js';
import { words, splitCommands, expand } from './shell.js';
import { partsOf } from './route.js';
import { canonical } from './rules.js';
import { needsPerson, parseArgs } from './args.js';

const P = 'sutarta: ';
const MAX_RULE_LINES = 15;

/** @import { Host, HostFiles, ToolCall } from './host.js' */
/** @import { EnvEntry, SessionState, Turn } from './types.js' */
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
  const real = realParent(abs);
  for (const d of [data, ...spaces].filter(Boolean).map((x) => path.resolve(String(x)))) {
    if ([abs, real].some((a) => a === d || a.startsWith(d + path.sep))) {
      return { out: deny(P + (d === path.resolve(String(data)) ? 'this folder is the plugin\'s own store.' : 'this folder is a shared space sutarta keeps rules in.') + ' Use sutarta (sutarta help) instead of editing it.') };
    }
  }

  const edit = call.edit;
  const kind = host.writeKind(abs, root, edit ? edit.after : null);
  const r = kind === 'automem' ? null : relPath(root, abs);
  // A template of the .env file (.env.example and the like) is committed: a real value has no place in it.
  if (kind === 'env' && /(?:^|[\\/])\.env\.(?:example|sample|template|dist|defaults?)$/i.test(abs)) {
    const text = edit ? rawAdded(edit.before, edit.after).join('\n') : String(call.text || '');
    if (findSecrets(text, { envValues, kinds: ['env', 'shape'] }).length) return { out: deny(`${P}${path.basename(abs)} is committed for everyone to read, and this would put what looks like a real key, token or .env value in it. Write a placeholder instead (KEY=changeme).`) };
  }
  if (kind === 'env' || kind === 'outside') return { out: null };

  const label = r || path.basename(abs);
  if (kind !== 'other' && findSecrets(r || path.basename(abs), { envValues }).length) {
    return { out: deny(`${P}the file's name holds what looks like a secret, so nothing was written. Name the file after what it is about.`) };
  }
  const added = edit ? addedLines(edit.before, edit.after) : String(call.text || '').split('\n').map((l) => l.trim()).filter(Boolean);
  // What the secret check reads: every new line, headings, fences and frontmatter included.
  const fresh = edit ? rawAdded(edit.before, edit.after).join('\n') : String(call.text || '');

  // 1. Secret. Firm when the value has provenance (it is in .env, has a known key shape, or sits
  // under a secret name); refused once when it only looks random (a hash can be legitimate).
  const onceKey = (/** @type {string} */ what) => `x:${what}:${shortHash(label + '\0' + fresh, 12)}`;
  const secretOnce = (/** @type {string} */ what, /** @type {string} */ why) => (refused.includes(onceKey(what)) ? null : { out: deny(why), keys: [onceKey(what)] });
  const ENV_LINE = `Read it from the environment instead (name the variable).`;
  if (kind === 'other') {
    const firmEnv = envValues.filter((e) => e.firm);
    if (findSecrets(fresh, { envValues: firmEnv, envOnly: true }).length) {
      return { out: deny(`${P}the new text holds a value from the project's .env file, so nothing was written to ${label}. ${ENV_LINE}`) };
    }
    if (findSecrets(fresh, { scope: 'code', kinds: ['shape'] }).length) {
      return { out: deny(`${P}the new text holds a key or token (a known key format), so nothing was written to ${label}. ${ENV_LINE}`) };
    }
    const soft = envValues.filter((e) => e.strong && !e.firm);
    if ((soft.length && findSecrets(fresh, { envValues: soft, envOnly: true }).length) || findSecrets(fresh, { scope: 'code', kinds: ['assignment'] }).length) {
      return secretOnce('code', `${P}the new text holds what looks like a secret (a value from .env, or a credential under a secret name), so nothing was written to ${label}. ${ENV_LINE} If it isn't a secret (a test fixture, a placeholder), make the same edit again and it will go through.`) || { out: null };
    }
    return { out: null };
  }
  const why = `${P}the new text holds what looks like a secret (a key, token or .env value), so nothing was written to ${label}. Write it again without the value; name the variable instead.`;
  if (findSecrets(fresh, { envValues, kinds: ['env', 'shape', 'assignment'] }).length) return { out: deny(why) };
  if (findSecrets(fresh, { envValues, kinds: ['random'] }).length) {
    const res = secretOnce('random', `${why} If it is not a secret (a hash, an id), make the same edit again and it will go through.`);
    if (res) return res;
  }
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

  // A whole file being written (an /init, a rewrite) is not a rule being recorded: no wrong-home checks.
  if (added.length > MAX_RULE_LINES) return { out: null };

  // The wrong-home checks, each asked once; whatever trips is said in one refusal, not one per retry.
  /** @type {{ why: string, keys: string[] }[]} */
  const found = [];
  const ask = (/** @type {string} */ check, /** @type {string} */ why) => {
    const keys = [`t:${p}:${check}:${shortHash(label, 8)}`, ...added.map((l) => `x:${check}:${shortHash(norm(l))}`)];
    if (!keys.some((k) => refused.includes(k))) found.push({ why, keys });
  };

  // A line `sutarta place` printed for this file in this turn already passed the wrong-home checks.
  const placed = turn.placed_line && added.some((l) => shortHash(norm(l)) === turn.placed_line);

  if (!placed) {
    // 2. Temporary.
    const t = added.map((l) => matched(TEMP, l)).find(Boolean);
    if (t) ask('temp', `It reads as temporary ("${t}"); in ${label} it would stay in force after it ends. Record it with sutarta remember --kind hold --until '<condition>' … so it ends by itself.`);
    if (kind === 'always') {
      // 3. One kind of task or one moment.
      const m = added.map((l) => matched(MOMENT, l) || matched(TASK, l)).find(Boolean);
      if (m) ask('task', `It is tied to one kind of task or one moment ("${m}"), and ${label} is loaded into every session. Record it with sutarta remember --kind task --task '<the kind of task>' … or --kind moment --before '<command>' … so it comes up only then.`);
      // 4. One folder.
      for (const l of added) {
        if (/`[^`]*\s[^`]*`/.test(l)) continue; // a line about a command stays project-wide
        const dir = folderOf(root, l, host.files.ownDirs);
        if (!dir) continue;
        const target = host.files.folderFile(root, `${dir}/**`).file;
        ask('folder', `It is about one folder (${dir}/), and ${label} is loaded into every session. Put it in ${target} ${host.words.scopedTo(`${dir}/**`)} so it loads only when files there are read; sutarta place --where ${dir} prints the exact file.`);
        break;
      }
    }
  }

  // 5. Provenance: a recorded rule carries who, the date and the reason.
  if (turn.cue && turn.cue !== 'none' && added.some((l) => /^[-*]\s/.test(l) && !/\b\d{4}-\d{2}-\d{2}\b/.test(l))) {
    ask('prov', 'It has no name and date. A recorded rule carries who said it, the absolute date and the reason, so a later session can answer "why"; sutarta place prints the exact line (it turns "yesterday" into a date).');
  }

  // 6. Near-duplicate: two versions of one rule. Line numbers are the file's as it is on disk.
  const addedSet = new Set(added);
  const others = [
    ...stripFrontmatterWithOffset(edit.before).lines
      .filter(({ line }) => line.trim() && !/^\s*#/.test(line) && !addedSet.has(line.trim()))
      .map(({ n, line }) => ({ file: label, line: n, text: line })),
    ...otherLines(root, host.files, label),
  ];
  // A line sutarta place printed may sit next to a hand-written line on the same topic: place keeps a
  // person's line as it is and adds the new one after it, rather than put a name and date on it.
  const twin = (() => { for (const l of added) for (const o of others) if (sameTopic(l, o.text) && !(placed && !PROV.test(o.text))) return o; return null; })();
  if (twin) ask('dup', `It would leave two versions of one rule: ${twin.file}, line ${twin.line}, and the new line. Replace that line instead (${host.words.editLine}), or delete it in the same turn.`);

  if (!found.length) return { out: null };
  const body = found.length === 1 ? found[0].why : found.map((f) => `- ${f.why}`).join('\n');
  return {
    out: deny(`${P}nothing was written to ${label} yet. ${found.length === 1 ? '' : 'Before this goes in:\n'}${body}\nIf it is right as it is, make the same edit again and it will go through.`),
    keys: found.flatMap((f) => f.keys),
  };
}

const STORE_WRITE = /(?:>>?|\btee\b|\brm\b|\bmv\b|\bcp\b|\bsed\s+(?:-\w*i|--in-place)|\bperl\s+-\w*i|\btouch\b|\bmkdir\b|\bln\b|\bchmod\b|\btruncate\b|\bdd\b|\binstall\b|\brsync\b|\bunlink\b|\bgit\s+(?:-C\s+\S+\s+)?(?:rm|mv|checkout|restore|reset|clean|commit|push)\b)/;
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
    return forms.some((f) => c.includes(f));
  });
}
// The folder a path is in, with links resolved (the nearest one that exists), and the path's name.
/** @param {string} abs */
function realParent(abs) {
  for (let d = path.dirname(abs), rest = path.basename(abs); ; rest = path.join(path.basename(d), rest), d = path.dirname(d)) {
    try { return path.join(fs.realpathSync(d), rest); } catch { if (path.dirname(d) === d) return abs; }
  }
}

// A shell command that writes into the host's knowledge files (host.writesKnowledge): the command
// text itself is what lands there, so a secret in it is refused before it runs.
/** @param {{ host: Host, command: string, envValues: EnvEntry[], data: string|null, spaces?: string[] }} input */
export function checkBash({ host, command, envValues, data, spaces = [] }) {
  const c = String(command || '');
  if ((data || spaces.length) && STORE_WRITE.test(c) && storeNamed(c, [data, ...spaces])) {
    return deny(P + 'this folder is the plugin\'s own store or a shared space it keeps rules in. Use sutarta (sutarta help) instead of changing it.');
  }
  if (host.writesKnowledge.test(c) && findSecrets(c, { envValues }).length) {
    return deny(`${P}this command would write what looks like a secret (a key, token or .env value) into an instruction file or memory. Run it again without the value; name the variable instead.`);
  }
  return null;
}

// Look through the same command parts and package scripts as a block. Keep the
// original line too: routing strips assignments and wrappers before matching.
const ENV_NAME = /^(?:SUTARTA_\w+|TRANSCRIPT_PATH)$/;
const PROGRAM = /(?:^|\/)(?:sutarta|cli\.js|entry\.cjs)$/;
const PTY = /(?:^|[\s/;&|()])(?:script|expect|unbuffer)(?=\s|$)|\bsocat\b[^\n]*\bpty\b|\b(?:pty|pexpect)\s*\.\s*(?:spawn|fork|openpty)\b|(?:IO::Pty|Expect->spawn|forkpty|from\s+(?:pty|pexpect)\s+import)\b/i;

// Resolve simple local assignments without evaluating any shell text or reading
// the process environment. Keep unknown names visible for conservative checks.
/** @param {string} command */
function spelledOut(command) {
  const values = new Map();
  const fill = (/** @type {string} */ s) => s.replace(/\$(?:\{(\w+)\}|(\w+))/g, (m, a, b) => values.get(a || b) ?? m);
  for (const { text } of splitCommands(command)) {
    for (const w of words(text)) {
      const m = /^(\w+)=(.*)$/s.exec(w);
      if (m && m[2].length < 1024) values.set(m[1], fill(m[2]).slice(0, 1024));
    }
  }
  return fill(command);
}

/** @param {string} flat @param {Host} host */
function override(flat, host) {
  // Look at names being set, rather than ordinary reads like echo "$SUTARTA_DATA".
  const protectedName = (/** @type {string} */ name) => ENV_NAME.test(name) || host.sessionVariables?.includes(name);
  for (const [, name] of flat.matchAll(/\b(\w+)(?:\+?=|:=)/g)) if (protectedName(name)) return name;
  for (const [part] of flat.matchAll(/\b(?:(?:export|unset|declare|typeset|local|readonly|read|setenv|unsetenv|printf\s+-v)\b|env\b[^;&|\n]*?(?:-u|--unset)[= ]*)[^;&|\n]*/g)) {
    for (const w of part.replace(/-u(?=\w)/g, '-u ').split(/\s+|=/)) if (protectedName(w)) return w;
  }
  // An unknown name supplied to env/export could be any of the protected variables.
  if (/\b(?:env|export|unset|declare|typeset|setenv)\s+(?:-\S+\s+)*(?:--unset=|-u)?\$\{?\w+\}?(?:=|\s|$)/.test(flat)) return 'SUTARTA_*';
  return null;
}

/** @param {string} command @param {string} cwd @param {Host} host
 * @returns {{ deny: string } | { changes: string[][] }} */
export function shellChanges(command, cwd, host) {
  const resolved = spelledOut(command);
  const lines = new Set([command, resolved]);
  /** @type {Map<string, string[]>} */
  const changes = new Map();
  let runs = false, terminal = false, clears = false;
  const parts = partsOf(resolved, cwd, 0, { data: host.dataRoot });
  if (!parts.some((p) => p.text === resolved && p.dir === cwd)) parts.push({ text: resolved, dir: cwd });
  for (const { text, dir } of parts) {
    lines.add(text);
    for (const c of expand(text, dir)) {
      lines.add(c.text);
      const a = canonical(c.argv);
      const i = a.findIndex((w, k) => PROGRAM.test(w) || (w.startsWith('$') && needsPerson(a[k + 1], a[k + 2])));
      if (i < 0) continue;
      const start = i + (a[i].endsWith('entry.cjs') && a[i + 1] === 'cli' ? 2 : 1);
      const argv = a.slice(start);
      const { pos: [name, sub] } = parseArgs(argv);
      runs = true;
      if (needsPerson(name, sub) || /[$`]/.test(name || '') || (['stats', 'hook'].includes(name) && /[$`]/.test(sub || ''))) {
        changes.set(JSON.stringify(argv), argv);
      }
    }
  }
  for (const line of lines) {
    const flat = line.replace(/['"\\]/g, '');
    const variable = override(flat, host);
    if (variable) return deny(P + variable + " isn't set by hand. Run the command with the session environment unchanged.");
    runs ||= /\b(?:sutarta|entry\.cjs|cli\.js)\b/.test(flat);
    terminal ||= PTY.test(flat);
    clears ||= /\benv\s+(?:-i|--ignore-environment|-)(?=\s|$)/.test(flat);
  }
  if (runs && terminal) return deny(P + 'run sutarta directly. A tool call cannot use a pseudo-terminal to act as the person.');
  if (runs && clears) return deny(P + 'run sutarta with the session environment unchanged.');
  return { changes: [...changes.values()] };
}

// A previous topic or a bare yes cannot name the change. Turning stats off
// also erases the counts, so the person must explicitly ask to delete them.
/** @param {string} text @param {string[]} argv */
function settingRefusal(text, argv) {
  const { pos: [name, action] } = parseArgs(argv);
  if (name !== 'stats' && name !== 'hook') return null;
  const requests = sentences(text)
    .map((s) => s.toLowerCase().replace(/^(?:(?:can|could|would|will) you |(?:please|yes)[, ]+|i(?:'d like| want) you to )+/, ''))
    .filter((s) => !/\b(?:not|no|never|don['’]?t|without|avoid|instead of)\b/.test(s));
  if (name === 'hook') {
    const install = action === 'install';
    const verb = install ? /^(?:install|add|enable|set up|turn on) / : /^(?:remove|uninstall|disable|take out|turn off) /;
    const target = /^(?:(?:the|a|my|our|git|sutarta|sutarta['’]s) )*(?:(?:pre-?commit|commit) (?:check|guard|hook)|hook)\b/;
    const asked = requests.some((s) => s.split(/\s+/).slice(0, 3).join(' ').replace(/[.!?]$/, '') === 'sutarta hook ' + action ||
      (verb.test(s) && target.test(s.replace(verb, ''))) ||
      (install && /^(?:check|guard) (?:our |my |the )?commits?\b/.test(s)));
    return asked ? null : P + 'only the person can ask to ' + action + ' the commit hook. Ask them in this turn.';
  }
  const stats = /^(?:(?:the|all|my|our|saved|stored|sutarta|sutarta['’]s|usage) )*(?:stats|statistics|usage data|usage counts)\b/;
  const asked = requests.some((s) => {
    if (action === 'on') {
      const enable = /^(?:enable|start (?:keeping|collecting|tracking|counting)|turn on|switch on) /;
      return /^sutarta stats on\b/.test(s) || (enable.test(s) && stats.test(s.replace(enable, ''))) ||
        (/^(?:turn|switch) /.test(s) && stats.test(s.replace(/^\w+ /, '')) && /\b(?:stats|statistics) on\b/.test(s));
    }
    const erase = /^(?:delete|erase|clear|wipe|purge) /;
    if (erase.test(s) && stats.test(s.replace(erase, ''))) return true;
    const off = /^(?:turn off|switch off|disable|stop (?:keeping|collecting|tracking|counting)) /;
    const named = (off.test(s) && stats.test(s.replace(off, ''))) || /^sutarta stats off\b/.test(s) ||
      (/^(?:turn|switch) /.test(s) && stats.test(s.replace(/^\w+ /, '')) && /\b(?:stats|statistics) off\b/.test(s));
    return named && /\b(?:delete|erase|clear|wipe|purge) (?:(?:the|all|my|our|saved|stored|usage|existing) )*(?:them|counts|data|stats|statistics|what was kept)\b/.test(s);
  });
  return asked ? null : P + "usage stats are the person's choice. Ask them to explicitly " +
    (action === 'on' ? 'turn on usage stats.' : 'confirm turning off usage stats and deleting the saved counts.');
}

// Both the prompt hook and the host's current record must identify the same human turn.
// A directly entered command authorizes only its own arguments.
/** @param {Host} host @param {SessionState} session @param {string} sid @param {string[]} argv @param {string|null} [turnId] */
export function authority(host, session, sid, argv, turnId) {
  const turn = session.turn;
  if (!session.started || !turn?.p || !turn.typed || turn.stopped) return null;
  const input = host.currentInput?.(sid);
  if (!input || shortHash(input.id) !== turn.p || (turnId !== undefined && turnId !== input.id)) return null;
  if (!input.command) {
    const refusal = settingRefusal(input.text || '', argv);
    return refusal ? deny(refusal) : 'agent';
  }
  return sameCommand(input.command, argv) ? 'person' : null;
}

/** @param {string} command @param {string[]} argv */
export function sameCommand(command, argv) {
  if (!sutartaSafe(command)) return false;
  const [name, ...args] = words(command);
  return name === 'sutarta' && args.length === argv.length && args.every((v, i) => v === argv[i]);
}

// sutarta commands the agent runs to record: approved without a prompt (no pipes, redirects or substitutions).
// Read the way the shell reads it: ; & | < > ( ) are plain text inside quotes and refused outside them.
// $, a backtick and a new line are refused anywhere, and so is a quote that never closes.
const SUTARTA_HEAD = /^\s*sutarta\s+(?:place|remember|end|list|status|help|move|team|shared|why|check|hook|stats)\b/;
/** @param {string} command */
export function sutartaSafe(command) {
  const s = String(command);
  if (!SUTARTA_HEAD.test(s) || /[$`\n]/.test(s)) return false;
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) {
      if (quote === '"' && c === '\\') i++; // \" doesn't close it
      else if (c === quote) quote = '';
    } else if (c === '\\') {
      if (++i >= s.length || /[;&|<>()]/.test(s[i])) return false;
    } else if (c === "'" || c === '"') quote = c;
    else if (/[;&|<>()]/.test(c)) return false;
  }
  return !quote;
}
// The ones that wait for the person all the same: ending a rule, taking one out of a shared space or
// saying yes to one. Read as words, so quotes around one of them change nothing.
/** @param {string} command @param {import('./args.js').Args} [args] */
export function asksFirst(command, args = parseArgs(words(command).slice(1))) {
  const { pos: [name, sub], opt } = args;
  return name === 'end' || (name === 'move' && opt.to === 'me')
    || ((name === 'team' || name === 'shared') && (sub === 'remove' || sub === 'accept'))
    || (name === 'hook' && (sub === 'install' || sub === 'remove'));
}
