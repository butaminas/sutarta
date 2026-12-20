// @ts-check
// The git transport: a shared space kept in a git repo, read and written through a local clone.
// Network: git clone, fetch and push to the repo URL, nothing else. Every git call runs with no
// prompt (no terminal, no askpass, ssh in batch mode) and under a hard time limit, so a session never
// waits on a password or a dead host. Only memories/ and repos.json are ever committed. The staged files
// are read in full before each commit, and everything a push would send is read again before it goes.
//
// Layout: <data root>/shared/<id>/repo is the clone; <id> is a hash of the repo URL.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dirLock, writeChecked, writeMark, moveDir, removeDir, removeFile, messageOf, codeOf } from '../store.js';
import { parse } from '../frontmatter.js';
import { findSecrets, ordinaryValue } from '../secrets.js';
import { watch, secrets, incomplete, namesSecret } from '../secretset.js';
import { runSelf } from '../out.js';

/** @import { EnvValue, Meta } from '../types.js' */
/** @import { SyncResult, Transport } from './index.js' */
/** Which repo: its URL and the hash its folder is named by. @typedef {{ url: string, id: string }} Repo */
/** One git run. @typedef {{ ok: boolean, out: string, err: string, timedOut: boolean }} Run */
/** What git work did. @typedef {{ ok?: boolean, nothing?: boolean, refused?: number, resolved?: number, error?: string }} Done */

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ENTRY = path.join(HERE, '..', 'entry.cjs');
const ENV = {
  GIT_TERMINAL_PROMPT: '0',
  GCM_INTERACTIVE: 'never',
  GIT_ASKPASS: 'true',
  SSH_ASKPASS: 'true',
  GIT_SSH_COMMAND: 'ssh -oBatchMode=yes -oConnectTimeout=5',
  GIT_MERGE_AUTOEDIT: 'no',
};
export const FETCH_AGE_MS = 10 * 60 * 1000;

// The person's own git hooks and signing don't apply to the plugin's commits in the clone.
const SAFE = ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false'];
/** @param {string} cwd @param {string[]} args @param {{ timeout?: number, env?: Record<string, string> }} [opts] @returns {Run} */
function run(cwd, args, { timeout = 5000, env = {} } = {}) {
  const r = spawnSync('git', [...SAFE, ...args], { cwd, timeout, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 16 * 1024 * 1024, env: { ...process.env, ...ENV, ...env } });
  return { ok: r.status === 0 && !r.error, out: (r.stdout || '').trim(), err: (r.stderr || '').trim(), timedOut: codeOf(r.error) === 'ETIMEDOUT' };
}
/** @param {number} ms */
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }
/** @param {Run} r */
const why = (r) => (r.timedOut ? 'timed out' : (r.err.split('\n').find((l) => /fatal|error|denied|could not|not found|rejected/i.test(l)) || r.err.split('\n')[0] || 'git failed').replace(/^(?:fatal|error): /, '').slice(0, 160));

// --- configuration -------------------------------------------------------------------------------

