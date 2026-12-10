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
import { shortHash, writeChecked } from './store.js';

// The real path of p, also when p (or the end of it) doesn't exist yet: a file about to be written.
export function realish(p) {
  let cur = path.resolve(p);
  const rest = [];
  for (;;) {
    try { return path.join(fs.realpathSync(cur), ...rest.reverse()); } catch { /* not there yet */ }
    const up = path.dirname(cur);
    if (up === cur) return path.resolve(p);
    rest.push(path.basename(cur));
    cur = up;
  }
}

// The git roots that hold p, nearest first. [] outside every repo.
export function chainOf(p) {
  const out = [];
  let dir = realish(p);
  try { if (!fs.statSync(dir).isDirectory()) dir = path.dirname(dir); } catch { dir = path.dirname(dir); }
  for (;;) {
    try { fs.statSync(path.join(dir, '.git')); out.push(dir); } catch { /* not a root */ }
    const up = path.dirname(dir);
    if (up === dir) return out;
    dir = up;
  }
}
export const rootOf = (p) => chainOf(p)[0] || null;

// The repo's git folders, from the files alone: { gitdir, common }. A worktree's and a submodule's
// .git is a file naming its git folder; a worktree's git folder names the common one.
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
export function facts(root) {
  const d = gitDirs(root);
  const raw = git(root, ['remote', 'get-url', 'origin']);
  const origin = raw && !localRemote(raw) ? normaliseRemote(raw) : null;
  const shallow = !!d && fs.existsSync(path.join(d.common, 'shallow'));
  let rootCommit = null;
  if (!origin && !shallow) {
    const roots = git(root, ['rev-list', '--max-parents=0', 'HEAD']);
    rootCommit = roots ? roots.split('\n').sort()[0].slice(0, 12) : null;
  }
  return { root, origin, rawOrigin: raw || null, shallow, rootCommit, key: origin || (rootCommit ? `root:${rootCommit}` : null) };
}

// facts(), cached per root under <data>/cache and read again when the repo's git config (where the
// origin lives) changes. Without a data folder, not cached.
export function identityOf(root, data = null) {
  const d = gitDirs(root);
  let stamp = null;
  try { const s = fs.statSync(path.join(d.common, 'config')); stamp = `${s.mtimeMs}:${s.size}`; } catch { /* no config */ }
  const file = data ? path.join(data, 'cache', `root-${shortHash(root, 16)}.json`) : null;
  if (file && stamp) {
    try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (c.root === root && c.stamp === stamp) return c.facts; } catch { /* none yet */ }
  }
  const f = facts(root);
  // A shallow clone can become a full one without its config changing: not cached.
  if (file && stamp && !f.shallow) { try { writeChecked(file, JSON.stringify({ root, stamp, facts: f }) + '\n'); } catch { /* a path that looks like a secret: not cached */ } }
  return f;
}

// A URL in .gitmodules relative to the parent's origin (../submodule-b.git), made whole.
export function resolveSubmoduleUrl(url, parentRaw) {
  if (!/^\.\.?\//.test(url)) return url;
  if (!parentRaw) return null;
  const p = parentRaw.replace(/\/+$/, '');
  const scp = /^([^@/:]+@)?([^/:]+):(.*)$/.exec(p);
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(p);
  if (!scheme && scp) {
    const parts = scp[3].split('/');
    for (const seg of url.split('/')) { if (seg === '..') parts.pop(); else if (seg !== '.' && seg) parts.push(seg); }
    return `${scp[1] || ''}${scp[2]}:${parts.join('/')}`;
  }
  // As git does: the parent's URL is treated as a folder, so ../x is the parent's sibling.
  const u = p.split('/');
  for (const seg of url.split('/')) { if (seg === '..') u.pop(); else if (seg !== '.' && seg) u.push(seg); }
  return u.join('/');
}

// The submodules a repo declares: [{ name, path (from the root), url, key, initialised }]. One git call.
export function submodules(root) {
  const out = git(root, ['config', '-f', '.gitmodules', '--get-regexp', '^submodule\\..*\\.(path|url)$']);
  if (!out) return [];
  const by = new Map();
  for (const line of out.split('\n')) {
    const m = /^submodule\.(.+)\.(path|url) (.*)$/.exec(line);
    if (!m) continue;
    const e = by.get(m[1]) || { name: m[1] };
    e[m[2]] = m[3];
    by.set(m[1], e);
  }
  const parent = git(root, ['remote', 'get-url', 'origin']);
  return [...by.values()].filter((e) => e.path && e.url).map((e) => {
    const url = resolveSubmoduleUrl(e.url, parent);
    const local = !url || localRemote(url);
    return { name: e.name, path: e.path, url, key: local ? null : normaliseRemote(url), initialised: fs.existsSync(path.join(root, e.path, '.git')) };
  });
}

// The git repos in a folder that isn't one, up to two levels down (a workspace of checkouts).
export function reposUnder(dir, depth = 2) {
  const out = [];
  const walk = (d, left) => {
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
// (an ssh host alias such as github-work, or a url.insteadOf that git didn't apply). Never a match by
// itself: the person says whether it is the same repo. [{ name, entry }].
export function nearMisses(repos, key) {
  if (!key || key.startsWith('root:')) return [];
  const tail = key.split('/').slice(-2).join('/');
  const out = [];
  for (const [name, r] of Object.entries(repos || {})) {
    for (const e of r.match || []) {
      if (typeof e !== 'string' || e.includes('*')) continue;
      const k = normaliseRemote(e);
      if (k && k !== key && k.split('/').slice(-2).join('/') === tail) out.push({ name, entry: k });
    }
  }
  return out;
}
