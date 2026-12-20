// @ts-check
// Just enough shell parsing to tell what a shell command runs: split into simple commands, strip
// leading VAR=value assignments and wrappers, and resolve package-manager scripts to their bodies.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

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
    if (c === '&' && /[<>]$/.test(cur)) { cur += c; continue; } // 2>&1
    if (c === '&' && s[i + 1] === '>') continue; // &>file
    if (c === '&') { push('&'); continue; }
    if ((c === '(' || c === ')') && !cur.trim()) continue; // subshell parentheses
    if (c === ')' && (cur.match(/\(/g) || []).length <= (cur.match(/\)/g) || []).length) continue; // closes a subshell opened earlier
    cur += c;
  }
  push(null);
  return out;
}

// One lexer for command matching and guard decisions. Keep the words before
// stripping assignments and wrappers, and distinguish operators from quoted
// text. Never evaluate expansions to guess their output.
/** @param {string} text */
export function scanWords(text) {
  /** @type {string[]} */
  const tokens = [];
  /** @type {string[]} */
  const argv = [];
  /** @type {{ op: string, target: string, body?: string, fd?: string }[]} */
  const redirects = [];
  let cur = '', quote = '', has = false, literal = true;
  let dynamic = false, substitution = false, incomplete = false, pending = false;
  // A literal invocation has a bare program and subcommand, with no shell
  // operators, expansions or continuations. Quoted argument text is data.
  let bareHead = true, plain = !/[$\r\n]/.test(text);
  const push = () => {
    if (!has) return;
    if (tokens.length < 2 && !literal) bareHead = false;
    tokens.push(cur);
    if (pending) redirects[redirects.length - 1].target = cur;
    else argv.push(cur);
    pending = has = false;
    literal = true;
    cur = '';
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i], next = text[i + 1];
    if (quote && c === quote) { quote = ''; continue; }
    if (quote === "'") { cur += c; continue; }
    if (c === '\\') {
      if (!next) { incomplete = true; break; }
      if (quote ? !/["\\]/.test(next) : /[;&|<>()]/.test(next)) plain = false;
      // In double quotes a backslash before an ordinary letter is literal.
      if (quote && !/["$\\`\n]/.test(next)) { cur += c; continue; }
      i++;
      if (next !== '\n') { cur += next; has = true; literal = false; }
      continue;
    }
    if (!quote && (c === "'" || c === '"')) { quote = c; has = true; literal = false; continue; }
    if (!quote && /[ \t\n]/.test(c)) { push(); continue; }
    if (c === '`' || (!quote && !/[a-zA-Z0-9_.,:/@%=+-]/.test(c))) plain = false;
    if (c === '$' || c === '`' || (!quote && /[*?\[{}()]/.test(c))) dynamic = true;
    if (c === '`' || (next === '(' && (c === '$' || (!quote && /[<>]/.test(c))))) substitution = true;
    if (!quote && (c === '>' || c === '<') && next !== '(') {
      // A file descriptor adjoining the operator isn't an argument.
      let fd = '';
      if (literal && /^\d+$/.test(cur)) { fd = cur; has = false; cur = ''; }
      push();
      if (pending) incomplete = true;
      const op = text.slice(i).match(/^(?:<<<|<<-?|>>|>\||[<>]&|<>|[<>])/)?.[0] || c;
      tokens.push(op);
      // `1>` is `>` and `0<` is `<`: only another descriptor is kept.
      redirects.push({ op, target: '', ...(fd && fd !== (op.startsWith('>') ? '1' : '0') ? { fd } : {}) });
      pending = true;
      i += op.length - 1;
      continue;
    }
    has = true;
    cur += c;
  }
  push();
  incomplete ||= !!quote || pending;
  return { tokens, argv, redirects, dynamic, substitution, incomplete, literalInvocation: plain && bareHead && !incomplete };
}

/** @param {string} text */
export function words(text) { return scanWords(text).tokens; }

const WRAPPERS = new Set(['sudo', 'env', 'command', 'exec', 'nohup', 'time', 'nice', 'xargs', 'npx', 'pnpx', 'bunx', 'timeout']);
// A wrapper's options that take a value as the next word (sudo -u root, nice -n 5, env -u X, xargs -n 1).
/** @type {Record<string, RegExp>} */
const VALUE_OPTS = { sudo: /^-[ugCDhpRrT]$/, nice: /^-n$/, env: /^-[uCSP]$/, xargs: /^-[nILPdEsa]$/, timeout: /^-[sk]$/ };

// argv of a simple command without leading assignments and wrappers; env holds the assignments.
const KEYWORDS = new Set(['do', 'then', 'else', 'elif', 'if', 'while', 'until', '{', '!', 'time']);
const ENDS = new Set(['done', 'fi', '}', 'esac', 'then', 'do', 'else']);

/** @param {string} text */
export function simple(text) {
  const parsed = scanWords(text);
  const wrappers = [];
  let argv = parsed.argv;
  /** @type {Record<string, string>} */
  const env = {};
  for (;;) {
    while (argv.length && KEYWORDS.has(argv[0])) argv = argv.slice(1);
    if (argv.length === 1 && ENDS.has(argv[0])) argv = [];
    if (argv.length && argv[argv.length - 1] === '}') argv = argv.slice(0, -1);
    while (argv.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(argv[0])) {
      const [k, v] = argv[0].split(/=(.*)/s); env[k] = v; argv = argv.slice(1);
    }
    if (argv.length && WRAPPERS.has(path.basename(argv[0]))) {
      const w = path.basename(argv[0]);
      wrappers.push(w);
      argv = argv.slice(1);
      while (argv.length && /^-/.test(argv[0])) { const o = argv[0]; argv = argv.slice(1); if (VALUE_OPTS[w] && VALUE_OPTS[w].test(o)) argv = argv.slice(1); }
      if (w === 'timeout') argv = argv.slice(1); // its duration
      continue;
    }
    break;
  }
  return { ...parsed, argv, env, wrappers };
}

// Separate executable substitutions from data before splitting a shell line.
// Here-documents start after the entire header line. Quoting the delimiter
// suppresses expansion, while a shell reading the document still runs it.
/** @param {string} source */
function shellSource(source) {
  /** @type {string[]} */
  const nested = [];
  /** @type {string[]} */
  const bodies = [];
  let i = 0, incomplete = false;
  /** @param {string} end @param {number} depth @param {number} [until] @returns {string} */
  function read(end, depth, until = source.length) {
    const body = until < source.length;
    let text = '', quote = '', level = 0;
    const docs = [];
    while (i < until) {
      const c = source[i++], next = source[i];
      if (!quote && c === end && !level) return text;
      if (c === '\\' && quote !== "'") { text += c + (source[i++] || ''); continue; }
      if (!body && (c === '"' || c === "'")) {
        if (!quote) quote = c; else if (quote === c) quote = '';
        text += c;
        continue;
      }
      if (quote !== "'" && (c === '`' || (next === '(' && (c === '$' || (!body && !quote && /[<>]/.test(c)))))) {
        if (depth >= 12) { incomplete = true; return text + c + source.slice(i); }
        if (c !== '`') i++;
        nested.push(read(c === '`' ? '`' : ')', depth + 1));
        text += '$SUB';
        continue;
      }
      if (!quote && !body) {
        if (c === '(') level++;
        if (c === ')' && level) level--;
        if (c === '<' && next === '<' && source[i + 1] !== '<' && source[i - 2] !== '<') {
          const m = /^<(-?)[ \t]*((?:'[^'\n]*'|"[^"\n]*"|\\.|[^\s;|&<>()'"\\])+)/.exec(source.slice(i));
          if (m) {
            docs.push({ tag: words(m[2])[0], strip: !!m[1], expand: !/['"\\]/.test(m[2]) });
            text += c + m[0];
            i += m[0].length;
            continue;
          }
        }
        if (c === '\n' && docs.length) {
          for (const doc of docs) {
            const start = i;
            for (;;) {
              const stop = source.indexOf('\n', i);
              const row = source.slice(i, stop < 0 ? undefined : stop);
              const closed = (doc.strip ? row.replace(/^\t+/, '') : row) === doc.tag;
              if (closed || stop < 0) {
                if (!closed) incomplete = true;
                const value = source.slice(start, closed ? i : undefined);
                bodies.push(value);
                if (doc.expand && depth < 12) {
                  const before = i;
                  i = start;
                  // Only substitutions in an expanding document are commands.
                  read('', depth + 1, before);
                  i = before;
                }
                i = stop < 0 ? source.length : stop + 1;
                break;
              }
              i = stop + 1;
            }
          }
          docs.length = 0;
        }
      }
      text += c;
    }
    if (end || docs.length) incomplete = true;
    return text;
  }
  const text = read('', 0);
  return { text, bodies, nested, incomplete };
}

// Every simple command a line runs, including the inside of `sh -c "..."` / `bash -c '...'`.
/** @typedef {ReturnType<typeof simple>} Parsed */
/** @param {string} line @param {number} [depth] @param {Parsed[]} [all] @returns {Command[]} */
export function commands(line, depth = 0, all) {
  const out = [];
  const source = /<<|\$\(|[<>]\(|`/.test(line) ? shellSource(line) : null;
  if (source && depth < 6) for (const inner of source.nested) out.push(...commands(inner, depth + 1, all));
  let body = 0;
  let previous;
  for (const seg of splitCommands(source?.text ?? line)) {
    const parsed = simple(seg.text);
    if (source?.incomplete) parsed.incomplete = true;
    if (source?.nested.length) parsed.substitution = true;
    all?.push(parsed);
    const { argv, env } = parsed;
    if (!argv.length && !parsed.redirects.length) continue;
    if (!argv.length) argv.push(':'); // a redirection alone still writes
    const base = path.basename(argv[0]);
    const shell = /^(ba|z|da|k)?sh$/.test(base);
    if (depth < 6) {
      for (const redirect of parsed.redirects) {
        const { op, target } = redirect;
        if (!op.startsWith('<<')) continue;
        const input = op === '<<<' ? target : source?.bodies[body++];
        if (!input) continue;
        if (op !== '<<<') redirect.body = input;
        if (shell) out.push(...commands(input, depth + 1, all));
        else if (/^(?:python[\d.]*|perl|ruby|node)$/.test(base)) parsed.tokens.push(input);
      }
      if (shell && seg.op === '|' && previous && /^(?:echo|printf)$/.test(previous[0])) {
        const first = previous[0] === 'printf' && previous[1]?.includes('%') ? 2 : 1;
        out.push(...commands(previous.slice(first).join(' '), depth + 1, all));
      }
      if (base === 'git' && argv[1] === 'submodule' && argv[2] === 'foreach') {
        out.push(...commands(argv.slice(3).filter((w) => !w.startsWith('-')).join(' '), depth + 1, all));
      }
      if (base === 'script') {
        const at = argv.findIndex((w) => w === '-c' || w === '--command');
        if (at >= 0 && argv[at + 1]) out.push(...commands(argv[at + 1], depth + 1, all));
      }
    }
    previous = argv;
    if (all && depth >= 6 && (shell || base === 'eval')) parsed.incomplete = true;
    if (depth < 6 && base === 'eval' && argv.length > 1) { out.push(...commands(argv.slice(1).join(' '), depth + 1, all)); continue; }
    if (depth < 6 && shell) {
      const i = argv.findIndex((x, k) => k > 0 && /^-[A-Za-z]*c[A-Za-z]*$/.test(x)); // -c, -lc, -ec
      if (i >= 0 && argv[i + 1]) { out.push(...commands(argv[i + 1], depth + 1, all)); continue; }
    }
    out.push({ argv, env, text: seg.text, op: seg.op, tokens: parsed.tokens, redirects: parsed.redirects, wrappers: parsed.wrappers });
  }
  return out;
}

// Include assignment-only segments and outer shells as well as executed
// commands. A guard may need to see a redirect or assignment on the wrapper.
/** @param {string} line */
export function shellView(line) {
  /** @type {Parsed[]} */
  const parts = [];
  commands(line, 0, parts);
  const text = parts.map((p) => p.tokens.join(' ')).join(' ; ');
  return { parts, text };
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
  return expandCommands(commands(line), root, depth);
}
// The same for commands already parsed: written out and read again, a quoted operand would come apart.
/** @param {Command[]} list @param {string|null} [root] @param {number} [depth] @returns {Command[]} */
export function expandCommands(list, root, depth = 0) {
  const scripts = root ? packageScripts(root) : {};
  const out = [];
  for (const c of list) {
    out.push(c);
    const name = scriptName(c.argv);
    if (name && depth < 4 && typeof scripts[name] === 'string') {
      for (const inner of expand(scripts[name], root, depth + 1)) out.push({ ...inner, viaScript: inner.viaScript || name });
    }
  }
  return out;
}

// The words a command is matched by: its argv, and what its redirections read and write
// (`node < lint.js` is not `node < format.js`). All of them: a rule on `make > /dev/null` names what
// it names. For a command that ran, the forms without what changes nothing count too.
// discards: false leaves out duplicated descriptors and /dev/null. writes: false leaves out what it
// writes to (`npm test > log` still runs the tests); 'stdout' keeps the output's and leaves out other
// descriptors' (`gen > schema.json 2> log` still writes the schema).
/** @typedef {{ writes?: boolean|'stdout', discards?: boolean }} Words */
/** @param {Command} c @param {Words} [opts] @returns {string[]} */
export function matched(c, opts) {
  return [...c.argv, ...redirected(c, opts).flat()];
}
// Each redirection as the pair it is matched by: the operator with its descriptor, and the operand.
/** @param {Command} c @param {Words} [opts] @returns {[string, string][]} */
export function redirected(c, { writes = true, discards = true } = {}) {
  return (c.redirects || []).flatMap(({ op, target, body, fd = '' }) => {
    if (!discards && ((op.endsWith('&') && /^[0-9-]+$/.test(target)) || target === '/dev/null')) return [];
    if (op.startsWith('>') && (writes === false || (writes === 'stdout' && fd))) return [];
    if (op.startsWith('<<') && op !== '<<<') return [/** @type {[string, string]} */ ([`${fd}<<`, body === undefined ? target : `h:${createHash('sha256').update(body).digest('hex').slice(0, 12)}`])];
    return [/** @type {[string, string]} */ ([fd + (op === '>|' ? '>' : op), target])];
  });
}

// A normalised form for comparing two runs of "the same" command: no assignments, single spaces.
/** @param {string} line */
export function normalise(line) {
  return commands(line).map((c) => matched(c).join(' ')).join(' && ');
}
