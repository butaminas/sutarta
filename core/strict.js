// @ts-check
// A strict reading of a shell line, for the guards that may let a part of it go. It gives every simple
// command, also those inside $(…), backticks, groups and subshells, and says of each word whether the
// shell still works something out in it. What it doesn't know (a heredoc, a function, an array, <(…),
// $'…') makes the whole line unreadable: null, and the guard then refuses as if it had read nothing.
import path from 'node:path';

/**
 * text: without its quotes; live: holds a $, a backtick or a glob the shell expands.
 * @typedef {{ text: string, raw: string, live: boolean }} Word
 * out: the files it writes with >; piped: it may read what another part of the line prints.
 * @typedef {{ words: Word[], out: Word[], raw: string, piped: boolean }} Part
 * sets: its leading NAME=value; name: the program's, '' when it only sets variables; wrapped: run through env, xargs, sudo…
 * @typedef {{ sets: Word[], words: Word[], name: string, wrapped: boolean }} Run
 */

const KEYWORDS = new Set(['if', 'then', 'elif', 'else', 'fi', 'do', 'done', 'while', 'until', '!', '{', '}', 'time']);

/** @param {string} line @param {number} [depth] @returns {Part[]|null} */
export function strictParts(line, depth = 0) {
  const s = String(line);
  if (depth > 3 || /[^\P{Cc}\n\t]/u.test(s)) return null; // a control character: read differently by different shells
  /** @type {Part[]} */
  const parts = [];
  let i = 0, grouped = false, pipes = false;
  class Unread extends Error {}
  /** @returns {never} */
  function stop() { throw new Unread(); }

  // $…, from the $: whether something is expanded there (a lone $ is only a character).
  /** @param {boolean} quoted @returns {boolean} */
  function dollar(quoted) {
    const next = s[i + 1];
    if (next === '(' && s[i + 2] !== '(') { i += 2; list(')'); return true; }
    if (next === '(' || next === '{') {
      const m = (next === '(' ? /^\$\(\([^()`'"$[\]]*\)\)/ : /^\$\{[^{}$`'"\\=]*\}/).exec(s.slice(i));
      if (!m) return stop();
      i += m[0].length;
      return true;
    }
    if (next === '[' || (!quoted && (next === "'" || next === '"'))) stop();
    i++;
    return !(next === undefined || /[ \t\n"]/.test(next));
  }
  function backtick() {
    const end = s.indexOf('`', i + 1), inside = s.slice(i + 1, end);
    if (end < 0 || inside.includes('\\')) stop();
    const inner = strictParts(inside, depth + 1);
    if (!inner) return stop();
    parts.push(...inner);
    i = end + 1;
  }
  /** @returns {Word} */
  function word() {
    const from = i;
    let text = '', live = false;
    // An expansion, in quotes or not: kept as it is written.
    const expands = (/** @type {boolean} */ quoted) => {
      const at = i;
      if (s[i] === '`') { backtick(); live = true; } else if (dollar(quoted)) live = true;
      text += s.slice(at, i);
    };
    while (i < s.length) {
      const c = s[i];
      if (/[\s;&|<>()]/.test(c)) break;
      if (c === '\\') {
        if (i + 1 >= s.length) stop();
        if (s[i + 1] !== '\n') text += s[i + 1];
        i += 2;
      } else if (c === "'") {
        const end = s.indexOf("'", i + 1);
        if (end < 0) stop();
        text += s.slice(i + 1, end); i = end + 1;
      } else if (c === '"') {
        i++;
        while (s[i] !== '"') {
          if (i >= s.length) stop();
          if (s[i] === '\\') {
            const next = s[i + 1] ?? '';
            text += /[$`"\\]/.test(next) ? next : next === '\n' ? '' : `\\${next}`;
            i += 2;
          } else if (s[i] === '$' || s[i] === '`') expands(true);
          else text += s[i++];
        }
        i++;
      } else if (c === '$' || c === '`') expands(false);
      else {
        if (/[*?[]/.test(c) || (c === '{' && !/^\{(?:\}|[\s;]|$)/.test(s.slice(i, i + 2)))) live = true;
        text += c; i++;
      }
    }
    return { text, raw: s.slice(from, i), live };
  }
  // Simple commands up to the closing parenthesis (or the end).
  /** @param {')'|null} closer */
  function list(closer) {
    /** @type {Word[]} */
    let words = [];
    /** @type {Word[]} */
    let out = [];
    let start = i, piped = false;
    const end = (/** @type {boolean} */ pipe, /** @type {boolean} */ newline = false) => {
      if (words.length || out.length) parts.push({ words, out, raw: s.slice(start, i), piped });
      else if (newline) return; // an empty line after a | goes on with the pipe
      words = []; out = []; piped = pipe;
      if (pipe) pipes = true;
    };
    for (;;) {
      while (s[i] === ' ' || s[i] === '\t' || (s[i] === '\\' && s[i + 1] === '\n')) i += s[i] === '\\' ? 2 : 1;
      if (!words.length && !out.length) start = i;
      const c = s[i];
      if (c === undefined) { if (closer) stop(); end(false); return; }
      if (c === '#') { while (i < s.length && s[i] !== '\n') i++; continue; }
      if (c === '\n') { end(false, true); i++; continue; }
      if (c === ';') { if (s[i + 1] === ';') stop(); end(false); i++; continue; }
      if (c === ')') { if (closer !== ')') stop(); end(false); i++; return; }
      if (c === '(') {
        if (out.length || !words.every((w) => KEYWORDS.has(w.raw))) stop(); // a function, an array, a pattern
        grouped = true; i++; list(')');
        continue;
      }
      if (c === '&' && s[i + 1] !== '>') { end(false); i += s[i + 1] === '&' ? 2 : 1; continue; }
      if (c === '|') { const or = s[i + 1] === '|'; end(!or); i += or || s[i + 1] === '&' ? 2 : 1; continue; }
      const op = /^(?:&>>?|>>|>\||>&|<&|>|<)/.exec(s.slice(i, i + 3))?.[0];
      if (op) {
        i += op.length;
        if (/[<>(!]/.test(s[i] || '')) stop(); // <<, <(…), >(…), <>
        while (s[i] === ' ' || s[i] === '\t') i++;
        const to = word();
        if (!to.raw) stop();
        if (op[0] !== '<' && !(op === '>&' && /^(?:\d|-)$/.test(to.raw)) && to.raw !== '/dev/null') out.push(to);
        continue;
      }
      const w = word();
      if (/^\d$/.test(w.raw) && /[<>]/.test(s[i] || '')) continue; // the 2 of 2>
      if (KEYWORDS.has(w.raw) && words.every((x) => KEYWORDS.has(x.raw))) grouped = true;
      words.push(w);
    }
  }
  try { list(null); } catch (e) { if (e instanceof Unread) return null; throw e; }
  // A group or a loop after a pipe reads from it as a whole, and one before it writes to it as a whole.
  if (grouped && pipes) for (const p of parts) p.piped = true;
  return parts;
}

const WRAPPERS = new Set(['sudo', 'env', 'command', 'nohup', 'nice', 'timeout', 'xargs', 'npx', 'pnpx', 'bunx']);
/** @type {Record<string, RegExp>} */
const VALUE_OPTS = { sudo: /^-[ugCDhpRrT]$/, nice: /^-n$/, env: /^-[uCP]$/, xargs: /^-[nILPdEsa]$/, timeout: /^-[sk]$/ };
const SETS = /^[A-Za-z_]\w*\+?=/;

// What a part runs: without keywords, leading NAME=value and runner prefixes.
/** @param {Part} part @returns {Run} */
export function runOf(part) {
  let words = part.words, wrapped = false;
  /** @type {Word[]} */
  const sets = [];
  while (words.length && KEYWORDS.has(words[0].raw)) words = words.slice(1);
  for (;;) {
    while (words.length && SETS.test(words[0].raw)) { sets.push(words[0]); words = words.slice(1); }
    const w = words[0]?.text || '';
    if (!WRAPPERS.has(w)) break;
    wrapped = true; words = words.slice(1);
    while (words.length && /^-/.test(words[0].text)) words = words.slice(VALUE_OPTS[w]?.test(words[0].text) ? 2 : 1);
    if (w === 'timeout') words = words.slice(1); // its duration
  }
  return { sets, words, name: words.length ? path.basename(words[0].text) : wrapped ? 'env' : '', wrapped };
}

// Built-ins that run text, or change what a later command in the line is or does.
const STATE = new Set(['eval', '.', 'source', 'exec', 'alias', 'unalias', 'trap', 'hash', 'rehash', 'enable', 'disable', 'builtin', 'function', 'functions', 'coproc', 'case', 'select', 'read', 'declare', 'typeset', 'local', 'readonly', 'integer', 'float', 'unset', 'let', 'shopt', 'setopt', 'unsetopt', 'emulate', 'autoload', 'zmodload', 'mapfile', 'readarray', 'getopts', 'fc', 'bindkey', 'vared', 'zle', 'compdef', 'noglob', 'nocorrect', 'repeat', 'foreach', '-']);
const SHELL = /^(?:ba|z|da|k|mk|tc|c|fi|a)?sh$/;
const INTERPRETER = /^(?:python[\d.]*|node|deno|bun|perl|ruby|php|lua|osascript|g?awk|tclsh|expect)$/;
const INLINE = /^-[a-zA-Z]*[cepr]$|^--(?:eval|print)|^-$/;
// Programs whose arguments are a command to run, here or elsewhere.
const RUNS_ARGS = new Set(['ssh', 'su', 'doas', 'watch', 'parallel', 'script', 'tmux', 'screen', 'at', 'batch', 'crontab', 'setsid', 'stdbuf', 'caffeinate', 'ionice', 'chroot']);

// Could this part run text that isn't read here? A shell is fine only with a script file to run.
/** @param {Run} run */
export function runsText({ words, name }) {
  if (!words.length) return false;
  if (words[0].live || STATE.has(name)) return true;
  const rest = words.slice(1);
  if (SHELL.test(name)) {
    const file = rest.find((w) => !/^-[eux]+$/.test(w.text));
    return !file || file.live || /^[-+]/.test(file.text);
  }
  if (name === 'set') return !rest.every((w) => /^(?:[-+][euxo]+|pipefail)$/.test(w.text));
  if (!rest.some((w) => w.live)) return false;
  return RUNS_ARGS.has(name) || rest.some((w) => SHELL.test(path.basename(w.text))) || (INTERPRETER.test(name) && (/awk$/.test(name) || rest.some((w) => INLINE.test(w.text))));
}
// …or code written out in the line, which may do anything?
/** @param {Run} run */
export const inlineCode = ({ words, name }) => INTERPRETER.test(name) && (/awk$/.test(name) || words.length < 2 || words.some((w) => INLINE.test(w.text)));

// Commands that only read the files they are given, and the parts of a line that run nothing.
const READERS = new Set(['cat', 'head', 'tail', 'grep', 'egrep', 'fgrep', 'rg', 'jq', 'less', 'more', 'wc', 'ls', 'stat', 'file', 'diff', 'cmp', 'echo', 'printf', 'test', '[', 'cd', 'pwd', 'true', 'export', 'for']);
// Git commands that leave the files alone: a path there is read, or is words in a message.
const GIT = new Set(['log', 'diff', 'show', 'status', 'blame', 'grep', 'add', 'commit', 'tag']);
/** @param {string[]} argv */
export function readsOnly(argv) {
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
// …and that can't be made to run what they are given either: text naming a command is only text there.
const FILTERS = new Set(['cut', 'tr', 'nl', 'basename', 'dirname', 'which', 'type']);
/** @param {string[]} argv */
function onlyShows(argv) {
  const name = path.basename(argv[0] || ''), rest = argv.slice(1);
  if (name === 'sed') return rest[0] === '-n' && /^[\d,$]+p$/.test(rest[1] || '') && !rest.slice(2).some((w) => w.startsWith('-'));
  if (name === 'sort') return !rest.some((w) => /^-\w*[oT]|^--/.test(w));
  if (name === 'uniq') return rest.every((w) => w.startsWith('-'));
  if (name === 'less' || name === 'more') return false; // +!command
  if (name === 'printf') return rest[0] !== '-v';
  if (name === 'rg') return !rest.some((w) => /^--(?:pre|hostname)/.test(w));
  if (name === 'git') return readsOnly(argv) && !rest.some((w) => /^(?:-c|-O|--open|--ext|--exec|--config|--textconv)/.test(w));
  return FILTERS.has(name) || readsOnly(argv);
}

// --- ending or moving a rule ----------------------------------------------------------------------

const NAMED = /sutarta|\bcli\.js\b|\bentry\.cjs\b/i;
// Variables the command, or the shell looking it up, reads.
const READ_BY_IT = /^(?:SUTARTA|NODE|BASH|ZSH|ZDOTDIR|ENV\b|HOME\b|USER|C?D?F?PATH\b|MODULE_PATH|IFS|SHELL|LD_|DYLD_|GIT_|XDG_|TMP|PWD|OLDPWD|PS\d|PROMPT|PAGER|EDITOR|VISUAL|COMMANDS\b|FUNCTIONS\b|ALIASES\b|OPTIONS\b)/i;
const SAFE_VERBS = new Set(['list', 'status', 'help', 'why', 'check', 'stats', 'report', 'remember', 'place']);
const ID = /^\d{8}-[0-9a-f]{8}$/;

// Can everything an end or a move in this line acts on be read: its id, its other arguments, its
// environment and the program itself? Then the rest of the line must not hold such a command in another
// form: each part either only shows text, or doesn't name sutarta at all (alone, it would pass anyway).
// kindOf: the kind of an active rule, '' for one that ended, null for one not known here. hostEnv: the
// host's own variables, which the command reads too.
/** @param {string} line @param {(id: string) => string|null} kindOf @param {RegExp} [hostEnv] */
export function endsPlainly(line, kindOf, hostEnv) {
  const parts = strictParts(line);
  if (!parts) return false;
  const readByIt = (/** @type {Word} */ w) => READ_BY_IT.test(w.raw) || !!hostEnv?.test(w.raw);
  // held: a variable names it. shown: a command that only shows text does. others: another program runs,
  // fed: from a pipe. unknown: an id not known here. moved: into a folder that can't be read.
  let held = false, shown = false, others = false, fed = false, unknown = false, moved = false;
  for (const part of parts) {
    const run = runOf(part), { sets, words, name, wrapped } = run;
    const named = NAMED.test(part.raw) || [...part.words, ...part.out].some((w) => NAMED.test(w.text));
    if (runsText(run) || sets.some(readByIt)) return false;
    if (!name) { held ||= named; continue; }
    if (name === 'export' || name === 'for') {
      const vars = name === 'for' ? words.slice(1, 2) : words.slice(1);
      if (wrapped || vars.some((w) => !/^[A-Za-z_]\w*(?:=|$)/.test(w.raw) || readByIt(w))) return false;
      held ||= named;
    } else if (name === 'sutarta') {
      const verb = words[1];
      if (wrapped || !verb || verb.live || sets.some((w) => w.live)) return false;
      if (SAFE_VERBS.has(verb.text)) continue;
      const id = words[2]?.text || '';
      if (!/^(?:end|move)$/.test(verb.text) || !ID.test(id) || words.some((w) => w.live)) return false;
      const kind = kindOf(id);
      if (kind === 'block') return false;
      unknown ||= kind === null;
    } else if (!wrapped && onlyShows(words.map((w) => w.text))) {
      shown ||= named;
      moved ||= name === 'cd' && words.some((w) => w.live);
    } else {
      // Another program: it may not name sutarta, nor be told to end something the shell works out.
      if (named || (words.some((w) => /^(?:end|move)$/i.test(w.text)) && words.some((w) => w.live))) return false;
      others = true; fed ||= part.piped; moved ||= /^(?:pushd|popd)$/.test(name);
    }
  }
  const writes = parts.some((p) => p.out.length > 0);
  return !(held && (others || writes)) && !(shown && (fed || writes)) && !(unknown && moved);
}
