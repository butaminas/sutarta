// @ts-check
// Just enough shell parsing to tell what a shell command runs: split into simple commands, strip
// leading VAR=value assignments and wrappers, and resolve package-manager scripts to their bodies.
import fs from 'node:fs';
import path from 'node:path';

/** @import { Command } from './types.js' */

// Split a command line into simple commands, keeping the operator that joined each to the previous.
/** @param {string} line */
export function splitCommands(line) {
  /** @type {{ text: string, op: string|null }[]} */
  const out = [];
  let cur = '';
  /** @type {string|null} */
  let quote = null;
  /** @type {string|null} */
  let op = null;
  const s = String(line);
  const push = (/** @type {string|null} */ nextOp) => { if (cur.trim()) out.push({ text: cur.trim(), op }); cur = ''; op = nextOp; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    // As the shell reads it: a backslash escapes only inside double quotes; single quotes end at the next one.
    if (quote) { cur += c; if (quote === '"' && c === '\\' && i + 1 < s.length) { cur += s[++i]; continue; } if (c === quote) quote = null; continue; }
    if (c === "'" || c === '"') { quote = c; cur += c; continue; }
    if (c === '\\' && i + 1 < s.length) { cur += c + s[++i]; continue; }
    const two = s.slice(i, i + 2);
    if (two === '&&' || two === '||') { push(two); i++; continue; }
    if (c === ';' || c === '\n') { push(';'); continue; }
    if (c === '|' && cur.endsWith('>')) { cur += c; continue; } // >| is a redirect, not a pipe
    if (c === '|') { push('|'); continue; }
    if (c === '&') { push('&'); continue; }
    if ((c === '(' || c === ')') && !cur.trim()) continue; // subshell parentheses
    if (c === ')' && (cur.match(/\(/g) || []).length <= (cur.match(/\)/g) || []).length) continue; // closes a subshell opened earlier
    cur += c;
  }
  push(null);
  return out;
}

// Shell words, with quotes removed.
/** @param {string} text @returns {string[]} */
export function words(text) {
  const out = [];
  let cur = '', has = false;
  /** @type {string|null} */
  let quote = null;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = null; else if (c === '\\' && quote === '"' && i + 1 < s.length) cur += s[++i]; else cur += c; continue; }
    if (c === "'" || c === '"') { quote = c; has = true; continue; }
    if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    if (/\s/.test(c)) { if (cur || has) out.push(cur); cur = ''; has = false; continue; }
    cur += c;
  }
  if (cur || has) out.push(cur);
  return out;
}

const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'nohup', 'time', 'nice', 'xargs', 'npx', 'pnpx', 'bunx', 'timeout']);
// A wrapper's options that take a value as the next word (sudo -u root, nice -n 5, env -u X, xargs -n 1).
/** @type {Record<string, RegExp>} */
const VALUE_OPTS = { sudo: /^-[ugCDhpRrT]$/, nice: /^-n$/, env: /^-[uCSP]$/, xargs: /^-[nILPdEsa]$/, timeout: /^-[sk]$/ };

// argv of a simple command without leading assignments and wrappers; env holds the assignments.
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '{', '!', 'time']);
const ENDS = new Set(['done', 'fi', '}', 'esac', 'then', 'do', 'else']);

/** @param {string} text */
export function simple(text) {
  let argv = words(text);
  /** @type {Record<string, string>} */
  const env = {};
  for (;;) {
    while (argv.length && KEYWORDS.has(argv[0])) argv = argv.slice(1);
    if (argv.length === 1 && ENDS.has(argv[0])) argv = [];
    if (argv.length && argv[argv.length - 1] === '}') argv = argv.slice(0, -1);
    while (argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[0])) {
      const [k, v] = argv[0].split(/=(.*)/s); env[k] = v; argv = argv.slice(1);
    }
    if (argv.length && WRAPPERS.has(argv[0])) {
      const w = argv[0];
      argv = argv.slice(1);
      while (argv.length && /^-/.test(argv[0])) { const o = argv[0]; argv = argv.slice(1); if (VALUE_OPTS[w] && VALUE_OPTS[w].test(o)) argv = argv.slice(1); }
      if (w === 'timeout') argv = argv.slice(1); // its duration
      continue;
    }
    break;
  }
  return { argv, env };
}

/** @param {string} program */
export const isShell = (program) => /^(ba|z|da|k)?sh$/.test(path.basename(program));

