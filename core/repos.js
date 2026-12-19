// @ts-check
// Which repo a file belongs to, and what that repo is called across machines.
//
// A file belongs to the nearest folder above it that has a .git (a folder, or a file as in a worktree
// or a submodule), after symlinks are resolved: a pnpm link into node_modules belongs to the repo it
// points into. That is worked out on every call and never cached: a submodule folder that is still
// empty belongs to the repo around it until it is initialised. The repos around a nested one (its
// chain) are kept too, because a path rule of the outer repo still covers files inside it.
//
// A repo's identity (its key) is its origin as host/owner/name, read with `git remote get-url`, which
// applies url.insteadOf. Only with no usable origin (none, or a folder on this machine) is it its
// first commit, and never in a shallow clone, where that commit is wrong. A fork has an origin of
// its own, so it is another repo. The identity is cached per root and read again when the repo's
// git config changes.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { normaliseRemote, localRemote } from './project.js';
import { lookFirst } from './secretset.js';
import { shortHash, writeMark } from './store.js';

/** @import { RepoFacts, ReposEntry, Submodule } from './types.js' */

// The real path of p, also when p (or the end of it) doesn't exist yet: a file about to be written.
/** @param {string} p */
export function realish(p) {
  let cur = path.resolve(p);
  /** @type {string[]} */
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync(cur), ...rest.reverse()); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
}

// The git roots that hold p, nearest first. [] outside every repo. A root is a folder whose .git
// leads to a git folder with a HEAD: an empty or broken .git (an interrupted clone, a .git file with
// no gitdir line) is not one, or the repo around it would be read there, with paths relative to the
// wrong folder.
/** @param {string} p */
export function chainOf(p) {
  const out = [];
  let dir = realish(p);
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
  for (;;) {
    if (isRoot(dir)) out.push(dir);
    const up = path.dirname(dir);
    if (up === dir) return out;
    dir = up;
  }
}
/** @param {string} p */
export const rootOf = (p) => chainOf(p)[0] || null;
/** @param {string} dir */
function isRoot(dir) {
  try { fs.statSync(path.join(dir, '.git')); } catch { return false; }
  const d = gitDirs(dir);
  return !!d && fs.existsSync(path.join(d.gitdir, 'HEAD'));
}

// The repos that hold p, nearest first, each once: [{ root, key, ...facts }]. A repo met twice (a
// worktree inside its own checkout) keeps its nearest root. Roots with no key (no origin, no
// history) are kept, by root.
/** @param {string} p @param {string|null} [data] @returns {RepoFacts[]} */
export function repoChain(p, data = null) {
  const seen = new Set(), out = [];
  for (const root of chainOf(p)) {
    const f = identityOf(root, data);
    const id = f.key || `path:${root}`;
    if (seen.has(id)) continue;
    seen.add(id); out.push(f);
  }
  return out;
}

// The repo's git folders, from the files alone: { gitdir, common }. A worktree's and a submodule's
// .git is a file naming its git folder; a worktree's git folder names the common one.
/** @param {string} root */
export function gitDirs(root) {
  const dotgit = path.join(root, '.git');
  let gitdir = dotgit;
  try {
    if (fs.statSync(dotgit).isFile()) {
      const m = /^gitdir:\s*(.+)$/m.exec(fs.readFileSync(dotgit, 'utf8'));
      if (!m) return null;
      gitdir = path.resolve(root, m[1].trim());
    }
  } catch { return null; }
  let common = gitdir;
  try { common = path.resolve(gitdir, fs.readFileSync(path.join(gitdir, 'commondir'), 'utf8').trim()); } catch { /* not a worktree */ }
  return { gitdir, common };
}