// A URL that could carry a password or token would be kept on disk (in the clone's git config):
// refused. Over http(s): any user part, query or fragment. Elsewhere: a user part with a password
// (ssh://git@host/x and git@host:x are fine).
/** @param {string} url */
export function credentialed(url) {
  if (/^https?:\/\//i.test(url)) return /^https?:\/\/[^/]*@|[?#]/i.test(url);
  return /^[a-z][a-z0-9+.-]*:\/\/[^/@]*:[^/@]*@/i.test(url) || /[?&](?:token|key|password|secret|auth)\w*=/i.test(url);
}

/** @param {string} data @param {{ id: string }} cfg */
export const teamRoot = (data, cfg) => path.join(data, 'shared', cfg.id);
/** @param {string} data @param {{ id: string }} cfg */
export const clonePath = (data, cfg) => path.join(teamRoot(data, cfg), 'repo');
/** @param {string} dir */
export const hasClone = (dir) => fs.existsSync(path.join(dir, '.git'));

// --- git work in the clone -----------------------------------------------------------------------

// Two locks. The sync lock is held across network work (fetch, push): one sync at a time. The memory
// lock is held only while files under the clone change (the store writing a memory, a merge, a
// commit), never across network work, so recording a memory doesn't wait on a slow push. Order:
// sync, then memory; never the other way round.
/** @param {string} dir */
const lockOf = (dir) => path.join(path.dirname(dir), 'lock');
/** @param {string} dir */
const memLockOf = (dir) => path.join(path.dirname(dir), 'memlock');
// Longer than any git work under it (a push: three rounds of fetch and push). A hook waits half a
// second and leaves the commit to the next sync; sutarta waits up to 30 s.
/** @template T @param {string} dir @param {() => T} fn */
const lock = (dir, fn, wait = true) => dirLock(lockOf(dir), fn, { staleMs: 120000, tries: wait ? 1500 : 25 });
const MEM_STALE_MS = 30000;
/** @template T @param {string} dir @param {() => T} fn */
const memLock = (dir, fn, wait = true) => dirLock(memLockOf(dir), fn, { staleMs: MEM_STALE_MS, tries: wait ? 1500 : 25 });

/** @param {string} dir */
function identity(dir) {
  const name = run(dir, ['config', '--get', 'user.name']).out;
  const email = run(dir, ['config', '--get', 'user.email']).out;
  /** @type {Record<string, string>} */
  const env = {};
  if (!name) { env.GIT_AUTHOR_NAME = env.GIT_COMMITTER_NAME = process.env.USER || 'sutarta'; }
  if (!email) { env.GIT_AUTHOR_EMAIL = env.GIT_COMMITTER_EMAIL = 'sutarta@localhost'; }
  return env;
}

/** @param {string} dir */
function upstream(dir) {
  const branch = run(dir, ['symbolic-ref', '--short', 'HEAD']).out || 'main';
  const up = run(dir, ['rev-parse', '--verify', '-q', `refs/remotes/origin/${branch}`]).ok ? `origin/${branch}` : null;
  return { branch, up };
}

/** @param {string} data @param {Repo} cfg @param {{ timeout?: number }} [opts] @returns {{ dir?: string, error?: string }} */
export function ensureClone(data, cfg, { timeout = 15000 } = {}) {
  const dir = clonePath(data, cfg);
  if (hasClone(dir)) return { dir };
  watch(data);
  if (namesSecret(cfg.url)) return { error: 'its address holds a value from a .env file, so nothing is cloned or kept' };
  const tmp = `${dir}.tmp-${process.pid}`;
  removeDir(tmp);
  writeMark(path.join(teamRoot(data, cfg), 'README'), 'The Sutarta plugin keeps a clone of a shared space git repo here.\n');
  const r = run(teamRoot(data, cfg), ['clone', '--quiet', cfg.url, tmp], { timeout });
  if (!r.ok) { removeDir(tmp); return { error: why(r) }; }
  if (!moveDir(tmp, dir)) removeDir(tmp); // another session cloned it first
  return { dir };
}

// One memory file changed on both sides: ended beats active beats watched; then more breaches; then
// the remote copy. Ended is final, so a removal or an end is never lost.
/** @param {string|null} ours @param {string|null} theirs @returns {'ours'|'theirs'} */
function choose(ours, theirs) {
  const rank = (/** @type {string|null} */ t) => {
    if (t === null) return [-1, 0];
    /** @type {Partial<Meta>} */
    let m = {};
    try { m = parse(t).meta; } catch { /* unreadable: lowest */ }
    return [m.status === 'ended' ? 3 : m.state === 'active' ? 2 : 1, Number(m.breaches) || 0];
  };
  const a = rank(ours), b = rank(theirs);
  return a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]) ? 'ours' : 'theirs';
}

