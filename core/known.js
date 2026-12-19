// @ts-check
// The secret values sutarta knows on this machine: the .env files of every repo and worktree it has
// seen (its project records, the repos it has looked into, and the worktrees of each), not only of the
// folder the session is in. One set, checked on every write and before anything goes to a judge.
// Only reads here.
import fs from 'node:fs';
import path from 'node:path';
import { storeSecrets, guardSecrets, pinned, gap, collectGaps } from './secrets.js';
import { absent } from './walk.js';

/** @import { EnvEntry } from './types.js' */

/** @param {string} file */
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch (e) { if (!absent(e)) gap(file); return null; } };
/** @param {string} file @returns {any} */
const json = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (!absent(e) && !(e instanceof SyntaxError)) gap(file); return null; } };
/** A record of a project: one that can't be read hides a repo. @param {string} file @returns {any} */
const record = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (!absent(e)) gap(file); return null; } };
/** @param {string} dir */
const listed = (dir) => { try { return fs.readdirSync(dir); } catch (e) { if (!absent(e)) gap(dir); return []; } };

// The repos that hold a folder, and their submodules.
/** @param {string} root */
function around(root) {
  /** @type {string[]} */
  const out = [];
  for (let d = root; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, '.git'))) {
      out.push(d);
      for (const m of (read(path.join(d, '.gitmodules')) || '').matchAll(/^\s*path\s*=\s*(.+?)\s*$/gm)) out.push(path.resolve(d, m[1]));
    }
    if (path.dirname(d) === d) return out;
  }
}
// Every checkout of a repo: the main one and each worktree, from git's own files.
/** @param {string} root */
function worktrees(root) {
  let gitdir = path.join(root, '.git');
  try {
    if (!fs.statSync(gitdir).isDirectory()) {
      const m = /^gitdir: (.+?)\s*$/m.exec(read(gitdir) || '');
      if (!m) return [];
      gitdir = path.resolve(root, m[1]);
    }
  } catch (e) { if (!absent(e)) gap(gitdir); return []; }
  const common = path.resolve(gitdir, (read(path.join(gitdir, 'commondir')) || '.').trim());
  const out = path.basename(common) === '.git' ? [path.dirname(common)] : [];
  for (const name of listed(path.join(common, 'worktrees'))) {
    const at = (read(path.join(common, 'worktrees', name, 'gitdir')) || '').trim();
    if (at) out.push(path.dirname(path.resolve(common, 'worktrees', name, at)));
  }
  return out;
}

/** @param {string} data @param {string|null} root @returns {string[]} */
export function knownRoots(data, root) {
  /** @type {Set<string>} */
  const seen = new Set();
  const add = (/** @type {unknown} */ p) => {
    if (typeof p !== 'string' || !path.isAbsolute(p)) return;
    try { seen.add(fs.realpathSync(p)); } catch (e) { if (!absent(e)) gap(p); }
  };
  if (root) [root, ...around(root)].forEach(add);
  if (!data) return [...seen].flatMap((r) => [r, ...worktrees(r)]);
  for (const key of listed(path.join(data, 'projects'))) {
    const p = record(path.join(data, 'projects', key, 'project.json'));
    if (p) [p.root, ...(Array.isArray(p.roots) ? p.roots : [])].forEach(add);
  }
  for (const f of listed(path.join(data, 'cache'))) {
    if (/^(?:id|root)-[0-9a-f]+\.json$/.test(f)) add(json(path.join(data, 'cache', f))?.root);
  }
  for (const r of [...seen]) worktrees(r).forEach(add);
  return [...seen];
}

// env: what the store must never hold; guard: what may not go into instruction and memory files. gaps:
// what couldn't be read, so that the two lists may be short (secretset.js then keeps nothing new).
/** @param {string} data @param {string|null} root @returns {{ env: EnvEntry[], guard: EnvEntry[], gaps: string[] }} */
export function knownSecrets(data, root) {
  const { value, gaps } = collectGaps(() => pinned(() => {
    /** @type {Map<string, EnvEntry>} */
    const env = new Map();
    /** @type {Map<string, EnvEntry>} */
    const guard = new Map();
    for (const r of knownRoots(data, root)) {
      try { addValues(guard, guardSecrets(r)); addValues(env, storeSecrets(r)); } catch { gap(r); }
    }
    return { env: [...env.values()], guard: [...guard.values()] };
  }));
  return { ...value, gaps };
}
// One entry per value, the strictest.
/** @param {Map<string, EnvEntry>} to @param {EnvEntry[]} found */
export function addValues(to, found) {
  for (const e of found) { const had = to.get(e.value); if (!had || (e.strong && !had.strong) || (e.firm && !had.firm)) to.set(e.value, e); }
}
