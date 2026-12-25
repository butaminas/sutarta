// @ts-check
// A small glob matcher (no dependencies; the built-in glob helpers print warnings on Node 22).
// Supports **, *, ?, [abc], {a,b}. Paths are relative, with forward slashes.
// Nuxt, Next and SvelteKit name files and folders pages/[id].vue, app/[slug] and [[...rest]]. So [id] is read both ways,
// as that name and as one of these letters; and where a file or folder of that name is there, only as the name.
import fs from 'node:fs';
import path from 'node:path';
import { foldsCase, foldsForm, meets, spellingAt } from './disk.js';

/** @import { Spelling } from './disk.js' */

/** A glob as a RegExp; ok: it compiled. @typedef {RegExp & { ok: boolean }} GlobRegExp */
/** @type {Map<string, GlobRegExp>} */
const cache = new Map();

// A letter as a disk that ignores case finds it. ı is a letter of its own.
/** @param {string} c */
function anyCaseOf(c) {
  if (c === 'ı') return c;
  const all = new Set([c, c.toLowerCase(), c.toUpperCase(), c.toLowerCase().toUpperCase(), c.toUpperCase().toLowerCase()]);
  if (all.has('σ')) all.add('ς');
  if (all.has('ß')) all.add('ẞ');
  return all.size > 1 ? `(?:${[...all].join('|')})` : null;
}
/** A glob's text changed but for its [...]: what is in there is about the letters as they are written. @param {string} glob @param {Spelling} as */
export const butClasses = (glob, as) => glob.split(/(\[[^\]]*\])/).map((x, i) => (i % 2 ? x : as(x))).join('');

// A [ that is only that character.
const BRACKET = '[[]';
/** @param {string} letters what stands in [...] */
const classOf = (letters) => { const x = `[${letters.replace(/^!/, '^').replace(/\\/g, '\\\\')}]`; try { return new RegExp(x) && x; } catch { return null; } }; // [user-id]: r-i is no range
/** The glob with each part that names a file or folder which is there read as that name only. @param {string} glob @param {string} root */
export function asNamed(glob, root) {
  if (!glob.includes('[')) return glob;
  const parts = glob.split('/'), out = [...parts];
  for (let i = 0; i < parts.length && !/[*?{]/.test(parts[i]); i++) {
    if (!parts[i].includes('[') || parts[i].includes(BRACKET)) continue;
    if (!fs.existsSync(path.join(root, ...parts.slice(0, i + 1)))) break;
    out[i] = parts[i].replaceAll('[', BRACKET);
  }
  return out.join('/');
}
/** Every way to read the glob, for a program that knows [...] only as one of these letters (git). @param {string} glob @param {string} root @returns {string[]} */
export function readings(glob, root) {
  const own = asNamed(glob, root), at = /\[(?!\[\])([^\]]+)\]/.exec(own.replaceAll(BRACKET, '\0\0\0'));
  if (!at) return [own];
  const names = own.split(BRACKET).map((x) => x.replaceAll('[', BRACKET)).join(BRACKET);
  return classOf(at[1]) ? [own, names] : [names];
}