/** @param {string} dir @returns {Done} */
function mergeUp(dir) {
  const { up } = upstream(dir);
  if (!up) return { ok: true };
  if (!run(dir, ['rev-parse', '--verify', '-q', 'HEAD']).ok) {
    const r = run(dir, ['reset', '-q', '--hard', up]);
    return r.ok ? { ok: true } : { error: why(r) };
  }
  const m = run(dir, ['merge', '--quiet', '--no-edit', up], { env: identity(dir) });
  if (m.ok) return { ok: true };
  const files = run(dir, ['diff', '--name-only', '--diff-filter=U']).out.split('\n').filter(Boolean);
  if (!files.length) { run(dir, ['merge', '--abort']); return { error: why(m) }; }
  try {
    for (const f of files) {
      const ours = run(dir, ['show', `:2:${f}`]), theirs = run(dir, ['show', `:3:${f}`]);
      if (f === 'repos.json') {
        /** @type {(r: Run) => Record<string, { match?: unknown }|undefined>} */
        const repos = (r) => { try { const x = JSON.parse(r.out).repos; return x && typeof x === 'object' ? x : {}; } catch { return {}; } };
        const all = { ...repos(ours) };
        for (const [k, v] of Object.entries(repos(theirs))) all[k] = { ...v, match: [...new Set([all[k], v].flatMap((x) => (Array.isArray(x?.match) ? x.match : [])))] };
        writeChecked(path.join(dir, f), JSON.stringify({ version: 1, repos: all }, null, 2) + '\n');
        run(dir, ['add', '--', f]);
      } else {
        // Both sides are already in git: take one as it is, no new text is written.
        const side = choose(ours.ok ? ours.out : null, theirs.ok ? theirs.out : null);
        const r = (side === 'ours' ? ours : theirs).ok ? run(dir, ['checkout', `--${side}`, '--', f]) : run(dir, ['rm', '-q', '--', f]);
        if (!r.ok) throw new Error(why(r));
        run(dir, ['add', '--', f]);
      }
    }
    const c = run(dir, ['commit', '--quiet', '--no-edit'], { env: identity(dir) });
    if (!c.ok) throw new Error(why(c));
  } catch (e) {
    run(dir, ['merge', '--abort']);
    return { error: messageOf(e) };
  }
  return { ok: true, resolved: files.length };
}

/** @param {string} dir */
export function ahead(dir) {
  if (!run(dir, ['rev-parse', '--verify', '-q', 'HEAD']).ok) return 0;
  const { up } = upstream(dir);
  return up ? Number(run(dir, ['rev-list', '--count', `${up}..HEAD`]).out) || 0 : 1;
}

// Commits not pushed yet, or changes not committed: what removing the clone would lose.
// null when git can't tell: the caller treats that as work that may be lost.
/** @param {string} dir */
export function unsent(dir) {
  if (!hasClone(dir)) return 0;
  const dirty = run(dir, ['status', '--porcelain']);
  if (!dirty.ok) return null;
  let n = dirty.out.trim() ? 1 : 0;
  if (!run(dir, ['rev-parse', '--verify', '-q', 'HEAD']).ok) return n; // no commit yet
  const { up } = upstream(dir);
  if (!up) return n + 1; // commits that were never pushed anywhere
  const c = run(dir, ['rev-list', '--count', `${up}..HEAD`]);
  if (!c.ok || !/^\d+$/.test(c.out.trim())) return null;
  return n + Number(c.out.trim());
}

// Fetch and merge what teammates pushed.
/** @param {string} dir @param {{ timeout?: number, wait?: boolean }} [opts] @returns {Done} */
export function pull(dir, { timeout = 3000, wait = true } = {}) {
  return lock(dir, () => {
    const bad = badRemote(dir);
    if (bad) return { error: bad };
    const f = run(dir, ['fetch', '--quiet', 'origin'], { timeout });
    if (!f.ok) return { error: why(f) };
    return memLock(dir, () => mergeUp(dir));
  }, wait);
}