// What git says of the repo: its origin (raw, after insteadOf), whether it is shallow, its key.
// root: a git root (from chainOf).
/** @param {string} root @returns {RepoFacts} */
export function facts(root) {
  const d = gitDirs(root);
  const raw = git(root, ['remote', 'get-url', 'origin']);
  const origin = raw && !localRemote(raw) ? normaliseRemote(raw) : null;
  const shallow = !!d && fs.existsSync(path.join(d.common, 'shallow'));
  const rootCommit = !origin && !shallow ? firstCommit(root) : null;
  return { root, origin, rawOrigin: raw ? withoutUser(raw) : null, shallow, rootCommit, key: origin || (rootCommit ? `root:${rootCommit}` : null) };
}
// The first commit along the first-parent line (merging an unrelated history doesn't change it).
/** @param {string} root */
export function firstCommit(root) {
  const roots = git(root, ['rev-list', '--first-parent', '--max-parents=0', 'HEAD']);
  return roots ? roots.slice(roots.lastIndexOf('\n') + 1).slice(0, 12) : null;
}
// An origin with its user part taken out (https://user:token@host/x → https://host/x), so it can be
// kept on disk. scp-style git@host:x keeps its user: that is no credential.
/** @param {string} url */
export const withoutUser = (url) => String(url).replace(/^([a-z][a-z0-9+.-]*:\/\/)[^/@]*@/i, '$1');

// facts(), cached per root under <data>/cache and read again when the repo's git config (where the
// origin lives) changes. Without a data folder, not cached.
/** @param {string} root @param {string|null} [data] @returns {RepoFacts} */
export function identityOf(root, data = null) {
  const d = gitDirs(root);
  let stamp = null;
  try { if (d) { const s = fs.statSync(path.join(d.common, 'config')); stamp = `${s.mtimeMs}:${s.size}`; } } catch { /* no config */ }
  const file = data ? path.join(data, 'cache', `root-${shortHash(root, 16)}.json`) : null;
  if (file && stamp) {
    try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (c.root === root && c.stamp === stamp) return c.facts; } catch { /* none yet */ }
  }
  const f = facts(root);
  // With an origin the key doesn't depend on history, so a shallow clone is cached too. Without one,
  // a shallow clone isn't: it can become a full one (and get a first commit) without its config changing.
  if (file && stamp && (f.origin || !f.shallow)) { lookFirst(data); try { writeMark(file, JSON.stringify({ root, stamp, facts: f }) + '\n'); } catch { /* a path that looks like a secret: not cached */ } }
  return f;
}

