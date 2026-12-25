// @ts-check
// Which project a session is in, and the key its memories are kept under.
//
// The solo store key is a hash of the git common dir (so worktrees of one repo share memories), or of
// the folder when there is no git. A machine-independent identity (origin URL, root commit) is kept as
// attributes for re-linking and for team mode; it is not the key, because two unrelated projects can
// share a root commit (templates, scaffolds, two copies made in the same second).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { realPath } from './disk.js';
import { facts } from './repos.js';

/** @param {string} s */
const hash = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

// An origin on this machine (a folder, a file:// URL, a relative path): no remote. It would put a
// machine path where teammates' machines look for the repo's name.
/** @param {string|null|undefined} url */
export function localRemote(url) {
  const u = String(url || '').trim();
  return !!u && (/^(?:file:|[/.~])/i.test(u) || /^[a-z]:[\\/]/i.test(u) || !/[:@]/.test(u));
}

/** @param {string|null|undefined} url */
export function normaliseRemote(url) {
  if (!url) return null;
  let u = url.trim().replace(/\/+$/, '').replace(/\.git$/, '');
  u = u.replace(/^[a-z+]+:\/\/(?:[^@/]+@)?/i, '');      // scheme and credentials
  u = u.replace(/^[^@/]+@([^:/]+):/, '$1/');               // scp form: git@host:owner/repo
  u = u.replace(/^([^/]+):\d+\//, '$1/');                 // explicit port
  return u.toLowerCase();
}

// Up to 0.9.2 a path counted as it was typed, or as git had noted it: a worktree goes on naming its repo App/.git after
// that folder was renamed to app. The rules kept under that key are taken over (former.js).
/** @param {string} p */
const asTyped = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
/** @param {string} kind @param {string} now @param {string} typed */
const keys = (kind, now, typed) => ({ key: hash(kind + now), ...(asTyped(typed) !== now ? { was: hash(kind + asTyped(typed)) } : {}) });

/** @param {string} [cwd] @returns {import('./types.js').Project} */
export function identify(cwd) {
  const dir = realPath(cwd || process.cwd());
  const top = git(dir, ['rev-parse', '--show-toplevel']);
  if (top === null) {
    return { ...keys('dir:', dir, cwd || process.cwd()), root: dir, git: false, origin: null, rootCommit: null };
  }
  let common = git(dir, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
  if (!common) common = path.join(top, '.git');
  // Its name across machines (repos.js): the origin, else the first commit (never in a shallow clone).
  const f = facts(realPath(top));
  return {
    ...keys('git:', realPath(common), common),
    root: realPath(top),
    git: true,
    origin: f.origin,
    rootCommit: f.rootCommit,
    ...(f.shallow ? { shallow: true } : {}),
  };
}

/** @param {string} cwd */
export function whoami(cwd) {
  return git(cwd, ['config', '--get', 'user.name']) || process.env.USER || process.env.USERNAME || 'unknown';
}
