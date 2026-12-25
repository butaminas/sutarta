// @ts-check
// Would this find come upon a file, or a folder it is in, and change it? What decides is read as find reads it: names,
// paths, types, depth, -prune, -not, -o and brackets. A test on anything else (age, size, a pattern of another kind) may
// be true, and after a word that isn't known here everything may be: where it can't be told, the answer is yes.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { realish } from './repos.js';

/** true, false, or null: can't be told here. @typedef {boolean|null} Maybe */
/** @typedef {{ name: string, at: string[], depth: number, type: string, dir: boolean, unsure: boolean }} Item at: its path as find may write it; dir: a folder, not a link to one; unsure: a link find may follow */

/**
 * Does find's pattern match one of these? * and ? also stand for a slash. What a range of letters holds depends on the
 * language of the machine, and may take in the other case.
 * @param {string} text @param {boolean} anyCase @returns {(s: string) => Maybe}
 */
function pattern(text, anyCase) {
  const plain = (/** @type {string} */ c) => c.replace(/[\\^$.*+?()[\]{}|/-]/, '\\$&');
  // The parts between the *s: each is looked for where it comes first, so many of them take no longer.
  const exact = [''], wide = [''];
  let ranges = false;
  const add = (/** @type {string} */ a, b = a) => { exact[exact.length - 1] += a; wide[wide.length - 1] += b; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const set = c === '[' ? /^\[([!^]?)(\]?[^\]]*)\]/.exec(text.slice(i)) : null;
    if (c === '\\' && i + 1 === text.length) return () => null;
    if (set) {
      if (/[\\]|\[[:.=]/.test(set[2])) return () => null; // [[:upper:]] and the like
      const chars = set[2].replace(/[\\^[\]]/g, '\\$&').replace(/^-|-$/g, '\\-'), other = chars.replace(/([a-z])-([a-z])/gi, (m) => m + (m === m.toLowerCase() ? m.toUpperCase() : m.toLowerCase()));
      if (/[^-]-[^-]/.test(set[2]) && !/^(?:[^-]|0-9)*$/.test(set[2])) ranges = true;
      add(`[${set[1] && '^'}${chars}]`, `[${set[1] && '^'}${other}]`);
      i += set[0].length - 1;
      continue;
    }
    if (c === '*') { exact.push(''); wide.push(''); } else add(c === '?' ? '.' : plain(c === '\\' ? text[++i] : c));
  }
  try {
    const [a, b] = [exact, wide].map(([first, ...rest]) => new RegExp(`^${first}${rest.slice(0, -1).filter(Boolean).map((part, k) => `(?=(.*?${part}))\\${k + 1}`).join('')}${rest.length ? `.*${rest[rest.length - 1]}` : ''}$`, anyCase ? 'is' : 's'));
    return (s) => (a.test(s) !== b.test(s) || (ranges && /[^\0-\x7f]/.test(s)) ? null : a.test(s));
  } catch { return () => null; }
}

const NUMBER = /^[-+]?\d+$/, RUNS = /^-(?:exec|ok)(?:dir)?$/;
// True for all it comes upon, with no word after them, or one; and what isn't read here, with no word after them, or one.
const ALWAYS = /^-(?:print0?|ls|true|depth|d|mount|xdev|x|follow|daystart|noleaf|(?:no)?warn|(?:no)?ignore_readdir_race|quit)$/, ALWAYS_ONE = /^-(?:printf|fprint0?|fls|regextype|m(?:ax|in)depth)$/;
const ALONE = /^-(?:empty|executable|readable|writable|nouser|nogroup|sparse|acl|xattr)$/, ONE = /^-(?:[aBcm](?:min|time)|[aBcm]?newer\w*|size|user|group|[ug]id|perm|links|inum|samefile|i?regex|i?lname|fstype|flags|used|context|xattrname|xtype)$/;

/**
 * What a value stands for: with the home folder filled in, null when only a shell can tell. A ~ in quotes stays one.
 * @param {string} value
 */
