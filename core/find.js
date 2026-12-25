// @ts-check
// Would this find come upon a file, or a folder it is in, and change it? What decides is read as find reads it: names,
// paths, types, -prune, -not, -o and brackets. A test on anything else (age, size, a pattern of another kind) may be true.
import fs from 'node:fs';
import path from 'node:path';

/** true, false, or null: can't be told here. @typedef {boolean|null} Maybe */
/** @param {string} text as find matches it: * and ? also stand for a slash @param {boolean} anyCase */
const pattern = (text, anyCase) => new RegExp(`^${text.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\[[^\]]*\]?|\?/g, '.').replace(/\*/g, '.*')}$`, anyCase ? 'is' : 's');
const ALWAYS = /^-(?:print0?|ls|true|depth|d|mount|xdev|x|follow|daystart|noleaf|a|and)$/, ALONE = /^-(?:empty|executable|readable|writable|nouser|nogroup)$/;

/**
 * What find does with one file or folder it comes upon.
 * @param {string[]} tests what stands after the folders it starts in @param {{ name: string, at: string, dir: boolean }} item at: its path as find writes it
 * @param {(run: string[], dir: boolean) => boolean} changes does this program change what it is given?
 */
function meets(tests, item, changes) {
  let i = 0, hit = false, pruned = false;
  /** @param {Maybe} live is this part looked at? @returns {Maybe} */
  const one = (live) => {
    const w = tests[i++] ?? '';
    if (w === '!' || w === '-not') { const is = one(live); return is === null ? null : !is; }
    if (w === '(') { const is = any(live); if (tests[i] === ')') i++; return is; }
    if (w === '-prune') { if (live) pruned = true; return true; }
    if (w === '-delete') { if (live !== false && !item.dir) hit = true; return true; } // a folder goes only when it is empty
    if (/^-(?:exec|ok)(?:dir)?$/.test(w)) {
      const end = tests.findIndex((x, k) => k >= i && (x === ';' || (x === '+' && tests[k - 1] === '{}'))), run = tests.slice(i, end < 0 ? undefined : end);
      i = end < 0 ? tests.length : end + 1;
      if (live !== false && changes(run, item.dir)) hit = true;
      return tests[end] === '+' ? true : null;
    }
    if (w === '-a' || w === '-and') return one(live);
    if (ALWAYS.test(w)) return true;
    if (w === '-false') return false;
    if (ALONE.test(w)) return null;
    const value = tests[i++] ?? '', m = /^-(i?)(name|path|wholename)$/.exec(w);
    if (m) return pattern(value, !!m[1]).test(m[2] === 'name' ? item.name : item.at);
    if (w === '-type') return value.split(',').includes(item.dir ? 'd' : 'f');
    return /^-m(?:ax|in)depth$/.test(w) ? true : null;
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
  return { hit, pruned };
}

/**
 * @param {string[]} args @param {string[]} held the files and folders asked about @param {(w: string) => string} full a word as a path
 * @param {(run: string[], dir: boolean) => boolean} changes @returns {boolean}
 */
export function comesUpon(args, held, full, changes) {
  const words = args.slice(args.findIndex((w) => !/^-[HLPEXdsx]+$/.test(w))), from = words.findIndex((w) => /^(?:-|[(!]$)/.test(w));
  const starts = words.slice(0, from < 0 ? undefined : from), tests = from < 0 ? [] : words.slice(from);
  const deep = args.some((w) => /^-(?:delete|depth|d)$/.test(w)); // from the bottom up: -prune then holds nothing back
  const deepest = tests.indexOf('-maxdepth'), most = deepest < 0 ? Infinity : Number(tests[deepest + 1]) || 0;
  const isDir = (/** @type {string} */ p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
  const all = held.flatMap((d) => { try { return [d, ...fs.readdirSync(d, { recursive: true }).map((f) => path.join(d, String(f)))]; } catch { return [d]; } });
  return (starts.length ? starts : ['.']).some((start) => {
    if (/[$`*?[{]/.test(start.replace(/^\$(?:HOME|\{HOME\})(?=\/|$)/, ''))) return true; // where it starts isn't known
    const top = full(start);
    return all.some((file) => {
      const rel = path.relative(top, file);
      if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return false;
      const steps = rel ? rel.split(path.sep) : [];
      for (let n = 0; n <= Math.min(steps.length, most); n++) {
        const at = n ? `${start.replace(/\/+$/, '')}/${steps.slice(0, n).join('/')}` : start;
        const { hit, pruned } = meets(tests, { name: n ? steps[n - 1] : path.basename(start), at, dir: n < steps.length || isDir(file) }, changes);
        if (hit) return true;
        if (pruned && !deep) return false;
      }
      return false;
    });
  });
}
