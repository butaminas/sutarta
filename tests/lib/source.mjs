// What the plugin's code can reach, read from the source itself: its tokens (comments gone, strings
// whole), every import followed, and only what is listed here let through. A new way to a file, a program
// or a connection is a violation until someone adds it on purpose.
import path from 'node:path';

const KEYWORDS_BEFORE_REGEX = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

/** @returns {{ t: 'id'|'str'|'tpl'|'re'|'num'|'p', v: string }[]} */
export function tokens(src) {
  const out = [];
  const braces = []; // one per open "{": true where it is a template's "${"
  let i = src.startsWith('#!') ? src.indexOf('\n') : 0;
  const template = () => { // from inside a template, to its end or its next "${"
    let v = '';
    for (; i < src.length; i++) {
      if (src[i] === '\\') { v += src[++i]; continue; }
      if (src[i] === '`') { i++; break; }
      if (src[i] === '$' && src[i + 1] === '{') { i += 2; braces.push(true); break; }
      v += src[i];
    }
    out.push({ t: 'tpl', v });
  };
  const regexHere = () => { const last = out[out.length - 1]; return !last || (last.t === 'p' && !')]}'.includes(last.v)) || (last.t === 'id' && KEYWORDS_BEFORE_REGEX.has(last.v)); };
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) i++;
    else if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; }
    else if (c === '/' && src[i + 1] === '*') { const end = src.indexOf('*/', i + 2); i = end < 0 ? src.length : end + 2; }
    else if (c === '\'' || c === '"') {
      let v = '';
      for (i++; i < src.length && src[i] !== c; i++) v += src[i] === '\\' ? src[++i] : src[i];
      i++;
      out.push({ t: 'str', v });
    } else if (c === '`') { i++; template(); }
    else if (c === '/' && regexHere() && /^\/(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\[\n])+\//.test(src.slice(i))) {
      let cls = false, v = '';
      for (i++; i < src.length && (cls || src[i] !== '/'); i++) {
        if (src[i] === '\\') { v += src[i] + src[++i]; continue; }
        cls = cls ? src[i] !== ']' : src[i] === '[';
        v += src[i];
      }
      for (i++; /[a-z]/.test(src[i] || ''); i++);
      out.push({ t: 're', v });
    } else if (/[\p{L}_$]/u.test(c)) { const m = /^[\p{L}\p{N}_$]+/u.exec(src.slice(i)); i += m[0].length; out.push({ t: 'id', v: m[0] }); }
    else if (/\d/.test(c)) { const m = /^[\w.]+/.exec(src.slice(i)); i += m[0].length; out.push({ t: 'num', v: m[0] }); }
    else if (src.startsWith('...', i)) { i += 3; out.push({ t: 'p', v: '...' }); }
    else if (c === '?' && src[i + 1] === '.' && !/\d/.test(src[i + 2] || '')) { i += 2; out.push({ t: 'p', v: '.' }); }
    else if (c === '}' && braces.at(-1) === true) { braces.pop(); i++; template(); }
    else { if (c === '{') braces.push(false); else if (c === '}') braces.pop(); i++; out.push({ t: 'p', v: c }); }
  }
  return out;
}

const STORE = 'core/store.js', OUT = 'core/out.js', ENTRY = 'core/entry.cjs';
const PROGRAMS = [OUT, 'core/git.js', 'core/transports/git.js'];
// The built-ins the plugin may use. Anything else (promises, modules, workers, vm, a network) is refused.
const BUILTINS = new Set(['node:fs', 'node:path', 'node:os', 'node:crypto', 'node:url', 'node:child_process']);
const READS = new Set(['readFileSync', 'readdirSync', 'statSync', 'lstatSync', 'fstatSync', 'existsSync', 'realpathSync', 'readSync', 'closeSync', 'openSync', 'Dirent', 'Stats']);
const PROCESS = new Set(['env', 'argv', 'cwd', 'exit', 'exitCode', 'pid', 'platform', 'version', 'versions', 'execPath', 'stdin', 'stdout', 'stderr', 'hrtime']);
const GLOBALS = new Set(['eval', 'Function', 'fetch', 'WebSocket', 'XMLHttpRequest', 'EventSource', 'globalThis', 'global', 'module', 'console', 'Worker']);

