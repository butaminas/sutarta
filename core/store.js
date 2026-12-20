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
import path from 'node:path';
import { serialize, parse } from './frontmatter.js';
import { redact, redactDeep, findSecrets, guardSecrets, storeSecrets } from './secrets.js';
import { localDate } from './render.js';
import { teamsFor, sanitize, appliesIn, pathsFor, forHost, WORDS } from './team.js';

/** @import { EnvEntry, EnvValue, Kind, Memory, Meta, MetaDraft, Project, ProjectFile, Room, ScanFile, ScanItem, SessionState, Baseline, SkippedItem, TeamMatch } from './types.js' */
/** @import { SendResult } from './transports/index.js' */
/** @import { Env } from './host.js' */

export const FORMAT = 1;
const BODY_MAX = 600;
const SESSION_TTL_MS = 3 * 24 * 3600 * 1000;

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

// The lines of text that the file doesn't have yet.
/** @param {string} file @param {string} text */
function added(file, text) {
  let had;
  try { had = new Set(fs.readFileSync(file, 'utf8').split('\n')); } catch { return text; }
  return text.split('\n').filter((l) => !had.has(l)).join('\n');
}

/** What a file of our own holds: its shape is the caller's word for it. @template T @param {string} file @param {T} fallback @returns {T} */
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// Run fn while holding a lock folder. A lock older than staleMs was left by a process that died.
/** @template T @param {string} lock @param {() => T} fn @param {{ staleMs?: number, tries?: number }} [opts] @returns {T} */
export function dirLock(lock, fn, { staleMs = 10000, tries = 100 } = {}) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const me = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'owner'), me); break; } catch (e) {
      if (codeOf(e) !== 'EEXIST') throw e;
      try {
        if (Date.now() - fs.statSync(lock).mtimeMs > staleMs) {
          // Rename first: of two processes that saw the same stale lock, only one rename succeeds.
          const grave = `${lock}.stale.${process.pid}.${crypto.randomBytes(3).toString('hex')}`;
          try { fs.renameSync(lock, grave); fs.rmSync(grave, { recursive: true, force: true }); } catch { /* the other one won */ }
          continue;
        }
      } catch { continue; }
      if (i > tries) throw new Error('store is locked');
      sleep(20);
    }
  }
  try { return fn(); } finally {
    // Release only our own lock: if it was taken over as stale, it is someone else's now.
    try { if (fs.readFileSync(path.join(lock, 'owner'), 'utf8') === me) fs.rmSync(lock, { recursive: true, force: true }); } catch { /* gone */ }
  }
}

