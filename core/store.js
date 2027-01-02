// @ts-check
// The plugin's own store, and the only module that writes to disk (apart from node-path.cjs, which
// runs before the ES modules load). Every byte goes through the secret filter before it is written.
//
// Layout under the data root (host.dataRoot: the folder the host gives the plugin):
//   projects/<key>/project.json         where the project is, its origin and root commit
//   projects/<key>/memories/<id>.md     one file per memory (frontmatter + short body)
//   projects/<key>/state/<name>.json    small bookkeeping (flags already shown, breach counts, ...)
//   projects/<key>/sessions/<id>.json   per-session scratch, deleted after a few days
// Only what the host's own instruction files can't express is kept here, and never a copy of one of
// their lines: a stale copy would contradict the file it came from.

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serialize, parse } from './frontmatter.js';
import { redact, redactDeep, findSecrets, splitGuesses, CERTAIN, guardSecrets, storeSecrets } from './secrets.js';
import { localDate } from './render.js';
import { teamsFor, sanitize, appliesIn, pathsFor, forHost, inReach, TEXT_MAX } from './team.js';
import { dayOver } from './rules.js';
import { NOTE, joinedAt } from './machine.js';
import { foldsCase, foldsForm, spellingAt } from './disk.js';
import { takeOver } from './former.js';

/** @import { EnvEntry, EnvValue, Kind, Memory, Meta, MetaDraft, Project, ProjectFile, Room, ScanFile, ScanItem, SessionState, Baseline, SecretKind, SkippedItem, TeamMatch } from './types.js' */
/** @import { SendResult } from './transports/index.js' */
/** @import { Env } from './host.js' */

export const FORMAT = 1;
const SESSION_TTL_MS = 3 * 24 * 3600 * 1000;