// Every simple command a line runs, including the inside of `sh -c "..."` / `bash -c '...'`.
/** @param {string} line @param {number} [depth] @returns {Command[]} */
export function commands(line, depth = 0) {
  const out = [];
  for (const seg of splitCommands(line)) {
    const { argv, env } = simple(seg.text);
    if (!argv.length) continue;
    const base = path.basename(argv[0]);
    if (depth < 3 && base === 'eval' && argv.length > 1) { out.push(...commands(argv.slice(1).join(' '), depth + 1)); continue; }
    if (depth < 3 && isShell(base)) {
      const i = argv.findIndex((x, k) => k > 0 && /^-[A-Za-z]*c[A-Za-z]*$/.test(x)); // -c, -lc, -ec
      if (i >= 0 && argv[i + 1]) { out.push(...commands(argv[i + 1], depth + 1)); continue; }
    }
    out.push({ argv, env, text: seg.text, op: seg.op });
  }
  return out;
}

/** Where a $( that starts before `i` ends. @param {string} text @param {number} i */
function closing(text, i) {
  let deep = 1, quote = '';
  for (; i < text.length; i++) {
    const c = text[i];
    if (c === '\\' && quote !== "'") i++;
    else if (quote) quote = c === quote ? '' : quote;
    else if (c === "'" || c === '"') quote = c;
    else if (c === '(') deep++;
    else if (c === ')' && !--deep) break;
  }
  return i;
}
/**
 * The commands in $(…) and in backticks, which the shell runs also inside double quotes: not in single ones, and not
 * after a backslash. quotes: false for the text of a heredoc, where a quote is a character.
 * @param {string} text @param {boolean} [quotes] @returns {string[]}
 */