/** @param {Record<string, string>} files name (from the plugin's root, with "/") → source @returns {string[]} */
export function violations(files) {
  const found = [];
  for (const [name, src] of Object.entries(files)) {
    const code = tokens(src);
    const no = (what) => found.push(`${name}: ${what}`);
    const is = (k, v) => code[k]?.v === v && code[k].t !== 'str';
    const own = (k) => !is(k - 1, '.'); // the name itself, not a property of something else
    const bound = new Set(); // names a child_process import brought in: called, never handed on
    const inImport = new Set();
    const specifier = (spec, form, at) => {
      if (spec.startsWith('.')) { const to = path.posix.join(path.posix.dirname(name), spec); if (!(to in files)) no(`imports ${spec}, which is not among the plugin's own code`); return; }
      if (name === ENTRY && spec === 'path' && form === 'require') return;
      if (!BUILTINS.has(spec)) return no(`uses ${spec}`);
      if (spec === 'node:child_process' && !PROGRAMS.includes(name)) no('starts programs');
      if (form !== 'import') return no(`reaches ${spec} by ${form}`);
      const clause = code.slice(at + 1, code.findIndex((x, k) => k > at && x.v === 'from' && x.t === 'id'));
      if (spec === 'node:fs' && !(clause.length === 1 && clause[0].v === 'fs')) no('imports fs another way than "import fs"');
      if (spec === 'node:child_process') {
        if (clause[0]?.v !== '{' || clause.some((x) => x.v === 'as')) no('imports child_process under another name');
        for (const x of clause) if (x.t === 'id') bound.add(x.v);
      }
    };
    for (let k = 0; k < code.length; k++) {
      const x = code[k];
      if (x.t !== 'id' || !own(k)) continue;
      if ((x.v === 'import' || x.v === 'require') && is(k + 1, '(')) {
        const form = x.v === 'import' ? 'import()' : 'require';
        if (code[k + 2]?.t === 'str' && is(k + 3, ')')) specifier(code[k + 2].v, form, k);
        else if (!(name === ENTRY && (is(k + 2, 'target') || (is(k + 2, 'path') && is(k + 4, 'join') && is(k + 6, '__dirname'))))) no(`loads a module worked out at run time (${x.v})`);
      } else if (x.v === 'require') no('uses require as a value');
      else if (x.v === 'import' || x.v === 'export') {
        if (is(k + 1, '.')) continue; // import.meta
        const reexport = x.v === 'export' && (is(k + 1, '{') || is(k + 1, '*'));
        if (x.v === 'export' && !reexport) continue;
        let j = k + 1;
        while (j < code.length && !(code[j].t === 'id' && code[j].v === 'from' && code[j + 1]?.t === 'str') && !is(j, ';') && code[j].t !== 'str') j++;
        const spec = code[j]?.t === 'str' ? code[j].v : code[j]?.v === 'from' ? code[j + 1].v : null;
        for (let n = k; n <= j; n++) if (x.v === 'import') inImport.add(n);
        if (spec !== null) specifier(spec, x.v === 'import' ? 'import' : 're-export', k);
      } else if (name === ENTRY && x.v === 'target' && is(k + 1, '=') && !(is(k + 2, 'path') && is(k + 4, 'join') && is(k + 6, '__dirname'))) no('loads a module from outside the plugin');
    }
    for (let k = 0; k < code.length; k++) {
      const x = code[k];
      if (x.t !== 'id' || !own(k) || inImport.has(k)) continue;
      const key = is(k + 1, ':') && (is(k - 1, '{') || is(k - 1, ',')); // an object's key, not a use
      if (key) continue;
      if (x.v === 'fs') {
        const method = is(k + 1, '.') ? code[k + 2]?.v : null;
        if (!method) no('hands fs on or takes it apart');
        else if (name !== STORE && !READS.has(method)) no(`uses fs.${method}`);
        else if (!READS.has(method) && !is(k + 3, '(')) no(`hands fs.${method} on`);
        else if (method === 'openSync' && name !== STORE && !readOnly(code, k + 3)) no('opens a file for more than reading');
      } else if (bound.has(x.v)) { if (!is(k + 1, '(')) no(`hands ${x.v} on`); }
      else if (x.v === 'process') {
        const member = is(k + 1, '.') ? code[k + 2]?.v : null;
        if (!member) no('hands process on or takes it apart');
        else if (!PROCESS.has(member)) no(`uses process.${member}`);
        else if ((member === 'stdout' || member === 'stderr') && name !== OUT && !(is(k + 3, '.') && is(k + 4, 'isTTY'))) no(`uses process.${member}`);
      } else if (GLOBALS.has(x.v)) no(`uses ${x.v}`);
    }
  }
  return found;
}
// Whether the call opening at code[at] ends with the mode 'r'.
function readOnly(code, at) {
  let depth = 0;
  for (let k = at; k < code.length; k++) {
    if (code[k].t === 'p' && '([{'.includes(code[k].v)) depth++;
    else if (code[k].t === 'p' && ')]}'.includes(code[k].v) && --depth === 0) return code[k - 1].t === 'str' && code[k - 1].v === 'r';
  }
  return false;
}
