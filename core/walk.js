// @ts-check
// Bounded walks of the session's folder: the instruction files, the .env files and the linked repos are
// found by walking down from it, on every hook that starts Node. A session can start anywhere, so:
//   - in the home folder, at /, or in a folder that isn't inside a git work tree, only the folder itself
//     is looked at (no descent: a walk from ~ reaches Documents, cloud storage and network volumes);
//   - in a repo, at most MAX_DIRS folders are read, and never across a mount point;
//   - each list is kept for the session (a file in the data folder) and walked again only when the
//     root's mtime changes.
// Only reads here; the cache file is written through the save function store.js gives.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** @import { Dirent } from 'node:fs' */

export const MAX_DIRS = 5000;

/** @param {string} p */
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

// Is a folder inside a git work tree? A .git in the home folder itself doesn't count (a dotfiles repo
// would make every folder under ~ look like one).
/** @param {string} root @param {string|null} home */
function inGitTree(root, home) {
  for (let d = root; ; d = path.dirname(d)) {
    if (d === home) return false;
    if (fs.existsSync(path.join(d, '.git'))) return true;
    if (path.dirname(d) === d) return false;
  }
}

// 'tree' (walk down, bounded) or 'self' (the folder itself only).
/** @param {string|null|undefined} root @param {string} [home] @returns {'tree'|'self'} */
export function walkScope(root, home = os.homedir()) {
  if (!root) return 'self';
  const r = real(root), h = home ? real(home) : null;
  if (r === h || path.dirname(r) === r) return 'self';
  return inGitTree(r, h) ? 'tree' : 'self';
}

// Walk a folder down to maxDepth (0: the folder itself), reading at most maxDirs folders, never into
// another device. enter(entry, rel) says whether to go into a folder; file(entry, rel) sees the rest.
// → { visited, capped, unread: the folders that are there but couldn't be read }.
/**
 * @param {string} root
 * @param {{ maxDepth?: number, maxDirs?: number, enter?: (entry: Dirent, rel: string) => boolean, file?: (entry: Dirent, rel: string) => boolean|void }} [opts]
 */
export function walkTree(root, { maxDepth = 4, maxDirs = MAX_DIRS, enter = () => true, file = () => {} } = {}) {
  let dev = null, visited = 0, capped = false, stop = false;
  /** @type {string[]} */
  const unread = [];
  const failed = (/** @type {string} */ p, /** @type {unknown} */ e) => { if (!absent(e)) unread.push(p); };
  try { const st = fs.statSync(root); dev = st.dev; if (seen) seen.push([root, st.mtimeMs]); } catch (e) { failed(root, e); return { visited, capped, unread }; }
  /** @type {Array<[string, number]>} */
  const queue = [['', 0]]; // breadth first: a cap leaves out the deepest folders, not a whole side
  for (let i = 0; i < queue.length && !stop; i++) {
    const [dir, depth] = queue[i];
    if (visited >= maxDirs) { capped = true; break; }
    const abs = dir ? path.join(root, dir) : root;
    if (dir) { try { const st = fs.statSync(abs); if (st.dev !== dev) continue; if (seen) seen.push([abs, st.mtimeMs]); } catch (e) { failed(abs, e); continue; } }
    let entries;
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { failed(abs, e); continue; }
    visited++;
    for (const e of entries) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (depth < maxDepth && enter(e, rel)) queue.push([rel, depth + 1]); }
      else if (file(e, rel) === false) { stop = true; break; }
    }
  }
  return { visited, capped, unread };
}
// A read that failed because nothing is there (any more), not because it may not be read.
/** @param {unknown} e */
export const absent = (e) => e instanceof Error && 'code' in e && (e.code === 'ENOENT' || e.code === 'ENOTDIR' || e.code === 'ELOOP');

// The folders fn's walks read, with their mtimes: what has to be unchanged for its result to hold.
/** @template T @param {() => T} fn @returns {{ value: T, dirs: [string, number|null][] }} */
export function recorded(fn) {
  const had = seen;
  /** @type {[string, number|null][]} */
  const dirs = [];
  seen = dirs;
  try { return { value: fn(), dirs }; } finally { seen = had; if (had) had.push(...dirs); }
}
// One more path a walk's result depends on (mtime null: it isn't there).
/** @param {string} p @param {number|null} mtime */
export const note = (p, mtime) => { if (seen) seen.push([p, mtime]); };

// --- the per-session cache ----------------------------------------------------------------------------

/** @typedef {Record<string, { mtime: string, list: string[] }>} WalkLists */
// The folders a walk read, with their mtimes, while a list is computed: a file added or removed anywhere
// in them changes one, so the turn's end checks those instead of reading every folder again.
/** @type {Array<[string, number|null]>|null} */
let seen = null;
/** @type {{ file: string, save: (file: string, lists: WalkLists) => void, lists: WalkLists, fresh?: boolean }|null} */
let session = null; // { file, save, lists }

// Set by the engine for each hook (and by the command, with its session): lists found from here on are
// kept for the session. null: no cache (every call walks).
/** @param {{ data?: string|null, sid?: string|null, save?: ((file: string, lists: WalkLists) => void)|null }|null} [opts] */
export function walkSession(opts) {
  const { data = null, sid = null, save = null } = opts || {};
  if (!data || !sid || !save || !/^[A-Za-z0-9_-]{1,80}$/.test(sid)) { session = null; return; }
  const file = path.join(data, 'cache', `walks-${sid}.json`);
  if (session && session.file === file) return;
  let lists = {};
  try { lists = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch { /* none yet */ }
  session = { file, save, lists };
}

// Run fn with every list walked again (and kept) when fresh is true.
/** @template T @param {boolean} fresh @param {() => T} fn @returns {T} */
export function freshWalks(fresh, fn) {
  if (!fresh || !session) return fn();
  const s = session;
  s.fresh = true;
  try { return fn(); } finally { s.fresh = false; }
}

/** @param {string} s */
const hashOf = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0; return h.toString(36); };
// Every folder the last walk read still has its mtime: nothing was added or removed in them.
/** @param {string} file */
function unchanged(file) {
  /** @type {Array<[string, number]>} */
  let dirs;
  try { dirs = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return false; }
  if (!Array.isArray(dirs) || !dirs.length) return false;
  for (const [d, m] of dirs) { try { if (fs.statSync(d).mtimeMs !== m) return false; } catch { return false; } }
  return true;
}
/** @param {string} root */
const mtimeOf = (root) => { try { return fs.statSync(root).mtimeMs; } catch { return null; } };

// The list `kind` for root, from the session's cache while root's mtime (and those of `also`, folders
// under it where a new file matters at once) are unchanged, else compute().
/** @param {string} kind @param {string} root @param {() => string[]} compute @param {string[]} [also] */
export function cachedList(kind, root, compute, also = []) {
  if (!session) return compute();
  const k = `${kind}:${root}`;
  const mtime = [root, ...also.map((a) => path.join(root, a))].map(mtimeOf).join('|');
  const hit = session.lists[k];
  const dirsFile = session.file.replace(/\.json$/, `-${hashOf(k)}.dirs.json`);
  if (hit && hit.mtime === mtime && Array.isArray(hit.list) && (!session.fresh || unchanged(dirsFile))) return hit.list;
  /** @type {Array<[string, number|null]>} */
  const dirs = [];
  seen = dirs;
  let list;
  try { list = compute(); } finally { seen = null; }
  session.lists[k] = { mtime, list };
  try { session.save(session.file, session.lists); session.save(dirsFile, /** @type {any} */ (dirs)); } catch { /* walked again next time */ }
  return list;
}