// A URL in .gitmodules relative to the parent's origin (../submodule-b.git), made whole.
/** @param {string} url @param {string|null} parentRaw */
export function resolveSubmoduleUrl(url, parentRaw) {
  if (!/^\.\.?\//.test(url)) return url;
  if (!parentRaw) return null;
  const p = parentRaw.replace(/\/+$/, '');
  const scp = /^([^@/:]+@)?([^/:]+):(.*)$/.exec(p);
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(p);
  // More ../ than the parent has path parts would eat the host: no URL then.
  if (!scheme && scp) {
    const parts = scp[3].split('/');
    for (const seg of url.split('/')) { if (seg === '..') { if (!parts.length) return null; parts.pop(); } else if (seg !== '.' && seg) parts.push(seg); }
    return `${scp[1] || ''}${scp[2]}:${parts.join('/')}`;
  }
  // As git does: the parent's URL is treated as a folder, so ../x is the parent's sibling.
  const u = p.split('/');
  const keep = scheme ? 3 : 1; // scheme:, '', host
  for (const seg of url.split('/')) { if (seg === '..') { if (u.length <= keep) return null; u.pop(); } else if (seg !== '.' && seg) u.push(seg); }
  return u.join('/');
}

// The submodules a repo declares: [{ name, path (from the root), url, key, initialised }]. An
// initialised one's key is its own origin (what it really is); an empty one's comes from .gitmodules,
// resolved against the parent's origin. .gitmodules is read with one git call and cached (with data)
// on its mtime and size.
/** @param {string} root @param {string|null} [data] @returns {Submodule[]} */
export function submodules(root, data = null) {
  const gm = path.join(root, '.gitmodules');
  let stamp = null;
  try { const s = fs.statSync(gm); stamp = `${s.mtimeMs}:${s.size}`; } catch { return []; }
  const file = data ? path.join(data, 'cache', `modules-${shortHash(root, 16)}.json`) : null;
  /** What .gitmodules says. @typedef {{ name: string, path: string, url: string }} Declared */
  /** @type {Declared[]|null} */
  let entries = null;
  if (file) { try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (c.root === root && c.stamp === stamp) entries = c.entries; } catch { /* none yet */ } }
  if (!entries) {
    const out = git(root, ['config', '-f', '.gitmodules', '--get-regexp', '^submodule\\..*\\.(path|url)$']);
    /** @type {Map<string, { name: string, path?: string, url?: string }>} */
    const by = new Map();
    for (const line of (out || '').split('\n')) {
      const m = /^submodule\.(.+)\.(path|url) (.*)$/.exec(line);
      if (!m) continue;
      const e = by.get(m[1]) || { name: m[1] };
      if (m[2] === 'path') e.path = m[3]; else e.url = m[3];
      by.set(m[1], e);
    }
    entries = [...by.values()].flatMap(({ name, path: at, url }) => (at && url ? [{ name, path: at, url }] : []));
    if (file) { lookFirst(data); try { writeMark(file, JSON.stringify({ root, stamp, entries }) + '\n'); } catch { /* not cached */ } }
  }
  /** @type {string|null|undefined} */
  let parent;
  return entries.map((e) => {
    const at = path.join(root, e.path);
    if (isRoot(at)) { const f = identityOf(at, data); return { name: e.name, path: e.path, url: f.rawOrigin, key: f.key, initialised: true }; }
    if (parent === undefined) parent = identityOf(root, data).rawOrigin;
    const url = resolveSubmoduleUrl(e.url, parent);
    const local = !url || localRemote(url);
    return { name: e.name, path: e.path, url, key: local ? null : normaliseRemote(url), initialised: false };
  });
}

// The git repos in a folder that isn't one, up to two levels down (a workspace of checkouts).
/** @param {string} dir @param {number} [depth] */
export function reposUnder(dir, depth = 2) {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ d, /** @type {number} */ left) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (!e.isDirectory() || e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (fs.existsSync(path.join(p, '.git'))) out.push(p);
      else if (left > 1) walk(p, left - 1);
    }
  };
  walk(dir, depth);
  return out.sort();
}

// A listed repo this one looks like but isn't by its origin: the same owner/name under another host
// (an ssh host alias such as github-work, or a url.insteadOf that git didn't apply), or an entry an
// older version wrote that no longer matches: a folder on some machine with this repo's name, or this
// repo's first commit (root:<commit>, written before it had a remote). Never a match by itself: the
// person says whether it is the same repo. [{ name, entry }]. rootCommit: this repo's first commit.
/** @param {Record<string, ReposEntry>|undefined} repos @param {string|null} key @param {{ rootCommit?: string|null }} [opts] */
export function nearMisses(repos, key, { rootCommit = null } = {}) {
  if (!key) return [];
  const last = key.startsWith('root:') ? null : key.split('/').pop();
  const tail = key.startsWith('root:') ? null : key.split('/').slice(-2).join('/');
  const out = [];
  for (const [name, r] of Object.entries(repos || {})) {
    for (const e of r.match || []) {
      if (typeof e !== 'string' || e.includes('*')) continue;
      if (rootCommit && e === `root:${rootCommit}` && key !== e) { out.push({ name, entry: e }); continue; }
      if (/^(?:file:|[/~]|\.\.?\/)/i.test(e)) { // a folder (entries are keys, so github.com/x/y is not one)
        if (last && path.basename(e.replace(/^file:\/\//, '').replace(/\/+$/, '')).replace(/\.git$/, '').toLowerCase() === last) out.push({ name, entry: e });
        continue;
      }
      const k = normaliseRemote(e);
      if (tail && k && k !== key && k.split('/').slice(-2).join('/') === tail) out.push({ name, entry: k });
    }
  }
  return out;
}