// The clone is <data>/shared/<id>/repo: the values known on this machine are those of that data folder.
/** @param {string} dir @returns {string|null} why nothing may be kept or sent now */
function blocked(dir) {
  watch(path.resolve(dir, '../../..'));
  return incomplete();
}
// The clone keeps its address in its git config, and git is handed it at every fetch and push.
/** @param {string} dir @returns {string|null} */
function badRemote(dir) {
  watch(path.resolve(dir, '../../..'));
  return namesSecret(run(dir, ['config', '--get-regexp', '^remote\\..*url$']).out) ? `the address of the clone in ${dir} holds a value from a .env file, so nothing is fetched or sent` : null;
}
// The names a push would send: every path of every commit not sent yet, less what the other side has.
// A renamed file reuses its blob, so its new name is only in a tree.
/** @param {string} dir @param {string|null} up @returns {string[]|null} */
function newNames(dir, up) {
  const commits = run(dir, ['rev-list', 'HEAD', ...(up ? [`^${up}`] : ['--not', '--remotes'])]);
  if (!commits.ok) return null;
  const paths = (/** @type {string} */ at) => { const r = run(dir, ['ls-tree', '-r', '-t', '-z', '--name-only', '--full-tree', at]); return r.ok ? r.out.split('\0').filter(Boolean) : null; };
  const had = new Set(up ? paths(up) || [] : []);
  /** @type {Set<string>} */
  const out = new Set();
  for (const c of commits.out.split('\n').filter(Boolean)) {
    const at = paths(c);
    if (!at) return null;
    for (const p of at) if (!had.has(p)) out.add(p);
  }
  return [...out];
}
/** A file as git holds it (`:path` staged, `HEAD:path`, `origin/main:path`), or null. @param {string} dir @param {string} at */
const shown = (dir, at) => { const r = run(dir, ['show', at]); return r.ok ? r.out : null; };
// Whether text may not be kept or sent: it holds a known value anywhere, or a line it didn't have before
// (had) looks like it holds a secret.
/** @param {string} text @param {(string|null)[]} had @param {EnvValue[]} [extra] */
function leaks(text, had, extra = []) {
  const telling = (/** @type {EnvValue} */ e) => typeof e === 'string' || !ordinaryValue(e);
  const all = [...secrets().env.filter(telling), ...extra];
  if (findSecrets(text, { envValues: all.filter(telling), envOnly: true }).length) return true;
  const old = new Set(had.flatMap((t) => (t === null ? [] : t.split('\n'))));
  return findSecrets(text.split('\n').filter((l) => !old.has(l)).join('\n'), { envValues: all }).length > 0;
}

// Commit memories/ and repos.json (or only `paths`). Each staged file is read in full: one that fails
// stays out of the commit (and out of the push), the rest goes in. The files are named to git, so
// anything else staged in the clone stays staged.
/** @param {string} dir @param {string} message @param {{ envValues?: EnvValue[], wait?: boolean, paths?: string[]|null }} [opts] @returns {Done} */
export function commit(dir, message, { envValues = [], wait = true, paths = null } = {}) {
  const stop = blocked(dir);
  if (stop) return { error: `not committed: sutarta ${stop}` };
  return memLock(dir, () => {
    if (fs.existsSync(path.join(dir, '.git', 'MERGE_HEAD'))) run(dir, ['merge', '--abort']); // left by a crash
    const scope = paths || ['memories', 'repos.json'];
    for (const p of scope) if (paths || fs.existsSync(path.join(dir, p))) run(dir, ['add', '-A', '--', p]);
    const names = run(dir, ['diff', '--cached', '--name-only', '--no-renames', '--', ...scope]).out.split('\n').filter(Boolean);
    if (!names.length) return { ok: true, nothing: true };
    if (leaks(message, [], envValues)) return { error: 'refused: the commit message looks like it holds a secret' };
    // All or nothing: the other half of a rename would take the rule away.
    if (names.some((f) => fs.existsSync(path.join(dir, f)) && namesSecret(f))) return { error: `refused: a file name in ${dir} holds a value from a .env file, so nothing is committed` };
    const { up } = upstream(dir);
    let refused = 0;
    /** @type {string[]} */
    const take = [];
    for (const f of names) {
      const now = shown(dir, `:${f}`);
      const gone = !fs.existsSync(path.join(dir, f)); // being removed; one that is there must be readable
      if (!gone && (now === null || leaks(`${f}\n${now}`, [f, shown(dir, `HEAD:${f}`), up ? shown(dir, `${up}:${f}`) : null], envValues))) { run(dir, ['reset', '-q', '--', f]); refused++; } else take.push(f);
    }
    if (refused === names.length) return { error: 'refused: a staged file looks like it holds a secret' };
    const c = run(dir, ['commit', '--quiet', '-m', message, '--', ...take], { env: identity(dir) });
    return c.ok ? { ok: true, refused } : { error: why(c) };
  }, wait);
}

