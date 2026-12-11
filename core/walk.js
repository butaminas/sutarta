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

export const MAX_DIRS = 5000;

const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };

// Is a folder inside a git work tree? A .git in the home folder itself doesn't count (a dotfiles repo
// would make every folder under ~ look like one).
function inGitTree(root, home) {
  for (let d = root; ; d = path.dirname(d)) {
    if (d === home) return false;
    if (fs.existsSync(path.join(d, '.git'))) return true;
    if (path.dirname(d) === d) return false;
  }
}

// 'tree' (walk down, bounded) or 'self' (the folder itself only).
export function walkScope(root, home = os.homedir()) {
  if (!root) return 'self';
  const r = real(root), h = home ? real(home) : null;
  if (r === h || path.dirname(r) === r) return 'self';
  return inGitTree(r, h) ? 'tree' : 'self';
}

// Walk a folder down to maxDepth (0: the folder itself), reading at most maxDirs folders, never into
// another device. enter(entry, rel) says whether to go into a folder; file(entry, rel) sees the rest.
// → { visited, capped }.
export function walkTree(root, { maxDepth = 4, maxDirs = MAX_DIRS, enter = () => true, file = () => {} } = {}) {
  let dev = null, visited = 0, capped = false, stop = false;
  try { dev = fs.statSync(root).dev; } catch { return { visited, capped }; }
  const queue = [['', 0]]; // breadth first: a cap leaves out the deepest folders, not a whole side
  while (queue.length && !stop) {
    const [dir, depth] = queue.shift();
    if (visited >= maxDirs) { capped = true; break; }
    const abs = dir ? path.join(root, dir) : root;
    if (dir) { try { if (fs.statSync(abs).dev !== dev) continue; } catch { continue; } }
    let entries;
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch { continue; }
    visited++;
    for (const e of entries) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) { if (depth < maxDepth && enter(e, rel)) queue.push([rel, depth + 1]); }
      else if (file(e, rel) === false) { stop = true; break; }
    }
  }
  return { visited, capped };
}

// --- the per-session cache ----------------------------------------------------------------------------

let session = null; // { file, save, lists }

// Set by the engine for each hook (and by the command, with its session): lists found from here on are
// kept for the session. null: no cache (every call walks).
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
export function freshWalks(fresh, fn) {
  if (!fresh || !session) return fn();
  session.fresh = true;
  try { return fn(); } finally { session.fresh = false; }
}

const mtimeOf = (root) => { try { return fs.statSync(root).mtimeMs; } catch { return null; } };

// The list `kind` for root, from the session's cache while root's mtime (and those of `also`, folders
// under it where a new file matters at once) are unchanged, else compute().
export function cachedList(kind, root, compute, also = []) {
  if (!session) return compute();
  const k = `${kind}:${root}`;
  const mtime = [root, ...also.map((a) => path.join(root, a))].map(mtimeOf).join('|');
  const hit = session.lists[k];
  if (!session.fresh && hit && hit.mtime === mtime && Array.isArray(hit.list)) return hit.list;
  const list = compute();
  session.lists[k] = { mtime, list };
  try { session.save(session.file, session.lists); } catch { /* walked again next time */ }
  return list;
}