export function substitutions(text, quotes = true) {
  const out = [];
  let quote = '';
  for (let i = 0; i < text.length; i++) {
    const c = text[i], from = i + 1;
    if (quote === "'") { if (c === "'") quote = ''; } else if (c === '\\') i++;
    else if (quotes && (c === '"' || (c === "'" && !quote))) quote = quote ? '' : c;
    else if (c === '`') { for (i++; i < text.length && text[i] !== '`'; i++) if (text[i] === '\\') i++; out.push(text.slice(from, i).replace(/\\([`$\\])/g, '$1')); }
    else if (c === '$' && text[from] === '(') { i = closing(text, from + 1); out.push(text.slice(from + 1, i)); }
  }
  return out.flatMap((inner) => [inner, ...substitutions(inner)]);
}
/**
 * What each character stands in: '' the line itself, a quote, or what ends the $(…), ${…}, (…) or `…` around it; and
 * where its comments are. A $(…) in quotes has quotes of its own.
 * @param {string} text
 */
function places(text) {
  /** @type {string[]} */
  const at = [], stack = [''];
  /** @type {[number, number][]} */
  const comments = [];
  let escaped = -1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i], top = stack[stack.length - 1];
    at[i] = top;
    if (top === "'") { if (c === "'") stack.pop(); } else if (c === '\\') { at[++i] = top; escaped = i; }
    else if (top === "$'") { if (c === "'") stack.pop(); } else if (c === '`' || c === '"') { if (top === c) stack.pop(); else stack.push(c); }
    else if (c === '$' && /[({]/.test(text[i + 1] || '')) { at[++i] = top; stack.push(text[i] === '(' ? ')' : '}'); }
    else if (c === top) stack.pop();
    else if (top === '"' || (top === '}' && stack[stack.length - 2] === '"')) continue;
    else if (c === "'") stack.push(text[i - 1] === '$' ? "$'" : c);
    else if (top === '}') continue;
    else if (c === '(') stack.push(')');
    else if (c === '#' && (!i || (escaped !== i - 1 && /[\s;&|()]/.test(text[i - 1])))) {
      const from = i;
      while (i + 1 < text.length && text[i + 1] !== '\n' && !(top === '`' && text[i + 1] === top)) at[++i] = top;
      comments.push([from, i + 1]);
    }
  }
  return { at, comments };
}
/** Is what follows this text in quotes, so that a << there starts no heredoc? The text of the heredocs before it has quotes that are none. @param {string} before */
export function inQuotes(before) {
  const text = before.replace(/^(.*<<-?[ \t]*(['"]?)([\w.-]+)\2.*\n)(?:.*\n)*?[ \t]*\3$/gm, '$1');
  return /['"}]/.test(places(`${text}<`).at[text.length]);
}
/**
 * A line as it may be read, for a guard that asks when any of these shows what it looks for: which quote, # or << counts
 * can't always be told without a shell. As it is, its comments apart from the commands in front of them; without comments,
 * also those in ( … ) and $( … ); and without what a pattern takes for one. Each also without the text of its heredocs.
 * @param {string} line
 */
export function readings(line) {
  const without = line.replace(/^((.*)<<-?[ \t]*(['"]?)([\w.-]+)\3.*\n)(?:.*\n)*?[ \t]*\4(?=\n|$)/gm, (all, first, before, _q, _end, at) => (inQuotes(line.slice(0, at) + before) ? all : first));
  return [...new Set([line, without].flatMap((l) => {
    const { comments } = places(l), put = (/** @type {(text: string) => string} */ as) => comments.reduceRight((all, [from, to]) => all.slice(0, from) + as(all.slice(from, to)) + all.slice(to), l);
    return [put((text) => `\n: ${text.slice(1)}`), put(() => ''), l.replace(/'[^']*'|"(?:\\[\s\S]|[^"\\])*"|\\[\s\S]|(^|[\s;&|()])#.*/g, (m, before) => before ?? m)];
  }))];
}

// A command line as the list of its words and operators, to tell whether two lines are the same command. Only blanks
// and quotes that change nothing are set aside: `git push "origin main"` has one word after push, a `VAR=x`, a `!` or
// a `|| true` stays, and a word whose quotes keep the shell from reading it ('$X', "A=1") is not the word without them.
// So is it with an operator that touches its neighbour where a blank would change it: `&>`, `>&`, `$(`.
/** @param {unknown} line */
export function spelled(line) {
  const raw = [...String(line ?? '').trim().matchAll(/(?:\\[\s\S]|"(?:\\[\s\S]|[^"\\])*"|'[^']*'|[^\s;&|()\\'"]|['"\\])+|[;&|()]+|\n/g)];
  return JSON.stringify(raw.flatMap(({ 0: w, index }, i) => {
    const before = i ? raw[i - 1] : null;
    const joined = before && before.index + before[0].length === index && (/^[(<>]/.test(w) || /[)<>]$/.test(before[0])) ? [['joined']] : [];
    if (!/['"\\]/.test(w)) return [...joined, w];
    const text = words(w)[0] ?? '';
    if (/^[\w@%+:,./-]+$/.test(text) && !KEYWORDS.has(text)) return [...joined, text];
    return [...joined, /^(?:'[^']*'|"[^"\\$`!]*")$/.test(w) ? ['quoted', text] : ['as written', w]];
  }));
}

const PMS = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const PM_BUILTINS = new Set(['install', 'i', 'ci', 'add', 'remove', 'rm', 'uninstall', 'update', 'up', 'exec', 'x', 'dlx', 'init', 'create', 'publish', 'pack', 'link', 'audit', 'outdated', 'list', 'ls', 'why', 'config', 'set', 'get', 'pkg', 'version', 'view', 'info', 'login', 'logout', 'cache', 'help', 'prune', 'dedupe', 'rebuild', 'fund', 'doctor', 'whoami', 'search', 'outdated']);

// The package.json script a command runs, or null: `npm run x`, `npm test`, `yarn x`, `pnpm x`.
/** @param {string[]} argv */
export function scriptName(argv) {
  if (!argv.length || !PMS.has(path.basename(argv[0]))) return null;
  const lead = argv.slice(1).findIndex((x) => !x.startsWith('-')); // the options before the first word
  const rest = argv.slice(1).filter((a, i) => !(a.startsWith('-') && i < lead));
  const first = rest.find((a) => !a.startsWith('-'));
  if (!first) return null;
  if (first === 'run' || first === 'run-script') {
    const name = rest.slice(rest.indexOf(first) + 1).find((x) => !x.startsWith('-'));
    return name || null;
  }
  if (['test', 't', 'start', 'stop', 'restart'].includes(first)) return first === 't' ? 'test' : first;
  if (path.basename(argv[0]) !== 'npm' && !PM_BUILTINS.has(first)) return first;
  return null;
}

/** @param {string} root @returns {Record<string, unknown>} */
export function packageScripts(root) {
  try { return JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).scripts || {}; } catch { return {}; }
}

// The commands a line runs, with package scripts expanded to their bodies (one level per script,
// up to a few levels), each tagged with the script it came from.
/** @param {string} line @param {string|null} [root] @param {number} [depth] @returns {Command[]} */
export function expand(line, root, depth = 0) {
  const scripts = root ? packageScripts(root) : {};
  const out = [];
  for (const c of commands(line)) {
    out.push(c);
    const name = scriptName(c.argv);
    if (name && depth < 4 && typeof scripts[name] === 'string') {
      for (const inner of expand(scripts[name], root, depth + 1)) out.push({ ...inner, viaScript: inner.viaScript || name });
    }
  }
  return out;
}

// A normalised form for comparing two runs of "the same" command: no assignments, single spaces.
/** @param {string} line */
export function normalise(line) {
  return commands(line).map((c) => c.argv.join(' ')).join(' && ');
}