// Disk helpers for team mode (team.js): every write still passes the secret filter here.
/** @param {string} file @param {string} text @param {EnvValue[]} [envValues] */
export function writeChecked(file, text, envValues = []) {
  if (findSecrets(text, { envValues }).length) throw new SecretError('refused: the text looks like it holds a secret');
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
/** @param {string} file */
export function removeFile(file) { try { fs.rmSync(file, { force: true }); } catch { /* gone */ } }

// A memory's id: its local date and 8 random hex characters. A new id is checked under the lock, so
// two writers can't take the same one. Only id-shaped files are read (a sync tool's conflicted copy
// such as `20261209-1a2b3c4d (1).md` is left alone).
export const ID_RE = /^\d{8}-[0-9a-f]{8}$/;
const ID_FILE = /^\d{8}-[0-9a-f]{8}\.md$/;
// All direct reads, including rooms outside the current project, use the same host scope.
/** @param {string} dir @param {string} id @param {string|null} hostName @returns {Memory|null} */
export function readMemory(dir, id, hostName) {
  if (!ID_RE.test(id)) return null;
  try {
    const m = parse(fs.readFileSync(path.join(dir, id + '.md'), 'utf8'));
    return forHost(m.meta, hostName) ? m : null;
  } catch { return null; }
}

export function newId(now = new Date()) {
  return localDate(now).replace(/-/g, '') + '-' + crypto.randomBytes(4).toString('hex');
}

/** @typedef {{ status?: 'active'|'ended'|null, kind?: string|string[]|null }} ListOptions */
/** The scan of one state of the folder. @typedef {{ key: string, all?: ScanItem[], active?: ScanItem[], checked?: boolean }} Scan */
/**
 * @typedef {object} StoreOptions
 * @property {string} data
 * @property {Project} project
 * @property {EnvEntry[]} [envValues]
 * @property {EnvEntry[]} [guardValues]
 * @property {EnvEntry[]} [ownValues]   this checkout's own, for what a shared rule does (team.js sanitize)
 * @property {string|null} [memDir]
 * @property {string|null} [lockDir]
 * @property {number} [lockStaleMs]
 * @property {string|null} [indexDir]
 * @property {string|null} [hostName]
 * @property {string|null} [indexName]
 */
// A memory as it is read and printed: the words about it cleaned where the record says so (masked).
// What steers it stays as stored; print those with printed() (text.js).
/** @param {Memory} m @returns {Memory} */
function asRead(m) {
  const masked = m.meta.masked;
  if (!masked) return m;
  const meta = /** @type {Record<string, unknown>} */ ({ ...m.meta });
  for (const [k, v] of Object.entries(masked)) if (WORDS.has(k)) meta[k] = v;
  return { ...m, meta: /** @type {Meta} */ (meta), body: typeof masked.body === 'string' ? masked.body : m.body };
}

// Session fields that hold only ids, hashes and counts the plugin made itself: no one's words.
const OWN_FIELDS = ['refused', 'told', 'notes', 'endedTold', 'pending', 'crons', 'lines', 'prev', 'version', 'restartTold', 'after_cleared'];
// A sealed string: the cleaned words, then a keyed hash of what they were (Store.seal).
const SEALED = /\u0001[0-9a-f]{16}$/;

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
  constructor({ data, project, envValues = [], guardValues = envValues, ownValues = envValues, memDir = null, lockDir = null, lockStaleMs = 10000, indexDir = null, hostName = null, indexName = null }) {
    this.data = data;
    this.project = project;
    this.dir = path.join(data, 'projects', project.key);
    this.memDir = memDir || path.join(this.dir, 'memories');
    this.lockPath = lockDir || path.join(this.dir, '.lock');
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
    /** This store holds a shared space's memories. */
    this.shared = false;
    /** Check each memory file at the next scan. */
    this.deep = false;
    /** The project's folder as the host names it. @type {string|null} */
    this.alias = null;
    /** @type {Scan|undefined} */
    this._scan = undefined;
    /** Rules a move was refused for, read on first use. @type {Set<string>|undefined} */
    this.kept = undefined;
    /** The key of seal(), read on first use. @type {string|undefined} */
    this.key = undefined;
    /** @type {{ key: string|undefined, tkey: string, list: Memory[] }|undefined} */
    this._notes = undefined;
    this.envValues = envValues;
    this.guardValues = guardValues;
    this.ownValues = ownValues;
    // A store written by a newer version of the plugin is left alone: every write becomes a no-op.
    this.readOnly = (readJson(path.join(this.dir, 'project.json'), /** @type {ProjectFile} */ ({})).format || 0) > FORMAT;
  }

  // --- filtering -------------------------------------------------------------------------------
  /** @template T @param {T} value @returns {T} */
  clean(value) { return redactDeep(value, { envValues: this.envValues }).value; }
  /** @param {string} text */
  cleanText(text) { return redact(text, { envValues: this.envValues }).text; }
  // A session record keeps no secret, and a check still has to know a command or a path it saw: where
  // cleaning changes it, what is kept is the cleaned text and a keyed hash of the words as they were.
  // same() hashes the words asked about, so the answer doesn't depend on what .env holds now.
  /** @param {string} text */
  seal(text) {
    if (SEALED.test(text)) return text;
    const c = this.cleanText(text);
    return c === text ? text : `${c}\u0001${this.mac(text)}`;
  }
  /** @param {string} kept @param {string} live */
  same(kept, live) { return kept === live || (SEALED.test(kept) && kept.endsWith(`\u0001${this.mac(live)}`)); }
  // One key for the data folder, so that every store over it reads the others' records.
  /** @param {string} text */
  mac(text) {
    const file = path.join(this.data, 'seal.key');
    if (!this.key) {
      try { this.key = fs.readFileSync(file, 'utf8'); } catch {
        fs.mkdirSync(this.data, { recursive: true });
        try { fs.writeFileSync(file, crypto.randomBytes(32).toString('hex'), { flag: 'wx', mode: 0o600 }); } catch { /* another hook made it */ }
        this.key = fs.readFileSync(file, 'utf8');
      }
    }
    return crypto.createHmac('sha256', this.key).update(text).digest('hex').slice(0, 16);
  }
  /** @param {string} text */
  assertClean(text) {
    if (findSecrets(text, { envValues: this.envValues }).length) throw new SecretError('refused: the text still looks like it holds a secret');
  }
  // rewrite: the file is there already; only the lines it doesn't have yet are checked.
  /** @param {string} file @param {string} text @param {{ rewrite?: boolean }} [opts] */
  safeWrite(file, text, { rewrite = false } = {}) {
    if (this.readOnly) return;
    this.assertClean(rewrite ? added(file, text) : text);
    atomicWrite(file, text);
  }
  // Fields that steer the plugin (a hold's condition, a block's pattern) must never be half-redacted:
  // refuse the write instead of keeping "[removed]" where a condition was.
  /** @template T @param {T} meta @returns {T} */
  cleanMeta(meta) {
    const r = redactDeep(meta, { envValues: this.envValues });
    if (r.removed) throw new SecretError('refused: a field holds what looks like a secret');
    return r.value;
  }

  // --- locking ---------------------------------------------------------------------------------
  /** @template T @param {() => T} fn @returns {T} */
  withLock(fn) {
    fs.mkdirSync(this.dir, { recursive: true });
    return dirLock(this.lockPath, fn, { staleMs: this.lockStaleMs });
  }

  // --- project ---------------------------------------------------------------------------------
  saveProject() {
    if (this.readOnly) return;
    const file = path.join(this.dir, 'project.json');
    const prev = readJson(file, /** @type {ProjectFile} */ ({}));
    /** @type {ProjectFile} */
    const next = this.clean({ ...prev, ...this.project, format: FORMAT, first_seen: prev.first_seen || new Date().toISOString() });
    delete next.last_seen;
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
    const now = new Date();
    const full = this.cleanMeta(/** @type {Meta} */ ({
      format: FORMAT,
      id: meta.id || newId(now),
      status: 'active',
      audience: 'me',
      recorded_at: now.toISOString(),
      ...meta,
    }));
    let text = this.cleanText(String(body)).trim();
    if (text.length > BODY_MAX) text = text.slice(0, BODY_MAX - 1).trimEnd() + '…';
    return this.withLock(() => {
      // An id that is taken: a new one is drawn again; one the caller gave (a move) is never overwritten.
      while (fs.existsSync(this.memoryFile(full.id))) {
        if (meta.id) throw new Error(`memory ${meta.id} already exists`);
        full.id = newId(now);
      }
      this.safeWrite(this.memoryFile(full.id), serialize(full, text));
      return { meta: full, body: text };
    });
  }

  // A teammate's memory for this project, or null. On a machine that hasn't said yes to sharing this
  // project with that room, what this person changed in it (ended it, a breach) is kept here, over
  // the room's copy.
  /** @param {Memory|null} m @param {Room|null} [room] @returns {Memory|null} */
  teamOverlay(m, room = this.team) {
    if (!m || !room || room.accepted) return m;
    /** @type {Partial<Meta>|null} */
    let o = null;
    try {
      const all = this.getState('team-overlay', /** @type {Record<string, Partial<Meta>>} */ ({}));
      o = all[`${room.id}/${m.meta.id}`] || all[m.meta.id];
    } catch { /* none */ }
    return o ? { ...m, meta: { ...m.meta, ...o }, local: true } : m;
  }
  // A room's memory as this project reads it: cleaned, with this machine's changes over it, its paths
  // the ones for this repo (`<repo>:glob` → glob), and the room it came from. null when it doesn't
  // apply here or is for another agent.
  /** @param {Room} room @param {Memory|null} m @param {{ scoped?: boolean }} [opts] @returns {Memory|null} */
  fromRoom(room, m, { scoped = true } = {}) {
    if (!m || (scoped && !appliesIn(m.meta, room.names))) return null;
    const c = this.teamOverlay(sanitize(m, this.envValues, this.ownValues), room);
    if (!c || !forHost(c.meta, this.hostName)) return null;
    for (const at of [c.meta, c.meta.masked]) {
      if (at && Array.isArray(at.paths)) at.paths = pathsFor(at.paths, room.names);
      if (at && Array.isArray(at.files)) at.files = pathsFor(at.files, room.names);
    }
    c.room = room;
    return c;
  }
  // The room that holds memory `id` and applies it here, or null.
  /** @param {string} id */
  roomOf(id) {
    for (const r of this.rooms) { try { if (this.fromRoom(r, r.store.read(id))) return r; } catch { /* not this one */ } }
    return null;
  }
  /** @param {string} id */
  teamRead(id) {
    const r = this.roomOf(id);
    return r ? this.fromRoom(r, r.store.read(id)) : null;
  }

  /** @param {string} id @returns {Memory|null} */
  read(id) {
    const own = readMemory(this.memDir, id, this.hostName);
    return own ? this.shown(own) : this.teamRead(id);
  }

  /** @param {ListOptions} [opts] @returns {Memory[]} */
  list({ status = 'active', kind = null } = {}) {
    const own = this.listOwn({ status, kind });
    if (!this.rooms.length) return own;
    // An overlay only ever ends a memory, so for the active ones the active files are enough.
    const seen = new Set(own.map((m) => m.meta.id));
    /** @type {Memory[]} */
    const shared = [];
    for (const r of this.rooms) {
      for (const m of r.store.listOwn({ status: status === 'active' ? 'active' : null, kind })) {
        if (seen.has(m.meta.id)) continue;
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
    const own = this.list({ kind: 'note' }).filter((m) => !pre || pre(m));
    const seen = new Set(own.map((m) => m.meta.id));
    /** @type {Memory[]} */
    const others = [];
    for (const r of this.rooms) {
      for (const m of r.store.listOwn({ kind: 'note' })) {
        if (seen.has(m.meta.id) || Array.isArray(m.meta.repos) || r.names.includes(m.meta.repo || '') || (pre && !pre(m))) continue;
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
    return [...this.listOwn({ kind: 'note' }), ...this.rooms.flatMap((r) => r.store.listOwn({ kind: 'note' }).filter((m) => !Array.isArray(m.meta.repos) || appliesIn(m.meta, r.names)))].map((m) => m.meta);
  }

  /** @param {ListOptions} [opts] @returns {Memory[]} */
  listOwn({ status = 'active', kind = null } = {}) {
    /** @type {Memory[]} */
    const out = [];
    for (const { meta, body } of this.scan(status === 'active' ? 'active' : 'all')) {
      if (!forHost(meta, this.hostName)) continue;
      if (meta.format > FORMAT) continue; // written by a newer version: leave it alone
      if (status && meta.status !== status) continue;
      if (kind && (Array.isArray(kind) ? !kind.includes(meta.kind) : meta.kind !== kind)) continue;
      out.push(this.shown({ meta: { ...meta }, body }));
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
      if (c && c.v === 3 && c.key === key && Array.isArray(c.items)) return (this._scan[which] = this.unskip(c.items));
    }
    const cached = readJson(`${base}.all.json`, /** @type {ScanFile|null} */ (null));
    const old = cached && cached.v === 3 && Array.isArray(cached.items) ? cached.items : null;
    let names;
    try { names = fs.readdirSync(this.memDir).filter((f) => ID_FILE.test(f)).sort(); } catch { return []; }
    const known = new Map((old || []).map((i) => [i.f, i]));
    /** @type {ScanItem[]} */
    const items = [];
    let changed = !old || names.length !== old.length;
    for (const f of names) {
      let s;
      try { s = fs.statSync(path.join(this.memDir, f)); } catch { changed = true; continue; }
      const prev = known.get(f);
      if (prev && !prev.skip && prev.t === s.mtimeMs && prev.n === s.size) { items.push(prev); continue; }
      changed = true;
      const m = this.parseFile(f, s);
      if (m) items.push(m);
    }
    const active = items.filter((i) => i.meta.status === 'active');
    const now = { key, all: items, active, checked: deep };
    this._scan = now;
    this.deep = false;
    // Nothing changed and the folder may still change: the index stays as it is (writing it means a
    // secret check of all of it). Once the folder has settled, it is written with the new key.
    if (!this.readOnly && !(deep && !changed)) {
      try {
        this.writeIndex(`${base}.all.json`, key, items);
        this.writeIndex(`${base}.active.json`, key, active);
      } catch { /* no index: read the files next time */ }
    }
    return now[which];
  }
  /** @param {string} f @param {fs.Stats|null} [s] @returns {ScanItem|null} */
  parseFile(f, s = null) {
    try {
      s = s || fs.statSync(path.join(this.memDir, f));
      const m = parse(fs.readFileSync(path.join(this.memDir, f), 'utf8'));
      return { f, t: s.mtimeMs, n: s.size, meta: m.meta, body: m.body };
    } catch { return null; } // unreadable: left out
  }
  // The index never holds a secret. A memory that would put one in it (a teammate's text with a value
  // of this project's .env) is kept in the index by name only and read from its file each time, so
  // one such memory doesn't make every hook read them all.
  /** @param {string} file @param {string} key @param {ScanItem[]} items */
  writeIndex(file, key, items) {
    try { this.safeWrite(file, JSON.stringify({ v: 3, key, items })); return; } catch (e) { if (!(e instanceof SecretError)) throw e; }
    const safe = items.map((i) => (findSecrets(JSON.stringify(i), { envValues: this.envValues }).length ? { f: i.f, t: i.t, n: i.n, skip: true } : i));
    this.safeWrite(file, JSON.stringify({ v: 3, key, items: safe }));
  }
  /** @param {Array<ScanItem|SkippedItem>} items @returns {ScanItem[]} */
  unskip(items) {
    return items.flatMap((i) => { const m = i.skip ? this.parseFile(i.f) : i; return m ? [m] : []; });
  }

  // patch: the fields to change, or a function from the current fields to them (read under the lock,
  // so a count such as breaches isn't lost when two agents raise it at once).
  // at: the room the memory was read from. Another room may hold a file with the same id.
  /** @param {string} id @param {Partial<Meta>|((cur: Meta) => Partial<Meta>)} patch @param {Room|null} [at] @returns {Memory} */
  update(id, patch, at = null) {
    const room = at || (this.rooms.length && !this.hasOwn(id) ? this.roomOf(id) : null);
    if (room) {
      if (!room.accepted) { // not shared from this machine: the change stays here
        const read = () => this.fromRoom(room, room.store.read(id));
        // Two rooms with this id: the change is kept for this room's only.
        const key = this.rooms.filter((r) => r.store.read(id)).length > 1 ? `${room.id}/${id}` : id;
        this.updateState('team-overlay', (cur) => {
          const was = read();
          if (!was) throw new Error(`no memory ${id}`);
          const clean = this.cleanMeta(typeof patch === 'function' ? patch(was.meta) : patch);
          cur[key] = { ...(cur[key] || {}), ...clean };
        }, /** @type {Record<string, Partial<Meta>>} */ ({}));
        const now = read();
        if (!now) throw new Error(`no memory ${id}`);
        return { ...now, local: true };
      }
      const r = room.store.update(id, patch);
      this.teamChanged(`${typeof patch !== 'function' && patch.status === 'ended' ? 'end' : 'update'} ${r.meta.kind} ${id}`, room);
      return { ...r, team: true, room };
    }
    return this.withLock(() => {
      const cur = readMemory(this.memDir, id, this.hostName);
      if (!cur) throw new Error(`no memory ${id}`);
      if (cur.meta.format > FORMAT) throw new Error(`memory ${id} was written by a newer version`);
      // A teammate's note that holds a value of this machine's .env is left as it is, as 0.3.0 left it.
      if (this.shared && cur.meta.kind === 'note' && (this.cleanText(cur.body) !== cur.body || JSON.stringify(this.clean(cur.meta)) !== JSON.stringify(cur.meta))) throw new SecretError('refused: this shared note holds a value from this machine\'s .env');
      // Only the new fields are checked (refused otherwise). What is stored is never rewritten, whatever
      // has since turned out to be secret: a rule of the person's own keeps its words and paths, and can
      // still be ended.
      const change = this.cleanMeta(typeof patch === 'function' ? patch(cur.meta) : patch);
      const meta = { ...cur.meta, ...change, id: cur.meta.id };
      // A shared space's files are cleaned as they are read (team.js sanitize).
      const masked = this.shared ? null : this.maskOf(meta, cur.body, Object.keys(change));
      if (masked) meta.masked = masked; else delete meta.masked;
      this.safeWrite(this.memoryFile(id), serialize(meta, cur.body), { rewrite: true });
      // What is returned gets printed, so it is cleaned.
      return this.shared ? { meta: this.clean(meta), body: this.cleanText(cur.body) } : asRead({ meta, body: cur.body });
    });
  }

  // A rule whose move was refused is shown as 0.3.0 showed the copy it made: cleaned, for as long as
  // .env holds the value. Only its id is kept for that; the rule itself is not touched.
  /** @param {Memory} m @returns {Memory} */
  shown(m) {
    if (!this.shared) {
      this.kept = this.kept || new Set(this.getState('move-refused', /** @type {string[]} */ ([])));
      const masked = this.kept.has(m.meta.id) ? this.maskOf(m.meta, m.body, []) : null;
      if (masked) return asRead({ ...m, meta: { ...m.meta, masked } });
    }
    return asRead(m);
  }
  /** @param {string} id */
  keptFromMoving(id) {
    this.kept = new Set(this.updateState('move-refused', (cur) => [...new Set([...cur, id])], /** @type {string[]} */ ([])));
  }

  // What this change would have made of the record had it rewritten it, where that differs: printed in
  // place of the stored words from now on. Once cleaned, a field stays so.
  /** @param {Meta} meta @param {string} body @param {string[]} changed @returns {Record<string, unknown>|null} */
  maskOf(meta, body, changed) {
    const was = meta.masked || {};
    /** @type {Record<string, unknown>} */
    const out = {};
    for (const [k, v] of Object.entries(meta)) {
      if (k === 'masked') continue;
      const c = this.clean(!changed.includes(k) && Object.hasOwn(was, k) ? was[k] : v);
      if (JSON.stringify(c) !== JSON.stringify(v)) out[k] = c;
    }
    const text = this.cleanText(typeof was.body === 'string' ? was.body : body);
    if (text !== body) out.body = text;
    return Object.keys(out).length ? out : null;
  }

  /** @param {string} id @param {{ by?: string|null, why?: string|null }} opts @param {Room|null} [at] */
  end(id, { by, why }, at = null) {
    return this.update(id, { status: 'ended', ended_at: new Date().toISOString(), ended_by: by || null, ended_why: why || null, ...(this.hostName ? { ended_host: this.hostName } : {}) }, at);
  }

  // Whether this store itself holds the memory (not a shared space's copy).
  /** @param {string} id */
  hasOwn(id) { return !!readMemory(this.memDir, id, this.hostName); }

  // A filtered listing cannot prove the whole room is ours. Count only visible rules,
  // but refuse removal if any file is outside this host's scope or cannot be checked.
  roomSummary() {
    let active = 0, ended = 0, removable = true;
    try {
      for (const f of fs.readdirSync(this.memDir)) {
        if (!ID_FILE.test(f)) continue;
        const m = readMemory(this.memDir, f.slice(0, -3), this.hostName);
        if (!m) removable = false;
        else if (m.meta.status === 'active') active++;
        else ended++;
      }
    } catch (e) { removable = codeOf(e) === 'ENOENT'; }
    return { active, ended, removable };
  }

  // A personal memory taken out (it moved to the team).
  /** @param {string} id */
  remove(id) {
    if (this.readOnly) return;
    this.withLock(() => { if (this.hasOwn(id)) fs.rmSync(this.memoryFile(id), { force: true }); });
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
  /** @template T @param {string} name @param {T} fallback @returns {T} */
  getState(name, fallback) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad state name');
    return readJson(path.join(this.dir, 'state', name + '.json'), fallback);
  }
  /** @param {string} name @param {unknown} value */
  setState(name, value) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad state name');
    const file = path.join(this.dir, 'state', name + '.json');
    const write = (/** @type {unknown} */ v) => { if (!this.readOnly) atomicWrite(file, JSON.stringify(v) + '\n'); };
    // A teammate's memory as this machine changed it: memory text, checked on the way in (cleanMeta)
    // and not rewritten after.
    if (name === 'team-overlay') return write(value);
    // A folder that would have to be cleaned is kept as "every folder" (setHot).
    if ((name === 'hot-extra' || name === 'hot-roots') && Array.isArray(value)) return write(value.map((p) => (this.cleanText(String(p)) === p ? p : '*')));
    // k and t are hashes; r is a sentence that names the branch.
    if (name === 'branches') return write(Object.fromEntries(Object.entries(/** @type {Record<string, { r: string|null }>} */ (value)).map(([id, e]) => [id, { ...e, r: e.r && this.cleanText(e.r) }])));
    this.safeWrite(file, JSON.stringify(this.clean(value)) + '\n');
  }
  // Read it, change it and write it in one locked step (hooks run in parallel). fn may mutate or return a new value.
  /** @template T @param {string} name @param {(cur: T) => T|void} fn @param {T} fallback @returns {T} */
  updateState(name, fn, fallback) {
    return this.withLock(() => {
      const cur = this.getState(name, fallback);
      const next = fn(cur) ?? cur;
      this.setState(name, next);
      return next;
    });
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
    const every = Array.isArray(known) && known.includes('*');
    const roots = [...new Set([...(Array.isArray(known) ? known : []), this.project.root, this.alias || ''].filter(Boolean).map(trim))].filter((r) => fs.existsSync(r)).slice(0, 8);
    if (JSON.stringify(roots) !== JSON.stringify(known)) { try { this.setState('hot-roots', roots); } catch { /* next time */ } }
    const rels = prefixes === null ? [''] : [...new Set(prefixes.map((p) => String(p).replace(/^\.?\/+/, '').replace(/\/+$/, '')))];
    const either = (/** @type {string} */ w) => `~*${[...w].map((c) => (/[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c)).join('')}*`;
    const lines = [...new Set([...roots.flatMap((r) => rels.map((p) => (p ? `${r}/${p}` : r))), ...extra.map(trim), ...words.filter((w) => /^[a-z0-9]+$/.test(w)).map(either)])];
    let text = lines.join('\n') + '\n';
    if (!lines.length) text = '*\n';
    if (every || lines.includes('*') || lines.length > 32 || lines.some((r) => /["\\\u0000-\u001f]/.test(r) || this.cleanText(r) !== r) || findSecrets(text).length) text = '*\n';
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
    if (this.readOnly) return;
    // On disk a session is as cleaned as 0.3.0 kept it, except ids and hashes of the plugin's own, and
    // what a check compares is sealed. As in appendTrace, a host-generated transcript path can look
    // random: the other secret checks stay on it.
    const { transcriptPath, ...fields } = value;
    const rest = /** @type {Record<string, unknown>} */ (fields);
    const clean = /** @type {Record<string, unknown>} */ (this.clean(rest));
    // A cache of paths that are opened: kept only when nothing in it would be cleaned.
    if (fields.near && JSON.stringify(clean.near) !== JSON.stringify(fields.near)) delete clean.near;
    // (The keyed hashes of a record sealed before look random; they are not secrets.)
    this.assertClean(JSON.stringify(clean).replace(/\\u0001[0-9a-f]{16}(?=")/g, ''));
    for (const k of OWN_FIELDS) if (k in rest) clean[k] = rest[k];
    const sealed = (/** @type {string[]} */ list) => [...new Set(list.map((x) => this.seal(x)))];
    if (fields.moments) clean.moments = Object.fromEntries(Object.entries(fields.moments).map(([id, ran]) => [id, Array.isArray(ran) ? sealed(ran) : ran]));
    if (fields.scoped) clean.scoped = sealed(fields.scoped);
    for (const k of /** @type {const} */ (['turn', 'last'])) {
      const turn = fields[k];
      if (!turn) continue;
      clean[k] = {
        ...turn,
        ...(typeof turn.said === 'string' ? { said: this.cleanText(turn.said) } : {}),
        ...(typeof turn.placed === 'string' ? { placed: this.cleanText(turn.placed) } : {}),
        ...(typeof turn.failed === 'string' ? { failed: this.seal(turn.failed) } : {}),
        ...(turn.failedFor ? { failedFor: sealed(turn.failedFor) } : {}),
      };
    }
    const valid = typeof transcriptPath === 'string' && path.isAbsolute(transcriptPath)
      && !findSecrets(transcriptPath, { envValues: this.envValues, kinds: ['env', 'shape', 'assignment', 'said'] }).length;
    atomicWrite(this.sessionFile(sessionId), JSON.stringify(valid ? { ...clean, transcriptPath } : clean) + '\n');
  }
  /** @param {string|null|undefined} sessionId @param {(cur: SessionState) => SessionState|void} fn */
  updateSession(sessionId, fn) {
    return this.withLock(() => {
      const cur = this.getSession(sessionId);
      const next = fn(cur) ?? cur;
      this.setSession(sessionId, next);
      return next;
    });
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

// Redact secrets in a knowledge file, line by line, leaving alone the lines whose hash is in `keep`
// (the lines the file had before the agent touched it: the person's own). keep = null sweeps every line.
// Writes through a symlink. Returns { removed, lines (1-based numbers of the lines changed), text }, or
// null when the file can't be read.
/** @param {string} file @param {EnvValue[]} envValues @param {Set<string>|null} [keep] */
export function sweepLines(file, envValues, keep = null) {
  let real, text;
  try { real = fs.realpathSync(file); text = fs.readFileSync(real, 'utf8'); } catch { return null; }
  if (text.includes('\u0000')) return null; // binary: not knowledge
  let removed = 0;
  /** @type {number[]} */
  const lines = [];
  const out = text.split('\n').map((l, i) => {
    if (!l.trim() || (keep && keep.has(lineHash(l)))) return l;
    const r = redact(l, { envValues });
    if (r.removed) { removed += r.removed; lines.push(i + 1); }
    return r.text;
  }).join('\n');
  if (removed) atomicWrite(real, out);
  return { removed, lines, text: removed ? out : text };
}

// data: the data root (host.dataRoot). env: the environment with the shared space setting (host.env).
// hostName: the agent (host.name), stamped on what is written.
/** @typedef {{ data?: string|null, env?: Env, push?: 'later'|'none', hostName?: string|null }} OpenOptions */
/** @param {Project} project @param {OpenOptions} [opts] */
export function openStore(project, { data, env = process.env, push = 'later', hostName = null } = {}) {
  if (!data) throw new Error('the data folder is unknown');
  const envValues = storeSecrets(project.root), guardValues = guardSecrets(project.root);
  // Each shared space that lists the project: a second store over its memories/. Sending memory to
  // a git repo needs the person's yes, given once per shared space on this machine (sutarta shared
  // accept, or connect); a folder stays on this machine, so being listed is the yes.
  /** @type {TeamMatch[]} */
  let found = [];
  try { found = teamsFor(project, data, env); } catch { /* an unreadable shared space: none for this session */ }
  const ownValues = found.length ? storeSecrets(project.root, true) : envValues;
  const store = new Store({ data, project, envValues, guardValues, ownValues, hostName });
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
      const accepted = inFolder || roomYes(data, t.id);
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
// Whether the person said yes, on this machine, to keeping memories in the git room with this id.
/** @param {string} data @param {string} id */
export const roomYes = (data, id) => fs.existsSync(path.join(data, 'shared', String(id), 'accepted'));
// The person's yes, on this machine, to keeping memories in a git room (a rule said here for other
// repos goes there). A folder never leaves the machine: it needs none.
// setting: the yes is the location saved in the person's setting, so it goes when that does.
/** @param {string} data @param {string} id @param {{ setting?: boolean }} [opts] */
export function markRoomAccepted(data, id, { setting = false } = {}) {
  if (!/^[0-9a-f]{6,32}$/.test(String(id))) throw new Error('bad room id');
  atomicWrite(path.join(data, 'shared', id, 'accepted'), `${new Date().toISOString()}\n${setting ? 'setting\n' : ''}`);
}
/** @param {string} data @param {string} id */
const yesFromSetting = (data, id) => { try { return /^setting$/m.test(fs.readFileSync(path.join(data, 'shared', id, 'accepted'), 'utf8')); } catch { return false; } };
// The yeses that follow the person's setting, brought in line with it (ids: the git locations saved
// there now): one for each, and none left for a location they took out, however it was first given.
/** @param {string} data @param {string[]} ids */
export function settingYeses(data, ids) {
  const want = new Set(ids);
  /** @type {string[]} */
  let have = [];
  try { have = fs.readdirSync(path.join(data, 'shared')).filter((d) => /^[0-9a-f]{6,32}$/.test(d)); } catch { /* none yet */ }
  for (const id of have) if (!want.has(id) && yesFromSetting(data, id)) removeFile(path.join(data, 'shared', id, 'accepted'));
  for (const id of want) if (!yesFromSetting(data, id)) markRoomAccepted(data, id, { setting: true });
}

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