/** @param {string} glob @param {boolean} [anyCase] its letters in any case, but for those in [...] @returns {GlobRegExp} */
export function globToRegExp(glob, anyCase = false) {
  const id = anyCase ? `i:${glob}` : `:${glob}`, hit = cache.get(id);
  if (hit) return hit;
  let re = '', i = 0, depth = 0, open = false; // open: it ends in * or ?, so it names no folder
  const char = (/** @type {string} */ c) => (anyCase && anyCaseOf(c)) || c.replace(/[.+^${}()|[\]\\*?]/g, '\\$&');
  let g = glob.replace(/^\.\//, '');
  let tail = '';
  if (/\/\*\*$/.test(g)) { g = g.slice(0, -3); tail = '(?:/.*)?'; } // "dir/**" also matches "dir"
  while (i < g.length) {
    const c = g[i];
    open = c === '*' || c === '?';
    if (c === '*') {
      if (g[i + 1] === '*') {
        const atStart = i === 0 || g[i - 1] === '/';
        const atEnd = i + 2 === g.length || g[i + 2] === '/';
        if (atStart && atEnd) { re += g[i + 2] === '/' ? '(?:.*/)?' : '.*'; i += g[i + 2] === '/' ? 3 : 2; continue; }
        re += '.*'; i += 2; continue;
      }
      re += '[^/]*'; i++; continue;
    }
    if (c === '?') { re += '[^/]'; i++; continue; }
    if (c === '[') {
      const end = g.indexOf(']', i + 1);
      if (end > i) {
        const letters = g.slice(i + 1, end), one = classOf(letters), name = [...`[${letters}]`].map(char).join('');
        re += letters === '[' ? '\\[' : one ? `(?:${one}|${name})` : name;
        i = end + 1; continue;
      }
    }
    if (c === '{') { re += '(?:'; depth++; i++; continue; }
    if (c === '}' && depth) { re += ')'; depth--; i++; continue; }
    if (c === ',' && depth) { re += '|'; i++; continue; }
    re += char(c);
    i++;
  }
  re += ')'.repeat(depth); // an unclosed {
  // A pattern naming a folder ("server/api" or "server/api/") covers everything under it.
  let rx;
  try { rx = new RegExp('^' + re + (tail || (open ? '' : '(?:/.*)?')) + '$'); } catch { rx = /(?!)/; } // a glob that can't compile matches nothing
  const out = Object.assign(rx, { ok: rx.source !== '(?!)' });
  cache.set(id, out);
  return out;
}

/** @param {string} p */
const plain = (p) => String(p).replace(/\\/g, '/').replace(/^\.\//, '');
// root: the folder both are relative to; the disk there says whether two spellings are one file.
/** @param {string} glob @param {string} relPath @param {string} root */
export function matches(glob, relPath, root) {
  const p = plain(relPath), at = path.join(root, p);
  let g = glob.replace(/\/+$/, '');
  if (!g.includes('[')) return meets(at, g, p, (a, b) => globToRegExp(a).test(b));
  if (!globToRegExp(g.normalize('NFC'), true).test(p.normalize('NFC'))) return false; // no reading of it meets this path
  g = asNamed(g.replace(/^\.\//, ''), root);
  // comp/[A-Z]*.tsx is about Index.tsx and not index.tsx on every disk: only what is around the [...] is read loosely.
  const fits = (/** @type {boolean} */ cases, /** @type {boolean} */ forms) => globToRegExp(forms ? g.normalize('NFC') : g, cases).test(forms ? p.normalize('NFC') : p);
  if (fits(false, false)) return true;
  if (!fits(true, true)) return false;
  const as = spellingAt(at);
  return fits(foldsCase(as), foldsForm(as));
}

/** @param {string[]|null|undefined} globs @param {string} relPath @param {string} root */
export function matchesAny(globs, relPath, root) {
  return (globs || []).some((g) => matches(g, relPath, root));
}

/** Does the glob cover this path, or something in this folder? @param {string} glob @param {string} relPath @param {string} root */
export function reaches(glob, relPath, root) {
  return matches(glob, relPath, root) || meets(path.join(root, relPath), glob, relPath, (g, x) => expandBraces(g).some((one) => one.replace(/\/\*\*$/, '').startsWith(`${x}/`)));
}

// Split a comma-separated list of globs, keeping commas inside {a,b} together.
/** @param {string} text */
export function splitGlobs(text) {
  const out = []; let cur = '', depth = 0;
  for (const c of String(text)) {
    if (c === '{') depth++;
    if (c === '}' && depth) depth--;
    if (c === ',' && !depth) { out.push(cur); cur = ''; continue; }
    cur += c;
  }
  out.push(cur);
  return out.map((x) => x.trim().replace(/^\.\//, '')).filter(Boolean);
}

// A glob I can read as the person meant it: braces and brackets balanced, and it compiles.
/** @param {string} g */
export const validGlob = (g) => (g.match(/{/g) || []).length === (g.match(/}/g) || []).length && (g.match(/\[/g) || []).length === (g.match(/]/g) || []).length && globToRegExp(g.replace(/\/+$/, '')).ok;

// {a,b} expanded into plain globs (nested braces too), for git pathspecs and prefix tests.
/** @param {string} glob @returns {string[]} */
export function expandBraces(glob) {
  const m = String(glob).match(/^(.*?)\{([^{}]*)\}(.*)$/);
  if (!m) return [glob];
  return m[2].split(',').flatMap((alt) => expandBraces(m[1] + alt + m[3]));
}

// The fixed folder a glob starts with: docs/legal/** → docs/legal, src/{a,b}/x → src, **/*.md → ''.
/** @param {string|undefined} glob */
export function globPrefix(glob) {
  const parts = String(glob || '').replace(/^\.?\/+/, '').split('/');
  const out = [];
  for (const p of parts.slice(0, -1)) { if (/[*?[\]{}!]/.test(p)) break; out.push(p); }
  // The last part is a folder only when the glob is the folder itself (a held folder written as "docs/legal").
  const last = parts[parts.length - 1];
  if (out.length === parts.length - 1 && !/[*?[\]{}!]/.test(last) && !/\.[^/]+$/.test(last)) out.push(last);
  return out.join('/');
}