function filled(value) {
  const v = value.replace(/^(?:\$HOME|\$\{HOME\})(?=\/|$)/, () => os.homedir());
  return /[$`]/.test(v) ? null : /^~(?:\/|$)/.test(v) ? [v, os.homedir() + v.slice(1)] : [v];
}
/** One answer, or can't be told. @param {Maybe[]} all @returns {Maybe} */
const agreed = (all) => (all.every((x) => x === all[0]) ? all[0] : null);

/**
 * What find does with one file or folder it comes upon.
 * @param {string[]} tests what stands after the folders it starts in @param {Item} item
 * @param {(run: string[], dir: boolean, inDir: boolean) => boolean} changes does this program change what it is given? inDir: started in its folder
 */
function meets(tests, item, changes) {
  let i = 0, hit = false, pruned = false;
  const run = (/** @type {number} */ from) => { const end = tests.findIndex((x, k) => k >= from && (x === ';' || (x === '+' && tests[k - 1] === '{}'))); return { end, words: tests.slice(from, end < 0 ? undefined : end) }; };
  // Not read any further: it may do all that stands in the line.
  const lost = () => { i = tests.length; if (tests.some((w, k) => (w === '-delete' && !item.dir) || (RUNS.test(w) && changes(run(k + 1).words, item.dir, w.endsWith('dir'))))) hit = true; return null; };
  /** @param {Maybe} live is this part looked at? @returns {Maybe} */
  const one = (live) => {
    const w = tests[i++] ?? '';
    if (w === '!' || w === '-not') { const is = one(live); return is === null ? null : !is; }
    if (w === '(') { const is = any(live); if (tests[i] !== ')') return lost(); i++; return is; }
    if (w === '-a' || w === '-and') return one(live);
    if (w === '-prune') { if (live) pruned = true; return true; }
    if (w === '-delete') { if (live !== false && !item.dir) hit = true; return true; } // a folder goes only when it is empty
    if (RUNS.test(w)) {
      const { end, words } = run(i);
      i = end < 0 ? tests.length : end + 1;
      if (live !== false && changes(words, item.dir, w.endsWith('dir'))) hit = true;
      return tests[end] === '+' ? true : null;
    }
    if (w === '-depth' && NUMBER.test(tests[i] || '')) { // macOS: at this depth
      const n = tests[i++], at = Math.abs(Number(n));
      return n[0] === '-' ? item.depth < at : n[0] === '+' ? item.depth > at : item.depth === at;
    }
    if (ALWAYS.test(w)) return true;
    if (w === '-false') return false;
    if (ALONE.test(w)) return null;
    const value = tests[i++], m = /^-(i?)(name|path|wholename)$/.exec(w);
    if (value === undefined) return lost();
    if (ALWAYS_ONE.test(w)) return true;
    if (w === '-fprintf') { i++; return true; }
    if (ONE.test(w)) return null;
    if (w === '-type') return item.unsure || !/^[bcdflps](?:,[bcdflps])*$/.test(value) ? null : value.split(',').includes(item.type);
    if (!m) return lost();
    const values = filled(value);
    return values && agreed(values.flatMap((v) => { const is = pattern(v, !!m[1]); return m[2] === 'name' ? [is(item.name)] : item.at.map(is); }));
  };
  /** @param {Maybe} live @returns {Maybe} */
  const all = (live) => {
    let is = one(live);
    while (i < tests.length && !/^(?:-o|-or|,|\))$/.test(tests[i])) {
      const next = one(live === false || is === false ? false : live && is);
      is = is === false || next === false ? false : is && next;
    }
    return is;
  };
  /** @param {Maybe} live @returns {Maybe} */
  const any = (live) => {
    let is = all(live);
    while (/^(?:-o|-or|,)$/.test(tests[i] || '')) {
      const list = tests[i++] === ',', next = all(live === false || (is === true && !list) ? false : is === null && !list ? null : live);
      is = list ? next : is || next || (is === null || next === null ? null : false);
    }
    return is;
  };
  if (tests.length) any(true);
  if (i < tests.length) lost();
  return { hit, pruned };
}

/** The words of a find: its options, the folders it starts in, and its tests. @param {string[]} args */
function parts(args) {
  const starts = [];
  let i = 0, options = '';
  for (; i < args.length; i++) {
    const w = args[i];
    if (/^-[HLPEXdsx]*f$/.test(w)) starts.push(args[++i] || '.'); // macOS: -f folder
    else if (w === '-D') i++;
    else if (!/^-(?:[HLPEXdsx]+|O\d|-)$/.test(w)) break;
    options += w;
  }
  const from = args.findIndex((w, k) => k >= i && /^(?:-|[(!]$)/.test(w));
  starts.push(...args.slice(i, from < 0 ? undefined : from));
  return { options, starts: starts.length ? starts : ['.'], tests: from < 0 ? [] : args.slice(from) };
}
/** The folders a find starts in. @param {string[]} args */
export const startsOf = (args) => parts(args).starts;

const fold = (/** @type {string} */ p) => (process.platform === 'linux' ? p : p.toLowerCase());
/**
 * @param {string[]} args @param {string[]} held the files and folders asked about @param {(w: string) => string} full a word as a path
 * @param {(run: string[], dir: boolean, inDir: boolean) => boolean} changes @returns {boolean}
 */
export function comesUpon(args, held, full, changes) {
  const { options, starts, tests } = parts(args);
  const deep = /d/.test(options) || tests.some((w, i) => /^-(?:delete|d)$/.test(w) || (w === '-depth' && !NUMBER.test(tests[i + 1] || ''))); // from the bottom up: -prune then holds nothing back
  const follows = /L/.test(options) || tests.includes('-follow');
  const limit = (/** @type {string} */ name, /** @type {number} */ none) => { const n = tests[tests.indexOf(name) + 1] || ''; return tests.includes(name) && /^\d+$/.test(n) ? Number(n) : none; };
  const most = limit('-maxdepth', Infinity), least = limit('-mindepth', 0);
  /** @type {Map<string, { link: boolean, dir: boolean }>} */
  const seen = new Map();
  const kind = (/** @type {string} */ p) => {
    let k = seen.get(p);
    if (!k) { k = { link: false, dir: false }; try { k.link = fs.lstatSync(p).isSymbolicLink(); k.dir = fs.statSync(p).isDirectory(); } catch { /* not there */ } seen.set(p, k); }
    return k;
  };
  // Each by the path it is known by, in the folder that really is, and where a link leads.
  const ways = [...new Set(held.flatMap((d) => [path.resolve(d), path.join(realish(path.dirname(path.resolve(d))), path.basename(d)), realish(d)]))];
  const all = ways.flatMap((d) => { try { return [d, ...fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f)))]; } catch { return [d]; } });
  return starts.some((start) => {
    if (/[$`*?[{]/.test(start.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, ''))) return true; // where it starts isn't known
    const written = start.replace(/^(?:~|\$HOME|\$\{HOME\})(?=\/|$)/, () => os.homedir()), bare = written.replace(/\/+$/, '');
    return [...new Set([full(start), realish(full(start))])].some((top) => all.some((file) => {
      const above = top.endsWith(path.sep) ? top : top + path.sep, same = fold(file) === fold(top);
      if (!same && !fold(file).startsWith(fold(above))) return false;
      const steps = same ? [] : file.slice(above.length).split(path.sep);
      for (let n = 0; n <= Math.min(steps.length, most); n++) {
        const rest = steps.slice(0, n).join('/'), { link, dir } = kind(path.join(top, rest)), folder = n < steps.length || dir;
        const at = n ? [`${bare}/${rest}`, ...(written !== bare && bare ? [`${written}/${rest}`] : [])] : [written];
        const item = { name: n ? steps[n - 1] : path.basename(written), at, depth: n, type: link ? 'l' : folder ? 'd' : 'f', dir: folder && !link, unsure: link && (follows || !n) };
        const { hit, pruned } = n < least ? { hit: false, pruned: false } : meets(tests, item, changes);
        if (hit) return true;
        if ((pruned && !deep) || (link && n && !follows)) return false;
      }
      return false;
    }));
  });
}