// Why a push must not go: everything it would send is read, every new commit's message and every file
// version in one. What was checked when it was committed isn't trusted: it may have been committed by
// hand, or before the value was known.
/** @param {string} dir @returns {string|null} */
function outgoing(dir) {
  const stop = blocked(dir);
  if (stop) return `not pushed: sutarta ${stop}`;
  const remote = badRemote(dir);
  if (remote) return `not pushed: ${remote}`;
  const { up, branch } = upstream(dir);
  if (namesSecret(branch)) return 'not pushed: the branch name of the clone holds a value from a .env file';
  const paths = newNames(dir, up);
  if (!paths) return 'not pushed: git could not list what would be sent';
  if (paths.some(namesSecret)) return `not pushed: a file or folder name in a commit not sent yet holds a value from a .env file, so nothing was sent. Take it out of that history in ${dir} (git reset --soft ${up || '<before it>'}, rename it, commit), then sync again.`;
  const list = run(dir, ['rev-list', '--objects', 'HEAD', ...(up ? [`^${up}`] : ['--not', '--remotes'])]);
  if (!list.ok) return 'not pushed: git could not list what would be sent';
  const names = new Map(list.out.split('\n').filter(Boolean).map((l) => { const i = l.indexOf(' '); return /** @type {[string, string]} */ (i < 0 ? [l, ''] : [l.slice(0, i), l.slice(i + 1)]); }));
  const r = spawnSync('git', [...SAFE, 'cat-file', '--batch'], { cwd: dir, input: [...names.keys()].join('\n') + '\n', timeout: 60000, maxBuffer: 64 * 1024 * 1024, env: { ...process.env, ...ENV } });
  if (r.error || r.status !== 0) return 'not pushed: git could not read what would be sent';
  const bytes = r.stdout;
  for (let at = 0; at < bytes.length;) {
    const end = bytes.indexOf(10, at);
    const [sha, type, size] = bytes.toString('utf8', at, end).split(' ');
    if (end < 0 || !/^\d+$/.test(size || '')) return 'not pushed: git could not read what would be sent';
    const body = bytes.toString('utf8', end + 1, end + 1 + Number(size));
    at = end + 2 + Number(size);
    const name = names.get(sha) || '';
    let bad = false;
    if (type === 'blob') bad = leaks(`${name}\n${body}`, [name, up && name ? shown(dir, `${up}:${name}`) : null]);
    else if (type === 'commit') { const head = body.indexOf('\n\n'); bad = leaks(body.slice(head + 2), []) || leaks(body.slice(0, head), [body.slice(0, head)]); }
    else if (name) bad = leaks(name, [name]);
    if (bad) return `not pushed: ${type === 'commit' ? 'a commit not sent yet' : `${name}, in a commit not sent yet,`} looks like it holds a secret, so nothing was sent. Take it out of that history in ${dir} (git reset --soft ${up || '<before it>'}, fix the file, commit), then sync again.`;
  }
  return null;
}