// The folders of the hot file once more, as patterns for the runner, where the disk takes SRC/Footer.js for
// src/footer.js: a letter in either case, and * for what isn't plain ASCII.
/** @param {string[]} lines @param {string} root */
function otherSpellings(lines, root) {
  const as = spellingAt(root), cases = foldsCase(as), forms = foldsForm(as);
  return lines.filter((l) => l.startsWith('/') && (cases || (forms && /[^\x00-\x7f]/.test(l))))
    .map((l) => [...l].map((c) => (cases && /[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : /[\w/ .-]/.test(c) ? c : '*')).join(''))
    .map((p) => `~${p}\n~${p}/*\n`).join('');
}

/** A project whose memory a newer version wrote: a rule must not seem kept, or ended, when it isn't. */
export class ReadOnlyError extends Error { constructor() { super("this project's memory was written by a newer version of sutarta, so this one only reads it. Update sutarta, then run this again"); } }
export class SecretError extends Error {}
/** @param {unknown} e */
export const messageOf = (e) => (e instanceof Error ? e.message : String(e));
/** A system error's code (ENOENT, EEXIST, …). @param {unknown} e */
export const codeOf = (e) => (e instanceof Error && 'code' in e ? e.code : undefined);

/** @param {number} ms */
function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

/** @param {string} file @param {string} text */
function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

// The person's settings for sutarta, for a host whose plugins have none of their own (settings.json in the data folder).
/** trust: trust.js; only the person's own terminal writes it. @typedef {{ shared_space?: string, usage_stats?: boolean, trust?: { words?: boolean, agents?: string[], folder?: string } }} Settings */
const settingsFile = (/** @type {string} */ data) => path.join(data, 'settings.json');
/** null: there, but it can't be read. @param {string} data @returns {Settings|null} */
export const readSettings = (data) => (fs.existsSync(settingsFile(data)) ? readJson(settingsFile(data), null) : {});
/** @param {string|null} data @param {Settings} change @returns {import('./host.js').SaveResult} */
export function saveSettings(data, change) {
  const now = data && readSettings(data);
  if (!data || !now) return { error: "sutarta's settings file can't be read" };
  try { atomicWrite(settingsFile(data), JSON.stringify({ ...now, ...change }, null, 2) + '\n'); return { ok: true }; } catch (e) { return { error: messageOf(e) }; }
}

// What came in unmarked in the sessions of this data folder within the last day (trust.js), only while the option is on:
// one list for all projects, as the session that passes it on often sits in another.
const wordsFile = (/** @type {string} */ data) => path.join(data, 'words.json');
/** @param {string} data @returns {import('./trust.js').Word[]} */
export const readWords = (data) => { const l = readJson(wordsFile(data), /** @type {import('./trust.js').Word[]} */ ([])); return Array.isArray(l) ? l.filter((e) => e && typeof e.text === 'string' && typeof e.agent === 'string') : []; };
const wordsLock = (/** @type {string} */ data) => path.join(data, 'words.lock');
/** @param {string} data */
export const dropWords = (data) => dirLock(wordsLock(data), () => fs.rmSync(wordsFile(data), { force: true }));
/** @param {string} data @param {Store} store @param {(cur: import('./trust.js').Word[]) => import('./trust.js').Word[]} fn */
export const updateWords = (data, store, fn) => dirLock(wordsLock(data), () => { const l = fn(readWords(data)); if (l.length) store.safeWrite(wordsFile(data), `${JSON.stringify(l)}\n`); else fs.rmSync(wordsFile(data), { force: true }); });
/** In every session of every project: each turn as fn leaves it. @param {string} data @param {(turn: import('./types.js').Turn) => import('./types.js').Turn} fn */
export function forgetTurns(data, fn) {
  const all = path.join(data, 'projects'), names = (/** @type {string} */ dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
  for (const key of names(all)) {
    const dir = path.join(all, key, 'sessions');
    for (const f of names(dir).filter((n) => /(?<!\.lines)\.json$/.test(n))) {
      const file = path.join(dir, f), held = (/** @type {SessionState|null} */ s) => [s?.turn, s?.prev].some((t) => t?.word !== undefined || t?.sent !== undefined);
      if (!held(readJson(file, null))) continue;
      dirLock(path.join(all, key, '.lock'), () => {
        const s = readJson(file, /** @type {SessionState|null} */ (null));
        if (s && held(s)) atomicWrite(file, `${JSON.stringify({ ...s, ...(s.turn ? { turn: fn(s.turn) } : {}), ...(s.prev ? { prev: fn(s.prev) } : {}) })}\n`);
      });
    }
  }
}

/** What a file of our own holds: its shape is the caller's word for it. @template T @param {string} file @param {T} fallback @returns {T} */
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

export const LOCKED = 'store is locked';
// Who holds a lock: its process, and where that number means that process. Two machines on one shared disk may have the same
// name, so: this start of this machine and this container, or its network address. '': not known, so nobody is taken for gone.
let where = /** @type {string|null} */ (null);
function here() {
  if (where !== null) return where;
  let id = '';
  try {
    id = process.platform === 'linux' ? `${fs.readFileSync('/proc/sys/kernel/random/boot_id', 'utf8')} ${fs.readlinkSync('/proc/self/ns/pid')}`
      : Object.values(os.networkInterfaces()).flat().find((n) => n && !n.internal && /[1-9a-f]/.test(n.mac))?.mac || '';
  } catch { /* not known */ }
  return (where = id && shortHash(`${os.hostname()} ${id}`));
}
/** Was it left by a process of this machine that is gone? Not known: no. @param {string} owner */
function leftBehind(owner) {
  const [pid, , at] = owner.split('.');
  if (!at || at !== here() || !(Number(pid) > 0)) return false;
  try { process.kill(Number(pid), 0); return false; } catch (e) { return codeOf(e) === 'ESRCH'; }
}
// What another process on the same lock can cause: it was there, it had just gone. On macOS that can
// also be EINVAL (a file made in a folder that is being renamed); on Windows a file that another one reads gives EPERM or EACCES.
const PASSING = ['EEXIST', 'ENOTEMPTY', 'ENOENT', 'EINVAL', 'EBUSY', ...(process.platform === 'win32' ? ['EPERM', 'EACCES'] : [])];
/** @param {unknown} e */
const passing = (e) => PASSING.includes(String(codeOf(e)));
/** @param {string} lock */
const holder = (lock) => { try { return fs.readFileSync(path.join(lock, 'owner'), 'utf8'); } catch { return ''; } };
// Where a lock goes that someone left behind: a folder with its owner's name, which stays. So a lock is moved away once:
// whoever comes later with the same news finds the place taken, and the lock that is there by then is not touched.
/** @param {string} lock @param {string} owner */
const graveOf = (lock, owner) => `${lock}.stale.${shortHash(owner)}`;
/** Remove what a lock left beside it, if older than ms (a process that is late by a day is not to be expected). @param {string} lock @param {number} [ms] */
export function clearLock(lock, ms = 0) {
  const dir = path.dirname(lock), base = path.basename(lock);
  try {
    for (const f of fs.readdirSync(dir)) {
      if (!f.startsWith(`${base}.stale.`) && !f.startsWith(`${base}.new.`)) continue;
      const at = path.join(dir, f);
      try { if (Date.now() - fs.statSync(at).mtimeMs >= ms) fs.rmSync(at, { recursive: true, force: true }); } catch { /* another one did */ }
    }
  } catch { /* next time */ }
}
/** Move a lock away that was left behind. @param {string} lock @param {number} staleMs @param {() => boolean} put @returns {'taken'|'free'|''} '': it is someone's */
function moveAway(lock, staleMs, put) {
  const owner = holder(lock);
  let at = 0;
  try { at = fs.statSync(lock).mtimeMs; } catch { return ''; }
  const old = Date.now() - at > staleMs;
  if (!old && !leftBehind(owner)) return '';
  if (!owner && put()) return 'taken'; // empty: killed before its name was in it
  try {
    const now = new Date();
    fs.utimesSync(lock, now, now); // the age of the grave counts from here
    // Still the same one, now that its owner is known to be gone: so it won't leave by itself, only to that grave.
    if (holder(lock) !== owner) return '';
    fs.renameSync(lock, graveOf(lock, owner || String(at)));
  } catch { return ''; }
  clearLock(lock, 24 * 3600e3);
  return 'free';
}
// Run fn while holding a lock folder. One whose process is gone is taken at once; where that can't be told, one older than staleMs.
/** @template T @param {string} lock @param {() => T} fn @param {{ staleMs?: number, tries?: number }} [opts] @returns {T} */
export function dirLock(lock, fn, { staleMs = 10000, tries = 100 } = {}) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const me = `${process.pid}.${crypto.randomBytes(4).toString('hex')}.${here()}`, mine = `${lock}.new.${me}`;
  let since = 0;
  // The lock appears with its owner's name in it, in one step. That fails if there is one with a name in it.
  const put = () => {
    const now = new Date();
    since = now.getTime();
    fs.utimesSync(mine, now, now);
    try { fs.renameSync(mine, lock); } catch (e) { if (!passing(e)) throw e; return false; }
    // Again: asleep between the two (a laptop closed there), it would wake with a lock that looks left behind.
    // `since` stays the first one: another one may have found it stale just before this.
    try { const t = new Date(); fs.utimesSync(lock, t, t); } catch { /* the first time counts */ }
    return true;
  };
  try {
    fs.mkdirSync(mine);
    fs.writeFileSync(path.join(mine, 'owner'), me);
    for (let i = 0; ;) {
      let odd = null;
      try {
        // Versions up to 0.10.0 make the folder first and write the name then: never put ours over such an empty one.
        // (On Windows nothing is renamed over a folder, empty or not.)
        if (process.platform !== 'win32') fs.mkdirSync(lock);
        if (put()) break;
      } catch (e) {
        if (!passing(e)) throw e;
        if (codeOf(e) !== 'EEXIST') odd = e;
      }
      const got = moveAway(lock, staleMs, put);
      if (got === 'taken') break;
      if (got === 'free') continue;
      if (i++ > tries) throw odd || new Error(LOCKED);
      sleep(20);
    }
  } catch (e) { fs.rmSync(mine, { recursive: true, force: true }); throw e; }
  try { return fn(); } finally {
    // Release only our own lock: if it was taken over as stale, it is someone else's now. In one step too.
    const grave = graveOf(lock, me);
    for (let i = 0; i < 50 && holder(lock) === me; i++) {
      try { fs.renameSync(lock, grave); } catch (e) { if (!passing(e)) break; sleep(5); }
    }
    // Held so long that another one may just have found it stale: then the grave stays, as above.
    if (Date.now() - since < staleMs / 2) try { fs.rmSync(grave, { recursive: true, force: true }); } catch { /* cleared later */ }
  }
}

// Disk helpers for team mode (team.js): every write still passes the secret filter here.
// kinds: CERTAIN for what the agent already judged (a shared space's repos.json).
/** @param {string} file @param {string} text @param {EnvValue[]} [envValues] @param {SecretKind[]|null} [kinds] */
export function writeChecked(file, text, envValues = [], kinds = null) {
  if (findSecrets(text, { envValues, kinds }).length) throw new SecretError('refused: the text looks like it holds a secret');
  atomicWrite(file, text);
}
// A script git runs (check.js): executable.
/** @param {string} file @param {string} text */
export function writeScript(file, text) {
  if (findSecrets(text).length) throw new SecretError('refused: the script looks like it holds a secret');
  atomicWrite(file, text);
  fs.chmodSync(file, 0o755);
}
// One line appended to a trace file (SUTARTA_TRACE, for measuring the hooks): a line that would hold
// a secret is written without its `input`.
// known: fields that are ours and never secret (a transcript's path, a tool call's id: they look random),
// written as they are and left out of the check.
/** @param {string} file @param {Record<string, unknown>} obj @param {Record<string, unknown>} [known] */
export function appendTrace(file, obj, known = {}) {
  let line = JSON.stringify(obj);
  if (findSecrets(line).length) { const { input, ...rest } = obj; line = JSON.stringify({ ...rest, input: null }); if (findSecrets(line).length) return; }
  if (Object.keys(known).length) line = JSON.stringify({ ...JSON.parse(line), ...known });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, line + '\n');
}
// One line appended to a log of numbers (usage stats' hook times): past maxBytes, the older half goes.
/** @param {string} file @param {string} line @param {number} maxBytes */
export function appendCapped(file, line, maxBytes) {
  fs.appendFileSync(file, line + '\n');
  if (fs.statSync(file).size > maxBytes) {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    atomicWrite(file, lines.slice(-Math.floor(lines.length / 2)).join('\n') + '\n');
  }
}
// A rename, or (to another disk) a copy and then a delete. true when it is all at `to`.
/** @param {string} from @param {string} to */
export function moveDir(from, to) {
  try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); return true; } catch (e) {
    if (codeOf(e) !== 'EXDEV') return false;
  }
  try { fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); } catch { try { fs.rmSync(to, { recursive: true, force: true }); } catch { /* left */ } return false; }
  try { fs.rmSync(from, { recursive: true, force: true }); } catch { return false; }
  return true;
}
/** @param {string} dir */
export function removeDir(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* gone */ } }
// For the place that a person's agents share (machine.js): folders only they can open, and a rule's file copied as
// it is, read back and compared. One already there stays: it may have been changed since.
/** @param {string} dir */
export function privateDir(dir) {
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const s = fs.lstatSync(dir);
  if (s.isDirectory() && s.uid === process.getuid?.() && s.mode & 0o022) fs.chmodSync(dir, 0o700);
}
/** @param {string} from @param {string} to */
export function copyKept(from, to) {
  if (fs.existsSync(to)) return;
  const tmp = `${to}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.copyFileSync(from, tmp);
  if (!fs.readFileSync(tmp).equals(fs.readFileSync(from))) { fs.rmSync(tmp); throw new Error(`${from} could not be copied`); }
  fs.renameSync(tmp, to);
}
/** @param {string} file */
export function removeFile(file) { try { fs.rmSync(file, { force: true }); } catch { /* gone */ } }

// A memory's id: its local date and 8 random hex characters. A new id is checked under the lock, so
// two writers can't take the same one. Only id-shaped files are read (a sync tool's conflicted copy
// such as `20261209-1a2b3c4d (1).md` is left alone).
export const ID_RE = /^\d{8}-[0-9a-f]{8}$/;
const ID_FILE = /^\d{8}-[0-9a-f]{8}\.md$/;
export function newId(now = new Date()) {
  return localDate(now).replace(/-/g, '') + '-' + crypto.randomBytes(4).toString('hex');
}

/** @typedef {{ status?: 'active'|'ended'|null, kind?: string|string[]|null }} ListOptions */
/** The scan of one state of the folder. @typedef {{ key: string, all?: ScanItem[], active?: ScanItem[], bad?: string[], checked?: boolean }} Scan */
/**
 * @typedef {object} StoreOptions
 * @property {string} data
 * @property {Project} project
 * @property {EnvEntry[]} [envValues]
 * @property {EnvEntry[]} [guardValues]
 * @property {string|null} [memDir]
 * @property {string|null} [lockDir]
 * @property {number} [lockStaleMs]
 * @property {string|null} [indexDir]
 * @property {string|null} [hostName]
 * @property {string|null} [indexName]
 */
export class Store {
  // envValues: what the store itself must never hold (strict). guardValues: what may not go into the
  // project's instruction files (stock words like `postgres` allowed there).
  // memDir: where the memory files are (the team clone's memories/ for the team half, see openStore).
  // lockDir: the lock for writes (a shared folder's own .lock, which every agent on the machine uses);
  // lockStaleMs: how old that lock must be before it counts as left by a dead process (the git
  // transport holds its memory lock across a merge, longer than the default).
  // indexDir: where the scan index goes (a shared space's is one per data folder, whatever project reads it).
  // hostName: the agent this store writes for (stamped on what it writes; a memory `for` other hosts is left out).
  // indexName: what the scan index is called (a shared space's id), so a copied or moved data folder keeps it.
  /** @param {StoreOptions} opts */
  constructor({ data, project, envValues = [], guardValues = envValues, memDir = null, lockDir = null, lockStaleMs = 10000, indexDir = null, hostName = null, indexName = null }) {
    this.data = data;
    /** The environment with the shared space setting (openStore). @type {Env} */
    this.env = {};
    this.project = project;
    /** @type {string|undefined} */
    this.markKey = undefined;
    this.dir = path.join(data, 'projects', project.key);
    // The person works on the project with another agent too (machine.js): its rules, and when each came up, are
    // kept where both read them. The session's scratch and the rest of the state stay here.
    /** @type {import('./machine.js').Joined|null} */
    this.joined = null;
    /** This store holds the project's own rules, wherever they are kept. */
    this.own = !memDir;
    this.memDir = memDir || path.join(this.dir, 'memories');
    this.lockPath = lockDir || path.join(this.dir, '.lock');
    this.stateLock = this.lockPath;
    this.lockStaleMs = lockStaleMs;
    this.indexDir = indexDir || path.join(this.dir, 'cache');
    this.indexName = indexName ? `room-${String(indexName).replace(/[^A-Za-z0-9_-]/g, '_')}` : memDir ? shortHash(memDir) : 'own';
    this.hostName = hostName;
    // The shared spaces (rooms) that list this project, the best fit first: [{ store, dir, id, url,
    // name, names, transport, accepted, inFolder, push: 'later' | 'none' }]. team: the first, where
    // what is recorded for this project alone goes.
    /** @type {Room[]} */
    this.rooms = [];
    /** @type {Room|null} */
    this.team = null;
    /** The files of rules kept under the project's former key that couldn't be brought over yet (former.js). @type {import('./former.js').Left[]} */
    this.left = [];
    /** This store holds a shared space's memories. */
    this.shared = false;
    /** Check each memory file at the next scan. */
    this.deep = false;
    /** The project's folder as the host names it. @type {string|null} */
    this.alias = null;
    /** @type {Scan|undefined} */
    this._scan = undefined;
    /** @type {{ key: string|undefined, tkey: string, list: Memory[] }|undefined} */
    this._notes = undefined;
    this.envValues = envValues;
    this.guardValues = guardValues;
    // A store written by a newer version of the plugin is left alone: every write becomes a no-op.
    this.readOnly = (readJson(path.join(this.dir, 'project.json'), /** @type {ProjectFile} */ ({})).format || 0) > FORMAT;
    this.follow();
  }
  /** Go where the project's rules are kept, once they are shared. true: they have moved since this store was opened. */
  follow() {
    if (!this.own || this.joined || !(this.joined = joinedAt(this.data, this.project.key))) return false;
    this.memDir = path.join(this.joined.dir, 'memories');
    this.lockPath = path.join(this.joined.dir, '.lock');
    this.indexName = 'room-joined';
    this.readOnly ||= this.joined.format > FORMAT;
    this._scan = undefined;
    return true;
  }

  // --- filtering -------------------------------------------------------------------------------
  // kinds: CERTAIN for the kept rules, whose text the agent judged before it was saved (cli.js); everything else
  // here is written without anyone looking at it, so it loses all that may be a secret.
  /** @template T @param {T} value @param {SecretKind[]|null} [kinds] @returns {T} */
  clean(value, kinds = null) { return redactDeep(value, { envValues: this.envValues, kinds }).value; }
  /** @param {string} text @param {SecretKind[]|null} [kinds] */
  cleanText(text, kinds = null) { return redact(text, { envValues: this.envValues, kinds }).text; }
  /** @param {string} text @param {SecretKind[]|null} [kinds] */
  assertClean(text, kinds = null) {
    if (findSecrets(text, { envValues: this.envValues, kinds }).length) throw new SecretError('refused: the text still looks like it holds a secret');
  }
  // A string's fingerprint, to know it again without keeping it: keyed with a random key made once in the data
  // folder, so it can't be worked out from the string alone.
  /** @param {string} value */
  mark(value) {
    try { return crypto.createHmac('sha256', this.markKey ??= markKey(this.data)).update(value).digest('hex').slice(0, 12); } catch { return crypto.randomBytes(6).toString('hex'); } // no key: known to nobody
  }
  /** @param {string} file @param {string} text @param {SecretKind[]|null} [kinds] */
  safeWrite(file, text, kinds = null) {
    if (this.readOnly) return;
    this.assertClean(text, kinds);
    atomicWrite(file, text);
  }
  // Fields that steer the plugin (a hold's condition, a block's pattern) must never be half-redacted:
  // refuse the write instead of keeping "[removed]" where a condition was.
  /** @template T @param {T} meta @returns {T} */
  cleanMeta(meta) {
    const r = redactDeep(meta, { envValues: this.envValues, kinds: CERTAIN });
    if (r.removed) throw new SecretError('refused: a field holds a secret');
    return r.value;
  }

  // --- locking ---------------------------------------------------------------------------------
  /** @template T @param {() => T} fn @param {string} [lock] @returns {T} */
  withLock(fn, lock = this.lockPath) {
    fs.mkdirSync(this.dir, { recursive: true });
    return dirLock(lock, fn, { staleMs: this.lockStaleMs });
  }

  // For a change to a rule. Another agent's session may have begun to share the project's rules since this store was
  // opened. That happens under this lock (together.js), so once it is held, where they are is certain.
  /** @template T @param {() => T} fn @returns {T} */
  withRules(fn) {
    let moved = false;
    const r = this.withLock(() => ((moved = this.follow()) ? null : fn()));
    return moved ? this.withLock(fn) : /** @type {T} */ (r);
  }

  // --- project ---------------------------------------------------------------------------------
  saveProject() {
    if (this.readOnly) return;
    const file = path.join(this.dir, 'project.json');
    const prev = readJson(file, /** @type {ProjectFile} */ ({}));
    /** @type {ProjectFile} */
    const next = this.clean({ ...prev, ...this.project, format: FORMAT, first_seen: prev.first_seen || new Date().toISOString() });
    delete next.last_seen;
    delete next.was;
    if (JSON.stringify(prev, Object.keys(prev).sort()) !== JSON.stringify(next, Object.keys(next).sort())) {
      this.safeWrite(file, JSON.stringify(next, null, 2) + '\n');
    }
  }

  // --- memories --------------------------------------------------------------------------------
  /** @param {string} id */
  memoryFile(id) {
    if (!ID_RE.test(id)) throw new Error(`bad memory id: ${id}`);
    return path.join(this.memDir, id + '.md');
  }

  /** @param {MetaDraft} meta @param {string} [body] @returns {Memory} */
  write(meta, body = '') {
    if (this.hostName && !meta.host) meta = { ...meta, host: this.hostName };
    if (this.team && meta.audience === 'team' && !this.team.accepted) meta = { ...meta, audience: 'me' }; // not yet shared from this machine
    // A shared space in a folder stays on this machine: every memory of the project goes there, where
    // every agent reads it. In a git repo only what is shared does; the rest stays in this store.
    if (this.team && (meta.audience === 'team' || this.team.inFolder)) {
      const r = this.team.store.write({ ...meta, repo: this.team.name }, body);
      this.teamChanged(`add ${r.meta.kind} ${r.meta.id}`);
      return { ...r, team: true };
    }
    if (this.readOnly) throw new ReadOnlyError();
    const now = new Date();
    const full = this.cleanMeta(/** @type {Meta} */ ({
      format: FORMAT,
      id: meta.id || newId(now),
      status: 'active',
      audience: 'me',
      recorded_at: now.toISOString(),
      ...meta,
    }));
    const text = this.cleanText(String(body), CERTAIN).trim();
    if (text.length > TEXT_MAX) throw new Error(`a rule of ${text.length} characters is never cut to ${TEXT_MAX}`); // the command refuses it first
    return this.withRules(() => {
      if (this.readOnly) throw new ReadOnlyError();
      // An id that is taken: a new one is drawn again; one the caller gave (a move) is never overwritten.
      while (fs.existsSync(this.memoryFile(full.id))) {
        if (meta.id) throw new Error(`memory ${meta.id} already exists`);
        full.id = newId(now);
      }
      this.safeWrite(this.memoryFile(full.id), serialize(full, text), CERTAIN);
      return { meta: full, body: text };
    });
  }

  // A teammate's memory for this project, or null. On a machine that hasn't said yes to sharing this
  // project with that room, what this person changed in it (ended it, a breach) is kept here, over
  // the room's copy.
  /** @param {Memory|null} m @param {{ accepted?: boolean }|null} [room] @returns {Memory|null} */
  teamOverlay(m, room = this.team) {
    if (!m || !room || room.accepted) return m;
    /** @type {Partial<Meta>|null} */
    let o = null;
    try { o = this.getState('team-overlay', /** @type {Record<string, Partial<Meta>>} */ ({}))[m.meta.id]; } catch { /* none */ }
    return o ? { ...m, meta: { ...m.meta, ...o }, local: true } : m;
  }
  /** A shared space's memory, cleaned, with this machine's changes over it. @param {{ accepted?: boolean }} room @param {Memory} m @returns {Memory|null} */
  cleaned(room, m) { return this.teamOverlay(sanitize(m, this.envValues), room); }
  // A room's memory as this project reads it: cleaned, with this machine's changes over it, its paths
  // the ones for this repo (`<repo>:glob` → glob), and the room it came from. null when it doesn't
  // apply here or is for another agent.
  /** @param {Room} room @param {Memory|null} m @param {{ scoped?: boolean }} [opts] @returns {Memory|null} */
  fromRoom(room, m, { scoped = true } = {}) {
    if (!m || (scoped && !appliesIn(m.meta, room.names))) return null;
    const c = this.cleaned(room, m);
    if (!c || !forHost(c.meta, this.hostName)) return null;
    if (Array.isArray(c.meta.paths)) c.meta.paths = pathsFor(c.meta.paths, room.names);
    if (Array.isArray(c.meta.files)) c.meta.files = pathsFor(c.meta.files, room.names);
    c.room = room;
    return c;
  }
  // The room that holds memory `id` and applies it here, or null.
  /** @param {string} id */
  roomOf(id) {
    for (const r of this.rooms) { try { if (r.store.hasOwn(id) && this.fromRoom(r, r.store.read(id))) return r; } catch { /* not this one */ } }
    return null;
  }
  /** @param {string} id */
  teamRead(id) {
    const r = this.roomOf(id);
    return r ? this.fromRoom(r, r.store.read(id)) : null;
  }

  /** @param {string} id @returns {Memory|null} */
  read(id) {
    try {
      const { meta, body } = parse(fs.readFileSync(this.memoryFile(id), 'utf8'));
      return this.joined && !inReach(meta, this.hostName) ? null : { meta, body }; // one for the other agent alone
    } catch { return this.teamRead(id); }
  }

  // pre: a test on a memory as written, before a shared one is cleaned.
  /** @param {ListOptions & { pre?: (m: Memory) => boolean }} [opts] @returns {Memory[]} */
  list({ status = 'active', kind = null, pre = () => true } = {}) {
    const own = this.listOwn({ status, kind }).filter((m) => forHost(m.meta, this.hostName) && pre(m));
    if (!this.rooms.length) return own;
    // An overlay only ever ends a memory, so for the active ones the active files are enough.
    const seen = new Set(own.map((m) => m.meta.id));
    /** @type {Memory[]} */
    const shared = [];
    for (const r of this.rooms) {
      for (const m of r.store.listOwn({ status: status === 'active' ? 'active' : null, kind })) {
        if (seen.has(m.meta.id) || !pre(m)) continue;
        const c = this.fromRoom(r, m);
        if (!c || (status && c.meta.status !== status)) continue;
        seen.add(c.meta.id); shared.push(c);
      }
    }
    return own.concat(shared).sort((a, b) => (a.meta.id < b.meta.id ? -1 : 1));
  }

  // Notes for this project: its own, those its rooms keep for it (by repos or as its home), and those
  // recorded in every other repo a room lists, for all of them (the repos of one room are related: a UI
  // and its API, the servers they run on).
  // pre: a test on a note as written (before its text is cleaned), such as whether its topics match
  // what is being worked on: after years a room holds hundreds of notes, and only those are cleaned.
  // One whose last day has passed is left out here: the repo it is from ends it, maybe much later.
  /** @param {((m: Memory) => boolean)|null} [pre] @returns {Memory[]} */
  notes(pre = null) {
    if (pre) return this.notesNow(pre);
    const tkey = this.rooms.map((r) => r.store._scan?.key).join('|');
    if (this._notes && this._scan && this._notes.key === this._scan.key && this._notes.tkey === tkey) return this._notes.list;
    const list = this.notesNow();
    this._notes = { key: this._scan?.key, tkey, list };
    return list;
  }
  /** @param {((m: Memory) => boolean)|null} [pre] @returns {Memory[]} */
  notesNow(pre = null) {
    const own = this.list({ kind: 'note' }).filter((m) => !dayOver(m.meta) && (!pre || pre(m)));
    const seen = new Set(own.map((m) => m.meta.id));
    /** @type {Memory[]} */
    const others = [];
    for (const r of this.rooms) {
      for (const m of r.store.listOwn({ kind: 'note' })) {
        if (seen.has(m.meta.id) || dayOver(m.meta) || Array.isArray(m.meta.repos) || r.names.includes(m.meta.repo || '') || (pre && !pre(m))) continue;
        const c = this.fromRoom(r, m, { scoped: false });
        if (c && c.meta.status === 'active') { seen.add(c.meta.id); others.push(c); }
      }
    }
    return own.concat(others);
  }
  // Whether any note could reach this project, without cleaning one (for the hot-roots file): its
  // own, or a room's that names this repo in its repos or names none (those reach every listed repo).
  hasNotes() { return this.noteMetas().length > 0; }
  // The notes that may come up in this project (own, and those its rooms apply here).
  noteMetas() {
    return [...this.listOwn({ kind: 'note' }), ...this.rooms.flatMap((r) => r.store.listOwn({ kind: 'note' }).filter((m) => !Array.isArray(m.meta.repos) || appliesIn(m.meta, r.names)))].map((m) => m.meta).filter((m) => !dayOver(m));
  }

  /** @param {ListOptions} [opts] @returns {Memory[]} */
  listOwn({ status = 'active', kind = null } = {}) {
    /** @type {Memory[]} */
    const out = [];
    for (const { meta, body } of this.scan(status === 'active' ? 'active' : 'all')) {
      if (meta.format > FORMAT || meta.id === NOTE) continue; // written by a newer version: leave it alone; for older ones only
      if (status && meta.status !== status) continue;
      if (kind && (Array.isArray(kind) ? !kind.includes(meta.kind) : meta.kind !== kind)) continue;
      out.push({ meta: { ...meta }, body });
    }
    return out;
  }

  // Every memory file, parsed. After years there are thousands, and reading them all on every hook
  // gets slow, so what was parsed is kept in an index and reused while the folder is unchanged: the
  // plugin writes by renaming into the folder, and git replaces files the same way (a team clone's
  // .git/index is part of the key too). A file edited in place by hand is picked up at the next
  // session start, which checks each file's time and size (deep). An index that would hold a
  // secret is not written.
  /** @param {'all'|'active'} [which] @returns {ScanItem[]} */
  scan(which = 'all') {
    let st;
    try { st = fs.statSync(this.memDir); } catch { return []; }
    let git = '';
    try { git = String(fs.statSync(path.join(this.memDir, '..', '.git', 'index')).mtimeMs); } catch { /* not a clone */ }
    const key = `${st.mtimeMs}:${git}`;
    // A folder changed in the last two seconds may change again within the clock's resolution
    // (one second on some file systems): check each file then.
    const deep = this.deep || Date.now() - st.mtimeMs < 2000;
    // Two indexes: the active memories (what the hooks read) and all of them. After years most have
    // ended, so the hooks parse a fraction.
    // One deep pass per store per folder state: later listings in the same hook reuse it.
    this._scan = this._scan && this._scan.key === key ? this._scan : { key };
    const had = this._scan[which];
    if ((!deep || this._scan.checked) && had) return had;
    const base = path.join(this.indexDir, `scan-${this.indexName}`);
    if (!deep) {
      const c = readJson(`${base}.${which}.json`, /** @type {ScanFile|null} */ (null));
      // With a file that couldn't be read, look again: put right by its permissions, the folder hasn't changed.
      if (c && c.v === 3 && c.key === key && Array.isArray(c.items) && !c.bad?.length) { this._scan.bad = []; return (this._scan[which] = this.unskip(c.items)); }
    }
    const cached = readJson(`${base}.all.json`, /** @type {ScanFile|null} */ (null));
    const old = cached && cached.v === 3 && Array.isArray(cached.items) ? cached.items : null;
    let names;
    try { names = fs.readdirSync(this.memDir).filter((f) => ID_FILE.test(f)).sort(); } catch {
      // Closed, or a file in its place: what was last read of the rules holds, whenever the folder last changed (damage.js says so).
      const last = this.unskip(old || []);
      this._scan = { key, all: last, active: last.filter((i) => i.meta.status === 'active'), checked: true };
      return this._scan[which] || [];
    }
    const known = new Map((old || []).map((i) => [i.f, i]));
    /** @type {ScanItem[]} */
    const items = [];
    /** @type {string[]} */
    const bad = [];
    let changed = !old;
    for (const f of names) {
      const prev = known.get(f);
      /** @type {fs.Stats|null} */
      let s = null;
      try { s = fs.statSync(path.join(this.memDir, f)); } catch (e) {
        if (codeOf(e) === 'ENOENT') continue; // gone; anything else: it is there and can't be read
        bad.push(f);
        if (prev && !prev.skip) items.push(prev);
        continue;
      }
      if (prev && !prev.skip && prev.t === s.mtimeMs && prev.n === s.size) { items.push(prev); continue; }
      const m = this.parseFile(f, s);
      if (m === undefined) continue;
      // Unchanged and read all the same: the index doesn't keep one with a secret in it.
      if (m) { changed ||= !(prev && prev.t === s.mtimeMs && prev.n === s.size); items.push(m); continue; }
      bad.push(f);
      if (prev && !prev.skip) items.push(prev); // what was last read of it still holds
    }
    changed ||= items.length !== old?.length || bad.join() !== (cached?.bad || []).join();
    const active = items.filter((i) => i.meta.status === 'active');
    const now = { key, all: items, active, bad, checked: deep };
    this._scan = now;
    this.deep = false;
    // Nothing changed and the folder may still change: the index stays as it is (writing it means a
    // secret check of all of it). Once the folder has settled, it is written with the new key.
    if (!this.readOnly && (changed || (!deep && !(bad.length && cached?.key === key)))) {
      try {
        this.writeIndex(`${base}.all.json`, key, items, bad);
        this.writeIndex(`${base}.active.json`, key, active, bad);
      } catch { /* no index: read the files next time */ }
    }
    return now[which];
  }
  /** The files of the last scan that hold no rule that can be read (damage.js). @returns {string[]} */
  unread() { return this._scan?.bad || []; }
  // null: it can't be read, or is no rule; undefined: it is gone.
  /** @param {string} f @param {fs.Stats|null} [s] @returns {ScanItem|null|undefined} */
  parseFile(f, s = null) {
    try {
      s = s || fs.statSync(path.join(this.memDir, f));
      const m = parse(fs.readFileSync(path.join(this.memDir, f), 'utf8'));
      if (typeof m.meta.kind !== 'string' || typeof m.meta.status !== 'string') return null;
      return { f, t: s.mtimeMs, n: s.size, meta: m.meta, body: m.body };
    } catch (e) { return /** @type {NodeJS.ErrnoException} */ (e).code === 'ENOENT' ? undefined : null; }
  }
  // The index never holds a secret. A memory that would put one in it (a teammate's text with a value
  // of this project's .env) is kept in the index by name only and read from its file each time, so
  // one such memory doesn't make every hook read them all.
  /** @param {string} file @param {string} key @param {ScanItem[]} items @param {string[]} bad */
  writeIndex(file, key, items, bad) {
    try { this.safeWrite(file, JSON.stringify({ v: 3, key, items, ...(bad.length ? { bad } : {}) }), CERTAIN); return; } catch (e) { if (!(e instanceof SecretError)) throw e; }
    const safe = items.map((i) => (findSecrets(JSON.stringify(i), { envValues: this.envValues, kinds: CERTAIN }).length ? { f: i.f, t: i.t, n: i.n, skip: true } : i));
    this.safeWrite(file, JSON.stringify({ v: 3, key, items: safe, ...(bad.length ? { bad } : {}) }), CERTAIN);
  }
  /** @param {Array<ScanItem|SkippedItem>} items @returns {ScanItem[]} */
  unskip(items) {
    return items.flatMap((i) => { const m = i.skip ? this.parseFile(i.f) : i; return m ? [m] : []; });
  }

  // patch: the fields to change, or a function from the current fields to them (read under the lock,
  // so a count such as breaches isn't lost when two agents raise it at once).
  /** @param {string} id @param {Partial<Meta>|((cur: Meta) => Partial<Meta>)} patch @returns {Memory} */
  update(id, patch) {
    const room = !fs.existsSync(this.memoryFile(id)) ? this.roomOf(id) : null;
    if (room) {
      if (!room.accepted) { // not shared from this machine: the change stays here
        this.updateState('team-overlay', (cur) => {
          const was = this.teamRead(id);
          if (!was) throw new Error(`no memory ${id}`);
          const clean = this.cleanMeta(typeof patch === 'function' ? patch(was.meta) : patch);
          cur[id] = { ...(cur[id] || {}), ...clean };
        }, /** @type {Record<string, Partial<Meta>>} */ ({}));
        const now = this.teamRead(id);
        if (!now) throw new Error(`no memory ${id}`);
        return { ...now, local: true };
      }
      const r = room.store.update(id, patch);
      this.teamChanged(`${(typeof patch === 'function' ? r.meta : patch).status === 'ended' ? 'end' : 'update'} ${r.meta.kind} ${id}`, room);
      return { ...r, team: true, room };
    }
    return this.withRules(() => {
      const cur = this.read(id);
      if (!cur) throw new Error(`no memory ${id}`);
      if (this.readOnly || cur.meta.format > FORMAT) throw new ReadOnlyError();
      // The new fields must be clean (refused otherwise); what was stored before is redacted if a .env
      // value has since appeared in it, so a rule can always be ended.
      const meta = { ...this.clean(cur.meta, CERTAIN), ...this.cleanMeta(typeof patch === 'function' ? patch(cur.meta) : patch), id: cur.meta.id };
      const body = this.cleanText(cur.body, CERTAIN);
      // A teammate's rule is never rewritten with parts of it removed by this machine's .env.
      if (this.shared && (body !== cur.body || JSON.stringify(this.clean(cur.meta, CERTAIN)) !== JSON.stringify(cur.meta))) throw new SecretError('refused: this shared rule holds a value from this machine\'s .env');
      this.safeWrite(this.memoryFile(id), serialize(meta, body), CERTAIN);
      return { meta, body };
    });
  }

  /** @param {string} id @param {{ by?: string|null, why?: string|null }} opts */
  end(id, { by, why }) {
    return this.update(id, this.ending({ by, why }));
  }
  /** The same for one still in force. Did this call end it, and not another process at the same moment? @param {string} id @param {{ by: string, why: string }} opts */
  endActive(id, opts) {
    let mine = false;
    this.update(id, (cur) => { mine = cur.status === 'active'; return mine ? this.ending(opts) : {}; });
    return mine;
  }
  /** @param {{ by?: string|null, why?: string|null }} opts @returns {Partial<Meta>} */
  ending({ by, why }) {
    return { status: 'ended', ended_at: new Date().toISOString(), ended_by: by || null, ended_why: why || null, ...(this.hostName ? { ended_host: this.hostName } : {}) };
  }

  // Whether this store itself holds the memory (not a shared space's copy).
  /** @param {string} id */
  hasOwn(id) { try { return fs.existsSync(this.memoryFile(id)); } catch { return false; } }

  // A personal memory taken out (it moved to the team).
  /** @param {string} id */
  remove(id) {
    this.withRules(() => { if (this.readOnly) throw new ReadOnlyError(); fs.rmSync(this.memoryFile(id), { force: true }); });
  }

  // Record a change in the shared space (git: a commit); send it in the background unless the caller sends it itself.
  /** @param {string} what @param {Room|null} [room] @returns {SendResult} */
  teamChanged(what, room = this.team) {
    if (!room) return { error: 'no shared space lists this project' };
    /** @type {SendResult} */
    let r;
    // Busy (a sync in progress) or failing: the file stays in memories/ and the next sync commits it.
    const t = room.transport;
    try { r = t.record(`sutarta: ${what}`, { envValues: this.envValues, wait: room.push !== 'later' }); } catch (e) { r = { error: messageOf(e) }; }
    if (r.error && room.push === 'later') t.sendLater();
    room.lastCommit = r;
    if (!r.error && !r.nothing && room.push === 'later') t.sendLater();
    return r;
  }

  // --- small state -----------------------------------------------------------------------------
  /** Where a state is kept, and the lock for it. @param {string} name */
  stateAt(name) {
    const at = name === 'unused' && this.joined ? this.joined.dir : this.dir;
    return { file: path.join(at, 'state', name + '.json'), lock: at === this.dir ? this.stateLock : this.lockPath };
  }
  /** @template T @param {string} name @param {T} fallback @returns {T} */
  getState(name, fallback) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad state name');
    return readJson(this.stateAt(name).file, fallback);
  }
  /** @param {string} name @param {unknown} value */
  setState(name, value) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad state name');
    const kinds = name === 'team-overlay' ? CERTAIN : null; // fields of kept rules
    this.safeWrite(this.stateAt(name).file, JSON.stringify(this.clean(value, kinds)) + '\n', kinds);
  }
  // Read it, change it and write it in one locked step (hooks run in parallel). fn may mutate or return a new value.
  /** @template T @param {string} name @param {(cur: T) => T|void} fn @param {T} fallback @returns {T} */
  updateState(name, fn, fallback) {
    return this.withLock(() => {
      const cur = this.getState(name, fallback);
      const next = fn(cur) ?? cur;
      this.setState(name, next);
      return next;
    }, this.stateAt(name).lock);
  }

  // hot/<key>: the folders under which a file read in this project can bring something up, one per
  // line, so the host's hook runner starts Node only for those reads. Each line is a root this project
  // is read under (its root, and other spellings of it a session was opened in) joined with a prefix:
  // the whole root while a note can come up (pass null), else the fixed start of each hold's glob
  // (docs/legal/** → docs/legal). extra: more absolute prefixes (another repo's folders as read from
  // here). A line "*" means every read: a root the runner can't match as written in JSON, or more
  // lines than it should scan. on=false (or nothing to list) removes the file. The runner ignores an
  // empty file (what versions before this one wrote for "every read"); it is rewritten here.
  // State 'hot-extra' adds prefixes kept by the session start: other repos' hot folders as this project
  // reaches them (a link to a checkout), which the runner can't match by their real paths.
  // words: a read whose path holds one of them may bring a note up (a line "~<pattern>", matched by
  // the runner against the path in either case).
  /** @param {boolean} on @param {{ prefixes?: string[]|null, extra?: string[], words?: string[] }} [opts] */
  setHot(on, { prefixes = null, extra = [], words = [] } = {}) {
    if (this.readOnly) return;
    const f = path.join(this.data, 'hot', this.project.key);
    /** @type {string[]} */
    let kept = [];
    try { kept = this.getState('hot-extra', kept); } catch { /* none */ }
    if (Array.isArray(kept) && kept.length) { extra = [...extra, ...kept.filter((x) => typeof x === 'string')]; if (!on) { on = true; prefixes = []; } }
    if (!on) { if (fs.existsSync(f)) fs.rmSync(f, { force: true }); return; }
    let cur = null;
    try { cur = fs.readFileSync(f, 'utf8'); } catch { /* none yet */ }
    // Spellings seen before are kept while they exist (the sutarta command knows only the root; a hook knows both).
    const trim = (/** @type {string} */ r) => String(r).replace(/\/+$/, '') || '/';
    const known = this.getState('hot-roots', /** @type {string[]} */ ([]));
    const roots = [...new Set([...(Array.isArray(known) ? known : []), this.project.root, this.alias || ''].filter(Boolean).map(trim))].filter((r) => fs.existsSync(r)).slice(0, 8);
    if (JSON.stringify(roots) !== JSON.stringify(known)) { try { this.setState('hot-roots', roots); } catch { /* next time */ } }
    const rels = prefixes === null ? [''] : [...new Set(prefixes.map((p) => String(p).replace(/^\.?\/+/, '').replace(/\/+$/, '')))];
    const either = (/** @type {string} */ w) => `~*${[...w].map((c) => (/[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c)).join('')}*`;
    const lines = [...new Set([...roots.flatMap((r) => rels.map((p) => (p ? `${r}/${p}` : r))), ...extra.map(trim), ...words.filter((w) => /^[a-z0-9]+$/.test(w)).map(either)])];
    let text = lines.join('\n') + '\n';
    if (!lines.length) text = '*\n';
    if (lines.length > 32 || lines.some((r) => /["\\\u0000-\u001f]/.test(r)) || findSecrets(text).length) text = '*\n';
    else if (text !== '*\n') text += otherSpellings(lines, this.project.root);
    if (cur !== text) atomicWrite(f, text);
  }

  // The lines of this project's hot file ([] when it has none).
  hotLines() {
    try { return fs.readFileSync(path.join(this.data, 'hot', this.project.key), 'utf8').split('\n').filter(Boolean); } catch { return []; }
  }

  // --- per-session scratch ---------------------------------------------------------------------
  /** @param {string|null|undefined} sessionId */
  sessionFile(sessionId) {
    const safe = String(sessionId || 'none').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'none';
    return path.join(this.dir, 'sessions', safe + '.json');
  }
  /** @param {string|null|undefined} sessionId @returns {SessionState} */
  getSession(sessionId) { return readJson(this.sessionFile(sessionId), {}); }
  // The sweep baseline: per knowledge file (keyed by a hash of its path) its mtime, size and line
  // hashes. Hashes only, so it is written even when the store is read-only.
  /** @param {string|null|undefined} sessionId */
  baselineFile(sessionId) { return this.sessionFile(sessionId).replace(/\.json$/, '.lines.json'); }
  /** @param {string|null|undefined} sessionId @returns {Baseline} */
  getBaseline(sessionId) { return readJson(this.baselineFile(sessionId), {}); }
  /** @param {string|null|undefined} sessionId @param {Baseline} value */
  setBaseline(sessionId, value) {
    const text = JSON.stringify(value) + '\n';
    this.assertClean(text);
    atomicWrite(this.baselineFile(sessionId), text);
  }
  /** @param {string|null|undefined} sessionId @param {SessionState} value */
  setSession(sessionId, value) {
    this.safeWrite(this.sessionFile(sessionId), JSON.stringify(this.clean(value)) + '\n');
  }
  /** @param {string|null|undefined} sessionId @param {(cur: SessionState) => SessionState|void} fn */
  updateSession(sessionId, fn) {
    return this.withLock(() => {
      const cur = this.getSession(sessionId);
      const next = fn(cur) ?? cur;
      this.setSession(sessionId, next);
      return next;
    }, this.stateLock);
  }
  pruneSessions() {
    const dir = path.join(this.dir, 'sessions');
    let names;
    try { names = fs.readdirSync(dir); } catch { return; }
    const cutoff = Date.now() - SESSION_TTL_MS;
    for (const f of names) {
      try { if (fs.statSync(path.join(dir, f)).mtimeMs < cutoff) fs.rmSync(path.join(dir, f), { force: true }); } catch { /* gone */ }
    }
  }
}

// A short hash for ids that are not secrets but look random (prompt ids, file names): 12 hex characters
// pass the secret filter, a UUID or a 40-character SHA doesn't.
/** @param {unknown} value @param {number} [n] */
export function shortHash(value, n = 12) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, n);
}

// The project's identity (git common dir, origin, root commit) costs four git calls. The session start
// works it out and caches it; the other hooks read the cache.
/** @param {string} data @param {string} dir */
function identityFile(data, dir) { return path.join(data, 'cache', `id-${shortHash(dir, 16)}.json`); }
/** @param {string} data @param {string} dir */
export function readIdentity(data, dir) {
  const id = readJson(identityFile(data, dir), /** @type {Project|null} */ (null));
  return id && id.key && id.root ? id : null;
}
/** @param {string} data @param {string} dir @param {Project} project */
export function writeIdentity(data, dir, project) {
  const text = JSON.stringify(project) + '\n';
  if (findSecrets(text).length) return; // a project path that looks like a secret: just don't cache it
  atomicWrite(identityFile(data, dir), text);
}

// The lists a session's walks found (core/walk.js), kept for the session. A new one clears the files of
// sessions older than SESSION_TTL_MS.
/** @param {string} file @param {import('./walk.js').WalkLists} lists */
export function saveWalks(file, lists) {
  const text = JSON.stringify(lists) + '\n';
  if (findSecrets(text).length) return; // a path that looks like a secret: walked again instead
  if (!fs.existsSync(file)) {
    const dir = path.dirname(file);
    /** @type {string[]} */
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^walks-.+\.json$/.test(n)); } catch { /* none */ }
    for (const n of names) { try { if (Date.now() - fs.statSync(path.join(dir, n)).mtimeMs > SESSION_TTL_MS) fs.rmSync(path.join(dir, n), { force: true }); } catch { /* gone */ } }
  }
  atomicWrite(file, text);
}

// A line's fingerprint for the sweep baseline: the person's own lines are known by these, never kept.
/** @param {string} line */
export const lineHash = (line) => shortHash(String(line).replace(/\r$/, '').trim(), 10);

// The key of the marks (Store.mark): made once, by whichever hook gets there first. A UUID, as that passes the filter.
/** @param {string} data */
function markKey(data) {
  const file = path.join(data, 'mark-key');
  const read = () => { try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; } };
  const have = read();
  if (have) return have;
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(tmp, crypto.randomUUID() + '\n', { mode: 0o600 });
  try { fs.linkSync(tmp, file); } catch { /* another hook made it */ } finally { fs.rmSync(tmp, { force: true }); }
  const key = read();
  if (!key) throw new Error('no key');
  return key;
}

// Take the secrets out of a knowledge file, line by line, leaving alone the lines whose hash is in `keep`
// (the lines the file had before the agent touched it: the person's own). keep = null sweeps every line.
// Only what is certain goes; what may be a secret stays (guesses). Writes through a symlink. Returns what splitGuesses
// (secrets.js) does: { text, removed, lines, kinds, guesses }, or null when the file can't be read.
/** @param {string} file @param {EnvValue[]} envValues @param {Set<string>|null} [keep] */
export function sweepLines(file, envValues, keep = null) {
  let real, text;
  try { real = fs.realpathSync(file); text = fs.readFileSync(real, 'utf8'); } catch { return null; }
  if (text.includes('\u0000')) return null; // binary: not knowledge
  const r = splitGuesses(text, { envValues, skip: (l) => !!keep && keep.has(lineHash(l)) });
  if (r.removed) atomicWrite(real, r.text);
  return r;
}

// data: the data root (host.dataRoot). env: the environment with the shared space setting (host.env).
// hostName: the agent (host.name), stamped on what is written.
/** @typedef {{ data?: string|null, env?: Env, push?: 'later'|'none', hostName?: string|null }} OpenOptions */
/** @param {Project} project @param {OpenOptions} [opts] */
export function openStore(project, { data, env = process.env, push = 'later', hostName = null } = {}) {
  if (!data) throw new Error('the data folder is unknown');
  const envValues = storeSecrets(project.root), guardValues = guardSecrets(project.root);
  const left = takeOver(project, data);
  const store = new Store({ data, project, envValues, guardValues, hostName });
  store.env = env;
  store.left = left;
  // Each shared space that lists the project: a second store over its memories/. Sending memory to
  // a git repo needs the person's yes, given once per shared space on this machine (sutarta shared
  // accept, or connect); a folder stays on this machine, so being listed is the yes.
  /** @type {TeamMatch[]} */
  let found = [];
  try { found = teamsFor(project, data, env); } catch { /* an unreadable shared space: none for this session */ }
  if (found.length) {
    // A yes given before it was per shared space (per project, by connect) still counts, once.
    /** @type {string|null} */
    let old = null;
    try { old = store.getState('team', /** @type {{ id?: string }} */ ({})).id || null; } catch { /* none */ }
    store.rooms = found.map((t) => {
      const inFolder = !t.transport.leavesMachine;
      const shared = new Store({ data, project, envValues, guardValues, hostName, memDir: path.join(t.dir, 'memories'), lockDir: t.transport.lockPath, lockStaleMs: t.transport.lockStaleMs || 10000, indexDir: path.join(data, 'cache'), indexName: t.id });
      shared.shared = true;
      // Carried over once, then cleared: after `shared remove` and a new copy, it must not say yes again.
      if (!inFolder && old === t.id) {
        try { if (!roomYes(data, t.id)) markRoomAccepted(data, t.id); if (!store.readOnly) store.setState('team', {}); old = null; } catch { /* asked again */ }
      }
      const accepted = inFolder || roomYes(data, t.id, project.key);
      return { ...t, push, store: shared, accepted, inFolder };
    });
    store.team = store.rooms[0];
  }
  return store;
}

// Export lines appended to a shell file the host sources before the agent's shell commands, so the
// sutarta command finds this store there.
/** @param {string|null|undefined} file @param {Record<string, string|null|undefined>} vars @param {{ pathPrepend?: string|null }} [opts] */
export function writeEnvFile(file, vars, { pathPrepend = null } = {}) {
  if (!file) return;
  const q = (/** @type {string} */ v) => "'" + String(v).replace(/'/g, "'\\''") + "'";
  let cur = '';
  try { cur = fs.readFileSync(file, 'utf8'); } catch { /* new */ }
  const lines = Object.entries(vars).flatMap(([k, v]) => (v != null ? [`export ${k}=${q(v)}`] : []));
  if (pathPrepend) lines.push(`case ":$PATH:" in *:${q(pathPrepend)}:*) ;; *) export PATH=${q(pathPrepend)}:"$PATH" ;; esac`);
  const missing = lines.filter((l) => !cur.split('\n').includes(l));
  if (missing.length) fs.appendFileSync(file, (cur && !cur.endsWith('\n') ? '\n' : '') + missing.join('\n') + '\n');
}

// Whether the hook after a tool call needs Node in this session (run.sh skips it when this file is
// missing and the call's input gives no other reason): set when a call reaches a watched block or a
// moment rule, or a failure was noted this turn; cleared at the next prompt.
/** @param {string|null|undefined} data @param {string|null|undefined} sid @param {boolean} on */
export function setAfterFlag(data, sid, on) {
  const id = String(sid || '').replace(/[^A-Za-z0-9_-]/g, '');
  if (!data || !id) return;
  const f = path.join(data, 'after', id);
  if (!on) { removeFile(f); return; }
  if (fs.existsSync(f)) return;
  try { fs.mkdirSync(path.dirname(f), { recursive: true }); atomicWrite(f, '1\n'); } catch { /* Node runs after every call then */ }
}
// A convention or decision kept for this repo that this checkout placed or declined, kept on this
// machine per checkout (the room's `placed` is what others did; this checkout's files are the truth).
/** What this checkout did with a convention kept for it. @typedef {{ placed?: boolean, declined?: string, date?: string }} HereMark */
/** Per checkout root, then per memory id. @typedef {Record<string, Record<string, HereMark>>} PendingHere */
/** @param {Store} store @param {string} root @param {string} id @param {HereMark} what */
export function markHere(store, root, id, what) {
  store.updateState('pending-here', (cur) => ({ ...cur, [root]: { ...cur[root], [id]: { ...what, date: new Date().toISOString().slice(0, 10) } } }), /** @type {PendingHere} */ ({}));
}
// Whether the person said yes, on this machine, to keeping memories in the git room with this id. key: also for this
// project alone, by a yes given in another agent that shares its rules, for as long as it stands there.
/** @param {string} data @param {string} id @param {string} [key] */
export const roomYes = (data, id, key = '') => fs.existsSync(path.join(data, 'shared', String(id), 'accepted'))
  || (!!key && !!joinedAt(data, key)?.others.some((t) => Array.isArray(t.spaces) && t.spaces.some((s) => s.id === id && s.yes === true)));
// The person's yes, on this machine, to keeping memories in a git room (a rule said here for other
// repos goes there). A folder never leaves the machine: it needs none.
// setting: the yes is the location saved in the person's setting, so it goes when that does.
/** @param {string} data @param {string} id @param {{ setting?: boolean, address?: string }} [opts] address: kept when it can't be read as a plain one */
export function markRoomAccepted(data, id, { setting = false, address = '' } = {}) {
  if (!/^[0-9a-f]{6,32}$/.test(String(id))) throw new Error('bad room id');
  atomicWrite(path.join(data, 'shared', id, 'accepted'), `${new Date().toISOString()}\n${setting ? 'setting\n' : ''}${address ? `address ${JSON.stringify(address)}\n` : ''}`);
}
// The odd address a yes was given to ('' for a plain one).
/** @param {string} data @param {string} id @returns {string} */
export const yesAddress = (data, id) => { try { return JSON.parse(/^address (.*)$/m.exec(fs.readFileSync(path.join(data, 'shared', id, 'accepted'), 'utf8'))?.[1] || '""'); } catch { return ''; } };
/** @param {string} data @param {string} id */
const yesFromSetting = (data, id) => { try { return /^setting$/m.test(fs.readFileSync(path.join(data, 'shared', id, 'accepted'), 'utf8')); } catch { return false; } };
// The yeses that follow the person's setting, brought in line with it (places: the locations saved
// there now that need one): one for each, and none left for a location they took out, however it was first given.
/** @param {string} data @param {{ id: string, url: string, odd?: boolean }[]} places */
export function settingYeses(data, places) {
  const want = new Set(places.map((l) => l.id));
  /** @type {string[]} */
  let have = [];
  try { have = fs.readdirSync(path.join(data, 'shared')).filter((d) => /^[0-9a-f]{6,32}$/.test(d)); } catch { /* none yet */ }
  for (const id of have) if (!want.has(id) && yesFromSetting(data, id)) removeFile(path.join(data, 'shared', id, 'accepted'));
  for (const { id, url, odd } of places) if (!yesFromSetting(data, id) || (odd && yesAddress(data, id) !== url)) markRoomAccepted(data, id, { setting: true, address: odd ? url : '' });
}

// The rules that an agent on this machine was told stand beside others about the same thing (replace.js).
/** @param {string} data */
const doublesFile = (data) => path.join(data, 'doubles.json');
/** @param {string} data @returns {string[]} */
export const doublesTold = (data) => { const v = readJson(doublesFile(data), /** @type {string[]} */ ([])); return Array.isArray(v) ? v : []; };
/** @param {string} data @param {string[]} ids */
export function markDoubles(data, ids) { atomicWrite(doublesFile(data), JSON.stringify([...new Set([...doublesTold(data), ...ids])].slice(-2000)) + '\n'); }

// The first session after install: greeted once, never again. A data folder that already holds a
// memory (an earlier version's) needs no greeting. Bounded: at most 200 project folders looked at.
/** @param {string} data */
export const greeted = (data) => fs.existsSync(path.join(data, 'greeted'));
/** @param {string} data */
export function markGreeted(data) { atomicWrite(path.join(data, 'greeted'), new Date().toISOString() + '\n'); }
/** @param {string} data */
export function holdsMemories(data) {
  /** @type {string[]} */
  let projects = [];
  try { projects = fs.readdirSync(path.join(data, 'projects')).slice(0, 200); } catch { return false; }
  return projects.some((p) => { try { return fs.readdirSync(path.join(data, 'projects', p, 'memories')).some((f) => f.endsWith('.md')); } catch { return false; } });
}
