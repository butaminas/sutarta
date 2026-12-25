// @ts-check
// A strict reading of a shell line, for the guards that may let a part of it go. It gives every simple
// command, also those inside $(…), backticks, groups and subshells, and says of each word whether the
// shell still works something out in it. What it doesn't know (a heredoc, a function, an array, <(…),
// $'…', text the shell would run as code) makes the whole line unreadable: null, and the guard then
// refuses as if it had read nothing. So does a line that is too long, and any error in here: this
// reading may only let go of what the plain check stopped, and never takes long.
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
const MAX_LINE = 20000, MAX_DEPTH = 40;
// The expansions that only put a value in: ${x}, ${x:-y}, ${x%y}, ${x/a/b}, ${x:0:3}, ${a[0]}. Not the ones
// that run it: ${x@P}, ${(e)x}, ${!x}, or a name where a number goes (its value is worked out as code).
const PLAIN = /\$\{#?(?:[A-Za-z_]\w*(?:\[(?:\d+|[@*])\])?|\d+|[?#@*$!-])(?::\d+(?::\d+)?|(?::?[-+?]|%%?|##?|\/[\/#%]?|,,?|\^\^?)[^{}$`'"\\=()]*)?\}/y;
// …and a sum of plain numbers.
const SUM = /\$\(\([\d\s+*/%-]*\)\)/y;
// What follows a $ without braces: zsh's $~x and $=x, and $x[…], which works out what is in the brackets.
const RUNS = /\$(?:[~^=+]+\w|(?:\w+|[?#@*$!-])\[(?!(?:\d+|[@*])\]))/y;

// A heredoc whose end word is quoted: its text is given to a command as it is, nothing in it is expanded.
const HEREDOC = /<<(-?)[ \t]*(?:'([\w.-]+)'|"([\w.-]+)")(?=[ \t\n;&|<>)]|$)/y;

// heredocs: read past the text of such heredocs, however long, instead of stopping at one.
/** @param {string} line @param {number} [depth] @param {boolean} [heredocs] @returns {Part[]|null} */
export function strictParts(line, depth = 0, heredocs = false) {
  const s = String(line);
  if ((!heredocs && s.length > MAX_LINE) || depth > 3 || /[^\P{Cc}\n\t]/u.test(s)) return null; // a control character: read differently by different shells
  /** @type {Part[]} */
  const parts = [];
  let i = 0, grouped = false, pipes = false, nested = 0, skipped = 0;
  /** The heredocs whose text starts on the next line. @type {{ end: string, tabs: boolean }[]} */
  let due = [];
  /** @returns {never} */
  function stop() { throw new Error('unread'); }
  // Does this pattern stand here? Then go past it.
  /** @param {RegExp} re */
  function past(re) {
    re.lastIndex = i;
    const m = re.exec(s);
    if (m) i += m[0].length;
    return !!m;
  }

  // Past the text of the heredocs a line began, each up to its end word.
  function texts() {
    const from = i;
    for (const { end, tabs } of due) {
      for (let line = null; line !== end;) {
        if (i >= s.length) stop();
        const to = s.indexOf('\n', i), all = s.slice(i, to < 0 ? s.length : to);
        line = tabs ? all.replace(/^\t+/, '') : all;
        i = to < 0 ? s.length : to + 1;
      }
    }
    due = []; skipped += i - from;
  }

  // $…, from the $: whether something is expanded there (a lone $ is only a character).
  /** @param {boolean} quoted @returns {boolean} */
  function dollar(quoted) {
    const next = s[i + 1];
    if (next === '(' && s[i + 2] !== '(') { i += 2; list(')'); return true; }
    if (next === '(' || next === '{') return past(next === '(' ? SUM : PLAIN) || stop();
    if (past(RUNS) || next === '[' || (!quoted && (next === "'" || next === '"'))) stop();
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
    let text = '', live = s[i] === '=' && !/^=(?:[ \t\n;&|<>()]|$)/.test(s.slice(i, i + 2)); // zsh: =rm is where rm is
    // An expansion, in quotes or not: kept as it is written.
    const expands = (/** @type {boolean} */ quoted) => {
      const at = i;
      if (s[i] === '`') { backtick(); live = true; } else if (dollar(quoted)) live = true;
      text += s.slice(at, i);
    };
    while (i < s.length) {
      const c = s[i];
      if (/[ \t\n;&|<>()]/.test(c)) break; // what ends a word in a shell: no other kind of space does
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
        if (/[*?[]/.test(c) || (c === '{' && !/^\{(?:\}|[ \t\n;]|$)/.test(s.slice(i, i + 2)))) live = true;
        text += c; i++;
      }
    }
    const raw = s.slice(from, i);
    if (due.length && raw.includes('\n')) stop(); // where the heredoc's text starts then isn't sure
    return { text, raw, live: live && !/^(?:\[\[?|\]\]?)$/.test(raw) }; // a test's own brackets are no pattern
  }
  // Simple commands up to the closing parenthesis (or the end).
  /** @param {')'|null} closer */
  function list(closer) {
    /** @type {Word[]} */
    let words = [];
    /** @type {Word[]} */
    let out = [];
    // lead: only keywords so far, so the next word may be a command.
    let start = i, piped = false, lead = true;
    if (++nested > MAX_DEPTH) stop();
    const end = (/** @type {boolean} */ pipe, /** @type {boolean} */ newline = false) => {
      if (words.length || out.length) parts.push({ words, out, raw: s.slice(start, i), piped });
      else if (newline) return; // an empty line after a | goes on with the pipe
      words = []; out = []; piped = pipe; lead = true;
      if (pipe) pipes = true;
    };
    for (;;) {
      if (i - skipped > MAX_LINE) stop();
      while (s[i] === ' ' || s[i] === '\t' || (!due.length && s[i] === '\\' && s[i + 1] === '\n')) i += s[i] === '\\' ? 2 : 1;
      if (!words.length && !out.length) start = i;
      const c = s[i];
      if (c === undefined) { if (closer || due.length) stop(); end(false); return; }
      if (c === '#') { while (i < s.length && s[i] !== '\n') i++; continue; }
      if (c === '\n') {
        end(false, true); i++;
        if (due.length) { if (nested > 1) stop(); texts(); }
        continue;
      }
      if (c === ';') { if (s[i + 1] === ';') stop(); end(false); i++; continue; }
      if (c === ')') { if (closer !== ')') stop(); end(false); i++; nested--; return; }
      if (c === '(') {
        if (out.length || !lead || s[i + 1] === '(') stop(); // a function, an array, a pattern, a sum
        grouped = true; i++; list(')');
        continue;
      }
      if (c === '&' && s[i + 1] !== '>') { end(false); i += s[i + 1] === '&' ? 2 : 1; continue; }
      if (c === '|') { const or = s[i + 1] === '|'; end(!or); i += or || s[i + 1] === '&' ? 2 : 1; continue; }
      if (heredocs && words.length && nested === 1 && c === '<') {
        HEREDOC.lastIndex = i;
        const m = HEREDOC.exec(s);
        if (m) { due.push({ end: m[2] ?? m[3], tabs: !!m[1] }); i += m[0].length; continue; }
      }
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
      if (!w.raw) stop(); // each step reads something
      if (/^\d$/.test(w.raw) && /[<>]/.test(s[i] || '')) continue; // the 2 of 2>
      // zsh also ends a group at a } after a command's words ({ ls } always { rm x }), and runs what follows
      // a ]]; elsewhere these are arguments. Which of them it is isn't known here.
      const known = KEYWORDS.has(w.raw), last = words[words.length - 1]?.raw;
      if ((!lead && /^[{}]$/.test(w.raw)) || last === ']]' || (!known && lead && /^(?:\}|fi|done)$/.test(last || ''))) stop();
      if (known && lead) grouped = true;
      lead &&= known;
      words.push(w);
    }
  }
  try { list(null); } catch { return null; } // stop(), or an error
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
const STATE = new Set(['eval', '.', 'source', 'exec', 'alias', 'unalias', 'trap', 'hash', 'rehash', 'enable', 'disable', 'builtin', 'function', 'functions', 'coproc', 'case', 'select', 'read', 'declare', 'typeset', 'local', 'readonly', 'integer', 'float', 'unset', 'let', 'shopt', 'setopt', 'unsetopt', 'emulate', 'autoload', 'zmodload', 'mapfile', 'readarray', 'getopts', 'fc', 'bindkey', 'vared', 'zle', 'compdef', 'noglob', 'nocorrect', 'repeat', 'foreach', 'always', 'compgen', 'complete', 'bind', 'sched', 'zpty', 'zstyle', 'zargs', '-']);
const SHELL = /^(?:ba|z|da|k|mk|tc|c|fi|a)?sh$/;
const INTERPRETER = /^(?:python[\d.]*|node|deno|bun|perl|ruby|php|lua|osascript|g?awk|tclsh|expect)$/;
const INLINE = /^-[a-zA-Z]*[cepr]$|^--(?:eval|print)|^-$/;
// Programs whose arguments are a command to run, here or elsewhere.
const RUNS_ARGS = new Set(['ssh', 'su', 'doas', 'watch', 'parallel', 'script', 'tmux', 'screen', 'at', 'batch', 'crontab', 'setsid', 'stdbuf', 'caffeinate', 'ionice', 'chroot']);

// Built-ins that work out an argument as a sum in some shells, where a[$(…)] runs what is in it.
const NUMBERS = new Set(['[', '[[', 'test', 'printf', 'print', 'exit', 'return', 'shift', 'break', 'continue', 'logout']);
const NUMBER = /^"?(?:[-+]?\d+|\$[?#]|\$\{#\w+\})"?$/;
/** @param {string} name @param {Word[]} rest */
function worksOut(name, rest) {
  const plain = (/** @type {Word|undefined} */ w) => !w || NUMBER.test(w.raw);
  if (name === 'printf' || name === 'print') {
    if (/^-/.test(rest[0]?.text || '') && !/^-(?:-|[nrl]+)?$/.test(rest[0].text)) return true; // -v, -P, -z
    return name === 'printf' && (rest[0]?.live || /%[^%sbq]/.test(rest[0]?.text.replace(/%%/g, '') || '')) && !rest.slice(1).every(plain);
  }
  if (!/^(?:\[\[?|test)$/.test(name)) return !rest.every(plain);
  return rest.some((w, i) => /^-[vR]$/.test(w.text) || (/^-(?:eq|ne|lt|le|gt|ge)$/.test(w.text) && !(plain(rest[i - 1]) && plain(rest[i + 1]))));
}
// The variables a part sets, as written: NAME=value before a command, after export, or the ones of a for.
/** @param {Run} run @returns {Word[]} */
export function setBy({ sets, words, name }) {
  if (name !== 'for' && name !== 'export') return sets;
  const till = name === 'for' ? words.findIndex((w) => w.raw === 'in') : -1;
  return [...sets, ...words.slice(1, till < 0 ? undefined : till)];
}
// …and those whose value the shell works out or runs on its own, or finds folders and commands with.
const SPECIAL = /^(?:PS\d|R?PROMPT\d?|PROMPT_COMMAND|BASH_|BASHOPTS|SHELLOPTS|ENV|ZDOTDIR|HOME|PWD|OLDPWD|CDPATH|FPATH|MODULE_PATH|IFS|SHELL|LD_|DYLD_|GIT_|PAGER|MANPAGER|EDITOR|VISUAL|LESS|OPTIND|SECONDS|RANDOM|COLUMNS|LINES|HIST|SAVEHIST|SHLVL|FUNCNEST|TMOUT|[EU]*[UG]ID|NODE_OPTIONS|PYTHON|PERL|RUBYOPT)/i;
/** @param {Run} run */
export const setsSpecial = (run) => setBy(run).some((w) => !/^[A-Za-z_]\w*(?:\+?=|$)/.test(w.raw) || SPECIAL.test(w.raw));

// Could this part run text that isn't read here? A shell is fine only with a script file to run.
/** @param {Run} run */
export function runsText({ words, name }) {
  if (!words.length) return false;
  if (words[0].live || STATE.has(name)) return true;
  const rest = words.slice(1);
  if (NUMBERS.has(name) && worksOut(name, rest)) return true;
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
export function inlineCode({ words, name, wrapped }) {
  if (INTERPRETER.test(name) && (/awk$/.test(name) || words.length < 2)) return true;
  if (RUNS_ARGS.has(name) || (wrapped && words[0]?.live)) return true;
  // Also after a program that runs it (find -exec node -e …), and npm exec -c '…'.
  const at = words.findIndex((w) => { const n = path.basename(w.text); return INTERPRETER.test(n) || SHELL.test(n); });
  return (at >= 0 && words.slice(at + 1).some((w) => INLINE.test(w.text))) || (/^(?:npm|pnpm|yarn|bun)$/.test(name) && words.some((w) => /^(?:-c|--call)\b/.test(w.text)));
}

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
export function onlyShows(argv) {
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
  try { return plainEnds(line, kindOf, hostEnv); } catch { return false; }
}
/** @param {string} line @param {(id: string) => string|null} kindOf @param {RegExp} [hostEnv] */
function plainEnds(line, kindOf, hostEnv) {
  const parts = strictParts(line);
  if (!parts) return false;
  const readByIt = (/** @type {Word} */ w) => READ_BY_IT.test(w.raw) || !!hostEnv?.test(w.raw);
  // held: a variable names it. shown: a command that only shows text does. others: another program runs,
  // fed: from a pipe. unknown: an id not known here. moved: into a folder that can't be read.
  let held = false, shown = false, others = false, fed = false, unknown = false, moved = false;
  for (const part of parts) {
    const run = runOf(part), { sets, words, name, wrapped } = run;
    const named = NAMED.test(part.raw) || [...part.words, ...part.out].some((w) => NAMED.test(w.text));
    if (runsText(run) || setsSpecial(run) || setBy(run).some(readByIt)) return false;
    if (!name) { held ||= named; continue; }
    if (name === 'export' || name === 'for') {
      if (wrapped) return false;
      held ||= named;
    } else if (name === 'sutarta') {
      const verb = words[1];
      if (wrapped || !verb || verb.live || sets.some((w) => w.live)) return false;
      if (SAFE_VERBS.has(verb.text)) {
        // Recording ends a rule too when it takes its place.
        const i = words.findIndex((w) => /^--replaces(?:=|$)/.test(w.text)), ids = i < 0 ? null : words[i].text.includes('=') ? words[i] : words[i + 1];
        if (i < 0) continue;
        if (!ids || ids.live || words[i].live) return false;
        for (const x of ids.text.replace(/^--replaces=/, '').split(',').map((t) => t.trim())) {
          if (!ID.test(x) || kindOf(x) === 'block') return false;
          unknown ||= kindOf(x) === null;
        }
        continue;
      }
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

// Is every "end" or "move" in this line an awk program's own (its END { … })? Only when nothing in the line could
// run the sutarta command: awk is given its program written out, one that starts no other program, and sutarta
// is named only in what awk, or a command that just shows text, is given (a path).
/** @param {string} line */
export function onlyAwkEnd(line) {
  const parts = strictParts(line);
  if (!parts) return false;
  let others = false, fed = false;
  for (const part of parts) {
    const run = runOf(part), { words, name, wrapped } = run;
    if (setsSpecial(run) || setBy(run).some((w) => READ_BY_IT.test(w.raw) || NAMED.test(w.text))) return false;
    if (/^g?awk$/.test(name) && !wrapped) {
      const program = awkProgram(words);
      if (!program || NAMED.test(program.text)) return false;
      if (words.some((w) => w !== program && ENDS.test(w.text))) return false;
      continue;
    }
    if (ENDS.test(part.raw) || runsText(run) || inlineCode(run)) return false;
    if (!words.length || (!wrapped && onlyShows(words.map((w) => w.text)))) continue;
    if (NAMED.test(part.raw)) return false;
    others = true; fed ||= part.piped;
  }
  return !(others && (fed || parts.some((p) => p.out.length > 0)));
}
const ENDS = /\b(?:end|move)\b/i;
/** What awk is given to run, written out and starting no other program; else null. @param {Word[]} words */
function awkProgram(words) {
  let i = 1;
  while (/^-[Fv]/.test(words[i]?.text || '')) i += words[i].text.length === 2 ? 2 : 1;
  const program = words[i];
  return !program || program.live || /^-/.test(program.text) || /system|getline|@|(?<!\|)\|(?!\|)/.test(program.text) ? null : program;
}

// Do the lines of this command that a guard was about to refuse (hit) only read and print? Each has to stand by itself,
// outside every group, loop, quote and pipe of the lines around it, write no file, and set nothing but the variable of a
// loop of its own, which no other line uses. The rest of the command then runs as if these lines weren't there.
/** @param {string} command @param {(line: string) => boolean} hit @param {RegExp} [hostEnv] */
export function hitsOnlyRead(command, hit, hostEnv) {
  const whole = strictParts(command);
  // Nothing in all of it may change what a command is, or run text that isn't read here.
  if (!whole || whole.some((p) => { const run = runOf(p); return runsText(run) || setsSpecial(run) || setBy(run).some((w) => READ_BY_IT.test(w.raw) || hostEnv?.test(w.raw)); })) return false;
  const lines = command.split('\n');
  return lines.every((line, i) => {
    if (!hit(line)) return true;
    const above = lines.slice(0, i).join('\n'), below = lines.slice(i + 1).join('\n');
    const own = strictParts(line), before = strictParts(above), after = strictParts(below);
    if (!own || !before || !after || own.length + before.length + after.length !== whole.length || !closed(own) || !closed(before)) return false;
    if (/[|&\\]\s*$/.test(line) || /[|&\\]\s*$/.test(above)) return false; // it goes on in the next one
    return own.every((part) => {
      const run = runOf(part), { sets, words, name, wrapped } = run;
      if (wrapped || sets.length || part.out.length) return false;
      if (!words.length) return true; // done, fi
      if (name === 'cd' && lines.length > 1) return false; // the lines after it run there
      if (name === 'for') return setBy(run).every((w) => /^[A-Za-z_]\w*$/.test(w.raw) && !new RegExp(`(?<!\\s-)\\b${w.raw}\\b`).test(`${above}\n${below}`));
      if (/^g?awk$/.test(name)) { const program = awkProgram(words); return !!program && !/\bprintf?\b[^]*>/.test(program.text); } // print > file
      if (name === 'git') return /^(?:log|diff|show|status|blame|grep)$/.test(words[1]?.text || '') && onlyShows(words.map((w) => w.text));
      return !/^(?:export|sutarta|gh)$/.test(name) && onlyShows(words.map((w) => w.text));
    });
  });
}
// Is every loop, test and group that these lines open closed in them too?
/** @param {Part[]} parts */
function closed(parts) {
  /** @type {Record<string, number>} */
  const n = {};
  for (const { words } of parts) for (const w of words) {
    if (w.raw === 'for') n.for = (n.for || 0) + 1;
    if (!KEYWORDS.has(w.raw)) break;
    n[w.raw] = (n[w.raw] || 0) + 1;
  }
  const same = (/** @type {string} */ a, /** @type {string} */ b) => (n[a] || 0) === (n[b] || 0);
  return same('do', 'done') && same('if', 'fi') && same('{', '}') && (n.for || 0) + (n.while || 0) + (n.until || 0) === (n.do || 0);
}

// Commands that only print text, write it to a file or look at files, whatever that text is.
const WRITERS = new Set(['cat', 'tee', 'echo', 'printf', 'head', 'tail', 'wc', 'grep', 'ls', 'mkdir', 'chmod', 'cd', 'pwd', 'true', 'test', '[']);

// Does this line only write or print what is in its heredocs? Then a command named in that text doesn't
// run. Each part has to be one of the commands above: anything else (python3 /tmp/e.py, npm test, git
// commit with its hooks) could run the file just written, and so could one of these, if the file took its place.
/** @param {string} line */
export function onlyWritesText(line) {
  if (!/<<-?[ \t]*['"]/.test(line)) return false;
  return !!strictParts(line, 0, true)?.every((part) => {
    const run = runOf(part), { words, name, wrapped } = run;
    if (wrapped || runsText(run) || setsSpecial(run) || setBy(run).some((w) => READ_BY_IT.test(w.raw))) return false;
    if (words.length && (!WRITERS.has(name) || words[0].text !== name)) return false;
    return [...part.out, ...(name === 'tee' ? words.slice(1) : [])].every((w) => {
      const file = path.basename(w.text).toLowerCase(); // on macOS, LS is ls
      return !/[$`*?[{]/.test(file) && !WRITERS.has(file);
    });
  });
}