// Push, merging first when a teammate pushed in between (three tries).
/** @param {string} dir @param {{ timeout?: number }} [opts] @returns {Done} */
export function push(dir, { timeout = 10000 } = {}) {
  return lock(dir, () => {
    if (!ahead(dir)) return { ok: true, nothing: true };
    /** @type {Run|null} */
    let last = null;
    for (let i = 0; i < 3; i++) {
      const bad = outgoing(dir);
      if (bad) return { error: bad };
      const { branch } = upstream(dir);
      const p = run(dir, ['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`], { timeout });
      if (p.ok) { run(dir, ['fetch', '--quiet', 'origin'], { timeout }); return { ok: true }; }
      last = p;
      if (p.timedOut) break;
      const f = run(dir, ['fetch', '--quiet', 'origin'], { timeout });
      if (!f.ok) { last = f; break; }
      const m = memLock(dir, () => mergeUp(dir));
      if (m.error) return m;
    }
    return { error: last ? why(last) : 'git failed' };
  });
}

// Pull then push, in a process of its own: a hook returns at once, the push finishes behind it.
/** @param {string} dir */
export function syncLater(dir) {
  try { runSelf([ENTRY, 'sync', dir]); } catch { /* retried at the next session start */ }
}

// A team repo too big to clone within the session start's few seconds (years of memories, a slow
// link) is cloned in the background instead, once at a time, for the next session.
/** @param {string} data @param {Repo} t */
export function cloneLater(data, t) {
  const mark = path.join(teamRoot(data, t), 'cloning');
  try { if (Date.now() - fs.statSync(mark).mtimeMs < 10 * 60 * 1000) return; } catch { /* none */ }
  try {
    writeMark(mark, `${new Date().toISOString()}\n`);
    runSelf([ENTRY, 'sync', '--clone', data, t.url, t.id]);
  } catch { /* retried at the next session start */ }
}

// Entry for `entry.cjs sync <dir>`, `sync --clone <data> <url> <id>` and
// `sync --start <data> <url> <id> <token>` (a session start's sync, see begin below).
/** @param {string[]} argv */
export function main(argv) {
  if (argv[0] === '--start') {
    const [, data, url, id, token] = argv;
    if (!data || !url || !id || !token) return 0;
    const t = { url, id }, dir = clonePath(data, t), mark = path.join(teamRoot(data, t), 'cloning');
    /** @type {SyncResult} */
    let out = {};
    try {
      watch(data);
      if (!hasClone(dir)) {
        writeMark(mark, `${new Date().toISOString()}\n`);
        const c = ensureClone(data, t, { timeout: 10 * 60 * 1000 });
        removeDir(mark);
        if (c.error) { out = { cloneError: c.error }; writeMark(failedFile(data, t), `${new Date().toISOString()}\n${c.error}\n`); }
        else for (const f of [failedFile(data, t), toldFile(data, t)]) removeFile(f);
      }
      if (!out.cloneError) {
        try { commit(dir, 'sutarta: pending changes'); } catch { /* next time */ }
        const p = pull(dir, { timeout: 10000 });
        if (p.error) out = { error: p.error };
        else if (ahead(dir)) { const sent = push(dir, { timeout: 10000 }); if (sent.error) out = { error: sent.error }; }
      }
    } catch (e) { out = { error: messageOf(e) }; }
    if (!/^[0-9a-f]{6,32}$/.test(token)) return 0;
    const report = reportFile(data, t, token);
    try { writeMark(report, JSON.stringify({ run: token, ...out }) + '\n'); } catch { writeMark(report, JSON.stringify({ run: token, error: 'failed (the reason looked like a secret)' }) + '\n'); }
    return 0;
  }
  if (argv[0] === '--clone') {
    const [, data, url, id] = argv;
    if (!data || !url || !id) return 0;
    const t = { url, id };
    watch(data);
    const c = ensureClone(data, t, { timeout: 10 * 60 * 1000 });
    removeDir(path.join(teamRoot(data, t), 'cloning'));
    if (c.error) { try { writeMark(failedFile(data, t), `${new Date().toISOString()}\n${c.error}\n`); } catch { /* none */ } }
    else for (const f of [failedFile(data, t), toldFile(data, t)]) removeFile(f);
    return 0;
  }
  const dir = argv[0];
  if (!dir || !hasClone(dir)) return 0;
  try { commit(dir, 'sutarta: pending changes'); } catch { /* next time */ }
  const p = pull(dir, { timeout: 10000 });
  if (!p.error) push(dir, { timeout: 10000 });
  return 0;
}

// A clone that failed is tried again after ten minutes; why it failed is kept for status.
/** @param {string} data @param {Repo} t */
const failedFile = (data, t) => path.join(teamRoot(data, t), 'failed');
// That it failed is said once on this machine (per URL: teamRoot is per URL), not at every start.
/** @param {string} data @param {Repo} t */
const toldFile = (data, t) => path.join(teamRoot(data, t), 'failed-told');
/** @param {string} data @param {Repo} t @param {SyncResult} r @returns {SyncResult} */
function tellOnce(data, t, r) {
  if (fs.existsSync(toldFile(data, t))) return {};
  try { writeMark(toldFile(data, t), `${new Date().toISOString()}\n`); } catch { /* said again next time */ }
  return r;
}
// The last session-start sync attempt (not the last fetch: a failed fetch leaves FETCH_HEAD alone).
export const ATTEMPT_MS = 90 * 1000;
/** @param {string} data @param {Repo} t */
const attemptFile = (data, t) => path.join(teamRoot(data, t), 'attempt');
/** @param {string} data @param {Repo} t */
const attemptedRecently = (data, t) => { try { return Date.now() - fs.statSync(attemptFile(data, t)).mtimeMs < ATTEMPT_MS; } catch { return false; } };
// A sync holding the sync lock (not one left by a dead process).
/** @param {string} dir */
const syncRunning = (dir) => { try { return Date.now() - fs.statSync(lockOf(dir)).mtimeMs < 120000; } catch { return false; } };
// One report per session-start sync, read and removed by the session that started it.
/** @param {string} data @param {Repo} t @param {string} token */
const reportFile = (data, t, token) => path.join(teamRoot(data, t), `started-${token}.json`);
/** @param {string} data @param {Repo} t */
function clearOldReports(data, t) {
  try {
    for (const f of fs.readdirSync(teamRoot(data, t))) {
      if (!/^started(-[0-9a-f]+)?\.json$/.test(f)) continue;
      const p = path.join(teamRoot(data, t), f);
      if (Date.now() - fs.statSync(p).mtimeMs > 3600e3 || f === 'started.json') removeFile(p);
    }
  } catch { /* none */ }
}
/** @param {string} data @param {Repo} t */
export const failedRecently = (data, t) => { try { return Date.now() - fs.statSync(failedFile(data, t)).mtimeMs < FETCH_AGE_MS; } catch { return false; } };
/** @param {string} data @param {Repo} t */
export const failedWhy = (data, t) => { try { return fs.readFileSync(failedFile(data, t), 'utf8').split('\n')[1] || 'unknown'; } catch { return null; } };

// The git transport (transports/index.js describes the shape). loc: { kind: 'git', url, id }.
/** @param {import('../types.js').GitLocation} loc @param {string} data @returns {Transport} */
export function gitTransport(loc, data) {
  const t = { url: loc.url, id: loc.id };
  const dir = clonePath(data, t);
  return {
    kind: 'git', id: loc.id, url: loc.url, location: loc.url, dir, leavesMachine: true, lockPath: memLockOf(dir), lockStaleMs: MEM_STALE_MS,
    ready: () => hasClone(dir),
    // Session start: make the clone if it is missing, push what waits, fetch and merge, in a process
    // of its own, so every shared space syncs at once and what doesn't finish in time goes on behind
    // the session. Skipped when the last attempt was under ATTEMPT_MS ago or a sync is running (on a
    // resume or compact, also while the last fetch is under ten minutes old). A clone that fails is
    // said once on this machine, then tried again in the background every ten minutes, never waited for.
    // {} (nothing to do or say) | { cloneError } | { pending } | { job: { first, done(), result() } }.
    begin({ source } = {}) {
      source = source || 'startup';
      watch(data);
      if (namesSecret(t.url)) return { error: 'its address holds a value from a .env file, so it is not used' };
      const root = teamRoot(data, t);
      const failedBefore = fs.existsSync(failedFile(data, t));
      if (!hasClone(dir)) {
        if (failedRecently(data, t)) return tellOnce(data, t, { cloneError: failedWhy(data, t) });
        try { if (Date.now() - fs.statSync(path.join(root, 'cloning')).mtimeMs < FETCH_AGE_MS) return failedBefore ? {} : { pending: true }; } catch { /* not cloning */ }
      } else {
        if (attemptedRecently(data, t) || syncRunning(dir)) return {};
        let fresh = false;
        try { fresh = Date.now() - fs.statSync(path.join(dir, '.git', 'FETCH_HEAD')).mtimeMs < FETCH_AGE_MS; } catch { /* never fetched */ }
        if (fresh && source !== 'startup') return {};
      }
      const token = crypto.randomBytes(6).toString('hex');
      const report = reportFile(data, t, token);
      try {
        writeMark(path.join(root, 'README'), 'The Sutarta plugin keeps a clone of a shared space git repo here.\n');
        writeMark(attemptFile(data, t), `${new Date().toISOString()}\n`);
        clearOldReports(data, t);
        runSelf([ENTRY, 'sync', '--start', data, t.url, t.id, token]);
      } catch (e) { return { error: messageOf(e) }; }
      /** @type {SyncResult|null} */
      let got = null;
      const read = () => {
        if (!got) { try { got = JSON.parse(fs.readFileSync(report, 'utf8')); removeFile(report); } catch { /* not yet */ } }
        return got;
      };
      // A room that failed before is not a first copy: the session doesn't wait for it.
      return { job: { first: !hasClone(dir) && !failedBefore, done: () => !!read(), result: () => { const r = read() || {}; return r.cloneError ? tellOnce(data, t, { cloneError: r.cloneError }) : r.error ? { error: r.error } : {}; } } };
    },
    // begin, waiting for it (up to `left` ms). { cloneError } | { pending } | { error } | {}.
    prepare({ left = 15000, source = 'startup' } = {}) {
      const b = this.begin({ source });
      if (!b.job) return b;
      const end = Date.now() + left;
      while (!b.job.done() && Date.now() < end) sleep(20);
      return b.job.done() ? b.job.result() : b.job.first ? { pending: true } : {};
    },
    // Before a project is added: a clone that is up to date. { dir } | { error, step: 'reach' | 'fetch' }.
    ensure() {
      const c = ensureClone(data, t);
      if (c.error) return { error: c.error, step: 'reach' };
      const p = pull(dir, { timeout: 10000 });
      if (p.error) return { error: p.error, step: 'fetch' };
      return { dir };
    },
    record: (message, opts = {}) => commit(dir, message, opts),
    send: (opts = {}) => push(dir, opts),
    sendLater: () => syncLater(dir),
    status() {
      if (!hasClone(dir)) { const f = failedWhy(data, t); return [f ? `  clone: failed (${f}); tried again at a session start after ten minutes` : '  clone: not made yet (it is made at the next session start)']; }
      const n = ahead(dir);
      let last = null;
      try { last = fs.statSync(path.join(dir, '.git', 'FETCH_HEAD')).mtime.toISOString(); } catch { /* never */ }
      return [`  clone: ${dir}`, `  last sync: ${last || 'never'}${n ? `, waiting to be pushed: ${n} commit(s)` : ''}`];
    },
  };
}
