// @ts-check
// The plugin's own store, and the only module that writes to disk. Every byte goes through put(), which
// refuses a value sutarta knows from a .env file (secretset.js).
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
import { redact, redactDeep, findSecrets, ordinaryValue, envNamesIn } from './secrets.js';
import { watch, reread, secrets, incomplete, keepLists, watched, namesSecret, lookFirst, ownSecrets } from './secretset.js';
import { sharedDelivery } from './delivery.js';
import { localDate } from './render.js';
import { teamsFor, sanitize, appliesIn, pathsFor, forHost, KINDS } from './team.js';

/** @import { Turn, EnvEntry, EnvValue, Kind, Memory, Meta, MetaDraft, Project, ProjectFile, Room, ScanFile, ScanItem, SessionState, Baseline, SkippedItem, TeamMatch } from './types.js' */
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

/** Whether a text holds a value sutarta knows. @param {string} text */
export const holds = (text) => findSecrets(text, { envValues: telling(secrets().env), envOnly: true }).length > 0;
// The lines of text that the file doesn't have yet.
/** @param {string} file @param {string} text */
function added(file, text) {
  let had;
  try { had = new Set(fs.readFileSync(file, 'utf8').split('\n')); } catch { return text; }
  return text.split('\n').filter((l) => !had.has(l)).join('\n');
}
// Every byte sutarta writes goes through here, and is refused when it holds a value sutarta knows.
// content: something new to keep (a rule, a remark, a trace line), refused too while the set of values
// is incomplete; the rest is sutarta's own bookkeeping (locks, marks, paths, counts). rewrite: a file
// that already has lines, which are not looked at again (a person's instruction file, a log).
/** @param {string} file @param {string} text @param {{ content?: boolean, rewrite?: boolean, append?: boolean, once?: boolean }} [opts] */
function put(file, text, { content = true, rewrite = false, append = false, once = false } = {}) {
  if (!watched()) throw new SecretError('refused: nothing is written before the known values are looked up');
  // A memory's file name travels to whoever shares it.
  if (path.basename(path.dirname(file)) === 'memories' && namesSecret(path.basename(file))) throw new SecretError('refused: the file name holds a value from a .env file');
  const why = content ? incomplete() : null;
  if (why) throw new SecretError(`not saved: sutarta ${why}`);
  if (holds(rewrite ? added(file, text) : text)) throw new SecretError('refused: the text holds a value from a .env file');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (append) { fs.appendFileSync(file, text); return; }
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, text, once ? { mode: 0o600 } : undefined);
  if (once) {
    // Kept as it is when another process made it first.
    try { fs.linkSync(tmp, file); } catch (e) { if (/** @type {any} */ (e).code !== 'EEXIST') fs.renameSync(tmp, file); } finally { fs.rmSync(tmp, { force: true }); }
    return;
  }
  fs.renameSync(tmp, file);
}

/** What a file of our own holds: its shape is the caller's word for it. @template T @param {string} file @param {T} fallback @returns {T} */
function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// Run fn while holding a lock folder. A lock older than staleMs was left by a process that died.
/** @template T @param {string} lock @param {() => T} fn @param {{ staleMs?: number, tries?: number }} [opts] @returns {T} */
export function dirLock(lock, fn, { staleMs = 10000, tries = 100 } = {}) {
  secrets(); // built before the lock is held: it can take a while the first time
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const me = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); put(path.join(lock, 'owner'), me, { content: false }); break; } catch (e) {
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

// Disk helpers for team mode (team.js): what a shared space keeps.
/** @param {string} file @param {string} text @param {EnvValue[]} [envValues] */
export function writeChecked(file, text, envValues = []) {
  if (findSecrets(text, { envValues }).length) throw new SecretError('refused: the text looks like it holds a secret');
  put(file, text);
}
// A small file that says something happened (a time, why a clone failed, a report to the session).
/** @param {string} file @param {string} text */
export function writeMark(file, text) {
  if (findSecrets(text).length) throw new SecretError('refused: the text looks like it holds a secret');
  put(file, text, { content: false });
}
// A script git runs (check.js): executable.
/** @param {string} file @param {string} text */
export function writeScript(file, text) {
  if (findSecrets(text).length) throw new SecretError('refused: the script looks like it holds a secret');
  put(file, text, { content: false });
  fs.chmodSync(file, 0o755);
}
// Which Node ran, so that the next hook or command tries it first (run.sh and scripts/sutarta read it).
/** @param {string|undefined} data @param {string} execPath */
export function rememberNode(data, execPath) {
  if (!data) return;
  const file = path.join(data, 'node-path');
  try { if (fs.readFileSync(file, 'utf8').trim() === execPath) return; } catch { /* not written yet */ }
  // Known repos only, never the folder a process happens to run in: the background check runs from the
  // temp folder, which holds anything.
  watch(data);
  try { put(file, execPath + '\n', { content: false }); } catch { /* not fatal */ }
}
// One line appended to a trace file (SUTARTA_TRACE, for measuring the hooks). Every .env value known
// on this machine is taken out of it first; a line that would still hold something shaped like a secret
// is written without its `input`. Nothing is traced while the set of values is incomplete.
// known: fields that are ours (a transcript's path, a tool call's id: they look random), left out of
// the check for shapes. where: the data folder and the folder the call ran in.
/** @param {string} file @param {Record<string, unknown>} obj @param {Record<string, unknown>} [known] @param {{ data?: string|null, root?: string|null }} [where] */
export function appendTrace(file, obj, known = {}, { data = null, root = null } = {}) {
  watch(data, root);
  reread();
  if (incomplete()) return;
  const envValues = secrets().env;
  const clean = redactDeep({ obj, known }, { envValues, kinds: ['env'] }).value;
  let line = JSON.stringify(clean.obj);
  if (findSecrets(line).length) { const { input, ...rest } = clean.obj; line = JSON.stringify({ ...rest, input: null }); if (findSecrets(line).length) return; }
  if (Object.keys(known).length) line = JSON.stringify({ ...JSON.parse(line), ...clean.known });
  if (findSecrets(line, { envValues, envOnly: true }).length) return; // one that is a key's name, say
  put(file, line + '\n', { append: true });
}
// One line appended to a log of numbers (usage stats' hook times): past maxBytes, the older half goes.
/** @param {string} file @param {string} line @param {number} maxBytes */
export function appendCapped(file, line, maxBytes) {
  put(file, line + '\n', { content: false, append: true });
  if (fs.statSync(file).size > maxBytes) {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    put(file, lines.slice(-Math.floor(lines.length / 2)).join('\n') + '\n', { content: false, rewrite: true });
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
    // A memory is the file it is in: the id written inside is only a label, which a copy can carry over.
    return forHost(m.meta, hostName) ? { ...m, meta: { ...m.meta, id } } : null;
  } catch { return null; }
}
// One memory among all this machine reads, for what is remembered about it (told once, refused once):
// its file and its space. Ids alone repeat across spaces. (Short and with an @, so that it is never
// taken for a secret.)
/** @param {Memory} m */
export const keyOf = (m) => `${m.meta.id}@${shortHash(m.space || m.room?.id || '', 6)}`;
// The names a record about a rule may carry: its key, and the id alone, as an earlier version wrote it
// (also for a session that began before an update). An id alone means every rule with it, as then.
/** @param {Memory} m */
export const namesOf = (m) => [keyOf(m), m.meta.id];
/** @param {readonly string[]} list @param {Memory} m @param {string} [before] a prefix of the records */
export const listed = (list, m, before = '') => namesOf(m).some((n) => list.includes(before + n));
// An earlier version kept its records by id alone. Each moves to the rule's key where one rule has that
// id; where two do, there's no telling whose it was, and it is dropped.
/** @template {Record<string, unknown>} T @param {T} map @param {Memory[]} rules @returns {T} */
export function rekey(map, rules) {
  const moved = /** @type {Record<string, unknown>} */ (map);
  for (const id of new Set(rules.map((m) => m.meta.id))) {
    if (!(id in moved)) continue;
    const keys = [...new Set(rules.filter((m) => m.meta.id === id).map(keyOf))];
    if (keys.length === 1 && !(keys[0] in moved)) moved[keys[0]] = moved[id];
    delete moved[id];
  }
  return map;
}
/** The same for a list of ids. @param {string[]} list @param {Memory[]} rules */
export const rekeyed = (list, rules) => Object.keys(rekey(Object.fromEntries(list.map((x) => [x, true])), rules));

export function newId(now = new Date()) {
  return localDate(now).replace(/-/g, '') + '-' + crypto.randomBytes(4).toString('hex');
}

// State files that keep something said, so that nothing new goes in while the set of values is incomplete.
const CONTENT_STATE = new Set(['remarks', 'team-overlay', 'pending-here']);
// Without the common defaults: for another repo's values, and for the checks 0.3.0 didn't have.
/** @param {EnvEntry[]} values */
const telling = (values) => values.filter((e) => !ordinaryValue(e));
/** @template T @param {T[]} extra @param {T[]} known */
const withKnown = (extra, known) => (extra.length ? [...known, ...extra] : known);

/** @typedef {{ status?: 'active'|'ended'|null, kind?: string|string[]|null }} ListOptions */
/** The scan of one state of the folder. @typedef {{ key: string, all?: ScanItem[], active?: ScanItem[], checked?: boolean }} Scan */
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
// A sealed string: the cleaned words, then a keyed hash of what they were (Store.seal).
const SEALED = /\u0001[0-9a-f]{16}$/;

export class Store {
  // envValues: what the store itself must never hold (strict). guardValues: what may not go into the
  // project's instruction files (stock words like `postgres` allowed there). The caller gives this
  // repo's; every other value sutarta knows (secretset.js) is added, but for common defaults.
  // memDir: where the memory files are (the team clone's memories/ for the team half, see openStore).
  // lockDir: the lock for writes (a shared folder's own .lock, which every agent on the machine uses);
  // lockStaleMs: how old that lock must be before it counts as left by a dead process (the git
  // transport holds its memory lock across a merge, longer than the default).
  // indexDir: where the scan index goes (a shared space's is one per data folder, whatever project reads it).
  // hostName: the agent this store writes for (stamped on what it writes; a memory `for` other hosts is left out).
  // indexName: what the scan index is called (a shared space's id), so a copied or moved data folder keeps it.
  /** @param {StoreOptions} opts */
  constructor({ data, project, envValues = [], guardValues = envValues, memDir = null, lockDir = null, lockStaleMs = 10000, indexDir = null, hostName = null, indexName = null }) {
    lookFirst(data);
    this.data = data;
    this.project = project;
    this.dir = path.join(data, 'projects', project.key);
    this.memDir = memDir || path.join(this.dir, 'memories');
    this.lockPath = lockDir || path.join(this.dir, '.lock');
    this.lockStaleMs = lockStaleMs;
    this.indexDir = indexDir || path.join(this.dir, 'cache');
    this.indexName = indexName ? `room-${String(indexName).replace(/[^A-Za-z0-9_-]/g, '_')}` : memDir ? shortHash(memDir) : 'own';
    /** Which space its memories are in (keyOf). */
    this.space = this.indexName === 'own' ? `own-${project.key}` : this.indexName;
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
    /** The setting shared_delivery is on (delivery.js). */
    this.delivery = false;
    /** Check each memory file at the next scan. */
    this.deep = false;
    /** The project's folder as the host names it. @type {string|null} */
    this.alias = null;
    /** The key of seal(), read on first use. @type {string|undefined} */
    /** Own rules a move was refused for, read on first use. @type {Set<string>|undefined} */
    this.refused = undefined;
    this.key = undefined;
    /** @type {Scan|undefined} */
    this._scan = undefined;
    /** @type {{ key: string|undefined, tkey: string, list: Memory[] }|undefined} */
    this._notes = undefined;
    this.extraEnv = envValues;
    this.extraGuard = guardValues;
    watch(data, project.root);
    // A store written by a newer version of the plugin is left alone: every write becomes a no-op.
    this.readOnly = (readJson(path.join(this.dir, 'project.json'), /** @type {ProjectFile} */ ({})).format || 0) > FORMAT;
  }

  /** @returns {EnvEntry[]} */
  get envValues() { return withKnown(this.extraEnv, telling(secrets().env)); }
  /** @returns {EnvEntry[]} */
  get guardValues() { return withKnown(this.extraGuard, telling(secrets().guard)); }

  // --- filtering -------------------------------------------------------------------------------
  /** @template T @param {T} value @returns {T} */
  clean(value) { return redactDeep(value, { envValues: this.envValues }).value; }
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
        put(file, crypto.randomBytes(32).toString('hex'), { content: false, once: true });
        this.key = fs.readFileSync(file, 'utf8');
      }
    }
    return crypto.createHmac('sha256', this.key).update(text).digest('hex').slice(0, 16);
  }
  /** @param {string} text */
  cleanText(text) { return redact(text, { envValues: this.envValues }).text; }
  /** @param {string} text */
  assertClean(text) {
    if (findSecrets(text, { envValues: this.envValues }).length) throw new SecretError('refused: the text still looks like it holds a secret');
  }
  // rewrite: a file that is there already; only the lines this write adds are looked at.
  /** @param {string} file @param {string} text @param {{ content?: boolean, rewrite?: boolean }} [opts] */
  safeWrite(file, text, opts) {
    if (this.readOnly) return;
    this.assertClean(opts?.rewrite ? added(file, text) : text);
    put(file, text, opts);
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
    const roots = [...new Set([...(prev.roots || []), prev.root, this.project.root].filter((r) => typeof r === 'string'))].slice(-50);
    /** @type {ProjectFile} */
    const next = this.clean({ ...prev, ...this.project, roots, format: FORMAT, first_seen: prev.first_seen || new Date().toISOString() });
    delete next.last_seen;
    if (JSON.stringify(prev, Object.keys(prev).sort()) !== JSON.stringify(next, Object.keys(next).sort())) {
      this.safeWrite(file, JSON.stringify(next, null, 2) + '\n', { content: false });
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

  // A move or a promotion writes a kept rule's words somewhere new, and nothing stored is ever
  // rewritten: when the file holds a value now known to be a secret, the caller refuses. → the .env
  // names it holds (empty for a key or token), or null when there is none.
  /** @param {string} id @param {string} [memDir] @returns {string[]|null} */
  storedSecret(id, memDir = this.memDir) {
    const raw = readMemory(memDir, id, this.hostName);
    if (!raw) return null;
    const envValues = this.envValues;
    if (!redact(raw.body, { envValues }).removed && !redactDeep(raw.meta, { envValues }).removed) return null;
    return /** @type {string[]} */ (envNamesIn(serialize(raw.meta, raw.body), envValues));
  }

  // 0.3.0 wrote [removed] into an own rule whenever it updated it (a breach, its end), and into the
  // copy a move made. Nothing stored is rewritten now, so the same words are left out where such a
  // rule is shown: its words and reason here, and every printed field through `printed` (shownMeta),
  // which is worked out on each read and never saved. What a rule does is read from meta, as written.
  /** @param {Memory} m @returns {Memory} */
  asShown(m) {
    if (this.shared || !((m.meta.breaches || 1) > 1 || m.meta.status === 'ended' || this.refusedMove(m.meta.id))) return m;
    const cut = (/** @type {string} */ t) => redact(t, { envValues: this.extraEnv }).text;
    const meta = typeof m.meta.why === 'string' ? { ...m.meta, why: cut(m.meta.why) } : m.meta;
    return { ...m, body: cut(m.body), meta, printed: /** @type {Meta} */ (redactDeep(meta, { envValues: this.extraEnv }).value) };
  }
  // A rule whose move was refused is shown cleaned too, for as long as .env holds the value. Only its
  // id is kept for that.
  /** @param {string} id */
  refusedMove(id) {
    this.refused = this.refused || new Set(this.getState('move-refused', /** @type {string[]} */ ([])));
    return this.refused.has(id);
  }
  /** @param {string} id */
  keptFromMoving(id) {
    this.refused = new Set(this.updateState('move-refused', (cur) => [...new Set([...cur, id])], /** @type {string[]} */ ([])));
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
      const own = all[`${m.meta.id}@${room.id}`];
      let earlier = all[m.meta.id];
      // 0.3.0 kept a change by id alone, and ended the rule in force here before one kept for other
      // repos: an ending is not a pending convention's when another space has a rule of this id.
      if (this.delivery && earlier?.status && Array.isArray(m.meta.pending) && this.inForceElsewhere(m.meta.id, room)) {
        const { status: _status, ended_at: _at, ended_by: _by, ended_why: _why, ended_host: _host, ...rest } = earlier;
        earlier = rest;
      }
      o = own || earlier ? { ...earlier, ...own } : null;
    } catch { /* none */ }
    return o ? { ...m, meta: { ...m.meta, ...o }, local: true } : m;
  }
  /** Whether another space has a rule with this id that isn't just kept for some repo to place.
   * @param {string} id @param {Room} room */
  inForceElsewhere(id, room) {
    return this.rooms.some((r) => {
      const m = r.id === room.id ? null : readMemory(r.store.memDir, id, this.hostName);
      return !!m && !Array.isArray(m.meta.pending);
    });
  }
  // A room's memory as this project reads it: cleaned, with this machine's changes over it, its paths
  // the ones for this repo (`<repo>:glob` → glob), and the room it came from. null when it doesn't
  // apply here or is for another agent.
  /** @param {Room} room @param {Memory|null} m @param {{ scoped?: boolean }} [opts] @returns {Memory|null} */
  fromRoom(room, m, { scoped = true } = {}) {
    if (!m || (scoped && !appliesIn(m.meta, room.names))) return null;
    const c = this.teamOverlay(sanitize(m, this.envValues), room);
    if (!c || !forHost(c.meta, this.hostName)) return null;
    if (!this.delivery) {
      const limited = Array.isArray(c.meta.files) && c.meta.files.length > 0;
      if (Array.isArray(c.meta.paths)) c.meta.paths = pathsFor(c.meta.paths, room.names);
      if (Array.isArray(c.meta.files)) c.meta.files = pathsFor(c.meta.files, room.names);
      // `files` on a moment or task rule is newer than the records 0.3.0 wrote: none of them here
      // means the rule doesn't apply, not that it applies to every change.
      if (limited && !c.meta.files?.length && (c.meta.kind === 'moment' || c.meta.kind === 'task')) return null;
      c.room = room;
      return c;
    }
    if (Array.isArray(c.meta.paths) && c.meta.paths.length) {
      c.meta.paths = pathsFor(c.meta.paths, room.names);
      // A rule scoped to folders, none of them in this repo, doesn't apply here. (A hold's or a
      // block's paths are what it covers: with none here it covers nothing.)
      if (!c.meta.paths.length && ['convention', 'decision', 'moment', 'task'].includes(c.meta.kind)) return null;
    }
    if (Array.isArray(c.meta.files)) {
      c.meta.files = pathsFor(c.meta.files, room.names);
      // A moment or task rule limited to files, none of them in this repo: the condition is false here.
      // (A note's files only add to when it comes up.)
      if (!c.meta.files.length && (c.meta.kind === 'moment' || c.meta.kind === 'task')) return null;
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
  /** @param {Room} room @param {string} id */
  readIn(room, id) { return this.fromRoom(room, room.store.read(id)); }
  // The file a memory was read from, read again (the index a listing comes from may be behind it).
  /** @param {Memory} m @returns {Memory|null} */
  again(m) {
    if (m.room) return this.readIn(m.room, m.meta.id);
    const own = readMemory(this.memDir, m.meta.id, this.hostName);
    return own ? this.asShown({ ...own, space: this.space }) : null;
  }
  /** @param {string} id */
  teamRead(id) {
    const r = this.roomOf(id);
    return r ? this.readIn(r, id) : null;
  }

  /** @param {string} id @returns {Memory|null} */
  read(id) {
    const own = readMemory(this.memDir, id, this.hostName);
    return own ? this.asShown({ ...own, space: this.space }) : this.teamRead(id);
  }

  // What makes two files one in a listing: the id, or (shared_delivery) saying the very same, so that
  // an id shared by two files (a copy, an edit) never lets one hide the other.
  /** @param {Memory} m */
  sameAs(m) { return this.delivery ? saysWhat(m) : m.meta.id; }
  // Own memories and those of the rooms.
  /** @param {ListOptions} [opts] @returns {Memory[]} */
  list({ status = 'active', kind = null } = {}) {
    const own = this.listOwn({ status, kind });
    if (!this.rooms.length) return own;
    const seen = new Set(own.map((m) => this.sameAs(m)));
    /** @type {Memory[]} */
    const shared = [];
    for (const r of this.rooms) {
      // An overlay only ever ends a memory, so for the active ones the active files are enough.
      for (const m of r.store.listOwn({ status: status === 'active' ? 'active' : null, kind })) {
        const c = this.fromRoom(r, m);
        if (!c || (status && c.meta.status !== status) || seen.has(this.sameAs(c))) continue;
        seen.add(this.sameAs(c)); shared.push(c);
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
    const seen = new Set(own.map((m) => this.sameAs(m)));
    /** @type {Memory[]} */
    const others = [];
    for (const r of this.rooms) {
      for (const m of r.store.listOwn({ kind: 'note' })) {
        if (Array.isArray(m.meta.repos) || r.names.includes(m.meta.repo || '') || (pre && !pre(m))) continue;
        const c = this.fromRoom(r, m, { scoped: false });
        if (c && c.meta.status === 'active' && !seen.has(this.sameAs(c))) { seen.add(this.sameAs(c)); others.push(c); }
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
    for (const { f, meta, body } of this.scan(status === 'active' ? 'active' : 'all')) {
      if (!forHost(meta, this.hostName)) continue;
      if (meta.format > FORMAT) continue; // written by a newer version: leave it alone
      if (status && meta.status !== status) continue;
      if (kind && (Array.isArray(kind) ? !kind.includes(meta.kind) : meta.kind !== kind)) continue;
      out.push(this.asShown({ meta: { ...meta, id: f.slice(0, -3) }, body, space: this.space }));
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
    if (incomplete()) return; // read from the files each time until then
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
  /** @typedef {Partial<Meta>|((cur: Meta) => Partial<Meta>)} Patch */
  // By an id: the own memory with it, else the first room's. For one already read, updateMemory.
  /** @param {string} id @param {Patch} patch @returns {Memory} */
  update(id, patch) {
    const room = this.rooms.length && !this.hasOwn(id) ? this.roomOf(id) : null;
    return room ? this.updateIn(room, id, patch) : this.updateOwn(id, patch);
  }
  // The memory that was read, where it was read from: never another file that carries its id.
  /** @param {Memory} m @param {Patch} patch @returns {Memory} */
  updateMemory(m, patch) { return m.room ? this.updateIn(m.room, m.meta.id, patch) : this.updateOwn(m.meta.id, patch); }

  /** @param {Room} room @param {string} id @param {Patch} patch @returns {Memory} */
  updateIn(room, id, patch) {
    if (!room.accepted) { // not shared from this machine: the change stays here
      const key = `${id}@${room.id}`;
      // By id alone, as 0.3.0 kept it, while no other space has a rule of this id.
      const twin = this.delivery || this.rooms.some((r) => r.id !== room.id && r.store.hasOwn(id));
      this.updateState('team-overlay', (cur) => {
        const was = this.readIn(room, id);
        if (!was) throw new Error(`no memory ${id}`);
        const clean = this.cleanMeta(typeof patch === 'function' ? patch(was.meta) : patch);
        if (!twin && !cur[key]) cur[id] = { ...cur[id], ...clean };
        else cur[key] = { ...cur[id], ...(cur[key] || {}), ...clean };
      }, /** @type {Record<string, Partial<Meta>>} */ ({}));
      const now = this.readIn(room, id);
      if (!now) throw new Error(`no memory ${id}`);
      return { ...now, local: true };
    }
    const r = room.store.updateOwn(id, patch);
    this.teamChanged(`${typeof patch !== 'function' && patch.status === 'ended' ? 'end' : 'update'} ${r.meta.kind} ${id}`, room);
    return { ...r, team: true, room };
  }
  /** @param {string} id @param {Patch} patch @returns {Memory} */
  updateOwn(id, patch) {
    return this.withLock(() => {
      const cur = readMemory(this.memDir, id, this.hostName);
      if (!cur) throw new Error(`no memory ${id}`);
      if (cur.meta.format > FORMAT) throw new Error(`memory ${id} was written by a newer version`);
      // Only the new fields are checked. What is stored is never rewritten, whatever this machine has
      // since come to treat as a secret: the rule keeps its words and its paths, and can still be ended.
      const meta = { ...cur.meta, ...this.cleanMeta(typeof patch === 'function' ? patch(cur.meta) : patch), id: cur.meta.id };
      const body = cur.body;
      this.safeWrite(this.memoryFile(id), serialize(meta, body), { rewrite: true });
      return this.asShown({ meta, body, space: this.space });
    });
  }

  /** @param {{ by?: string|null, why?: string|null }} opts @returns {Partial<Meta>} */
  ending({ by, why }) {
    return { status: 'ended', ended_at: new Date().toISOString(), ended_by: by || null, ended_why: why || null, ...(this.hostName ? { ended_host: this.hostName } : {}) };
  }
  /** @param {string} id @param {{ by?: string|null, why?: string|null }} opts */
  end(id, opts) { return this.update(id, this.ending(opts)); }
  /** @param {Memory} m @param {{ by?: string|null, why?: string|null }} opts */
  endMemory(m, opts) { return this.updateMemory(m, this.ending(opts)); }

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

  // A memory taken out: a personal one that moved to the team.
  /** @param {string} id */
  remove(id) {
    if (this.readOnly) return;
    this.withLock(() => { if (this.hasOwn(id)) fs.rmSync(this.memoryFile(id), { force: true }); });
  }

  // Record a change in the shared space (git: a commit); send it in the background unless the caller sends it itself.
  /** wait: for the lock, though the send itself is left to the background.
   * @param {string} what @param {Room|null} [room] @param {boolean} [wait] @returns {SendResult} */
  teamChanged(what, room = this.team, wait = false) {
    if (!room) return { error: 'no shared space lists this project' };
    /** @type {SendResult} */
    let r;
    // Busy (a sync in progress) or failing: the file stays in memories/ and the next sync commits it.
    const t = room.transport;
    try { r = t.record(`sutarta: ${what}`, { envValues: this.envValues, wait: wait || room.push !== 'later' }); } catch (e) { r = { error: messageOf(e) }; }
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
    // A folder that would have to be cleaned is kept as "every folder" (setHot).
    const kept = (name === 'hot-extra' || name === 'hot-roots') && Array.isArray(value) ? value.map((p) => (this.cleanText(String(p)) === p ? p : '*')) : this.clean(value);
    this.safeWrite(path.join(this.dir, 'state', name + '.json'), JSON.stringify(kept) + '\n', { content: CONTENT_STATE.has(name) });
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
    const roots = [...new Set([...(Array.isArray(known) ? known : []), this.project.root, this.alias || ''].filter(Boolean).map(trim))].filter((r) => fs.existsSync(r)).slice(0, 8);
    if (JSON.stringify(roots) !== JSON.stringify(known)) { try { this.setState('hot-roots', roots); } catch { /* next time */ } }
    const rels = prefixes === null ? [''] : [...new Set(prefixes.map((p) => String(p).replace(/^\.?\/+/, '').replace(/\/+$/, '')))];
    const either = (/** @type {string} */ w) => `~*${[...w].map((c) => (/[a-z]/.test(c) ? `[${c}${c.toUpperCase()}]` : c)).join('')}*`;
    const lines = [...new Set([...roots.flatMap((r) => rels.map((p) => (p ? `${r}/${p}` : r))), ...extra.map(trim), ...words.filter((w) => /^[a-z0-9]+$/.test(w)).map(either)])];
    let text = lines.join('\n') + '\n';
    if (!lines.length) text = '*\n';
    if (lines.length > 32 || lines.some((r) => /["\\\u0000-\u001f]/.test(r)) || findSecrets(text).length || holds(text)) text = '*\n';
    if (cur !== text) put(f, text, { content: false });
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
    put(this.baselineFile(sessionId), text, { content: false });
  }
  /** @param {string|null|undefined} sessionId @param {SessionState} value */
  setSession(sessionId, value) {
    if (this.readOnly) return;
    // On disk a session is cleaned, except the ids and hashes the plugin made itself (refused, prev).
    // What a check compares is sealed, so cleaning it doesn't change what a rule does.
    // As in appendTrace, a host-generated transcript path can look random: it keeps the other checks.
    const { transcriptPath, moments, refused, turn, last, prev, scoped, ...other } = value;
    const said = this.clean(other);
    const sealed = (/** @type {string[]} */ list) => [...new Set(list.map((x) => this.seal(x)))];
    /** @param {Turn} t */
    const shown = (t) => {
      const out = { ...t };
      for (const k of /** @type {const} */ (['said', 'placed'])) if (typeof t[k] === 'string') out[k] = this.cleanText(t[k]);
      if (typeof t.failed === 'string') out.failed = this.seal(t.failed);
      if (t.failedFor) out.failedFor = sealed(t.failedFor);
      // While the set of values is incomplete, what was said is not kept.
      if (incomplete()) delete out.said;
      return out;
    };
    const turns = { ...(turn ? { turn: shown(turn) } : {}), ...(last ? { last: shown(last) } : {}) };
    this.assertClean(JSON.stringify([said, ...Object.values(turns).map((t) => [t.said, t.placed])]));
    const ran = moments && Object.fromEntries(Object.entries(moments).map(([key, list]) => [key, Array.isArray(list) ? sealed(list) : list]));
    const clean = { ...said, ...turns, ...(ran ? { moments: ran } : {}), ...(refused ? { refused } : {}), ...(prev ? { prev } : {}), ...(scoped ? { scoped: sealed(scoped) } : {}) };
    const valid = typeof transcriptPath === 'string' && path.isAbsolute(transcriptPath)
      && !findSecrets(transcriptPath, { envValues: this.envValues, kinds: ['env', 'shape', 'assignment', 'said'] }).length;
    put(this.sessionFile(sessionId), JSON.stringify(valid ? { ...clean, transcriptPath } : clean) + '\n', { content: false });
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

// A rule's fields as they are printed: a shared rule's with this repo's .env values left out, as 0.3.0
// showed them. What it is enforced by stays as written (m.meta).
/** @param {Memory} m @returns {Meta} */
export const shownMeta = (m) => (m.room ? m.room.store.clean(m.meta) : m.printed || m.meta);

// What a memory says, to tell two files that say the very same.
/** @param {Memory} m */
const saysWhat = (m) => JSON.stringify([m.meta, m.body]);

// A short hash for ids that are not secrets but look random (prompt ids, file names): 12 hex characters
// pass the secret filter, a UUID or a 40-character SHA doesn't.
/** @param {unknown} value @param {number} [n] */
export function shortHash(value, n = 12) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, n);
}

// The env files found under each known repo (secrets.js): paths and folder times, never a value.
keepLists(envListsIn);
/** @param {string} data */
export function envListsIn(data) {
  const file = (/** @type {string} */ root) => path.join(data, 'cache', `env-${shortHash(root, 16)}.json`);
  return {
    /** @param {string} root @returns {any} */
    load: (root) => { const c = readJson(file(root), /** @type {any} */ (null)); return c && c.root === root && Array.isArray(c.dirs) && Array.isArray(c.files) ? c : null; },
    /** @param {string} root @param {object} list */
    save: (root, list) => {
      const text = JSON.stringify({ root, ...list }) + '\n';
      if (findSecrets(text).length) return; // a path that looks like a secret: walked again instead
      try { put(file(root), text, { content: false }); } catch { /* walked again next time */ }
    },
  };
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
  if (findSecrets(text).length || holds(text)) return; // a project path that looks like a secret: just don't cache it
  lookFirst(data);
  put(identityFile(data, dir), text, { content: false });
}

// The lists a session's walks found (core/walk.js), kept for the session. A new one clears the files of
// sessions older than SESSION_TTL_MS.
/** @param {string} file @param {import('./walk.js').WalkLists} lists */
export function saveWalks(file, lists) {
  lookFirst(path.dirname(path.dirname(file))); // <data>/cache/walks-<session>.json
  const text = JSON.stringify(lists) + '\n';
  if (findSecrets(text).length || holds(text)) return; // a path that looks like a secret: walked again instead
  if (!fs.existsSync(file)) {
    const dir = path.dirname(file);
    /** @type {string[]} */
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^walks-.+\.json$/.test(n)); } catch { /* none */ }
    for (const n of names) { try { if (Date.now() - fs.statSync(path.join(dir, n)).mtimeMs > SESSION_TTL_MS) fs.rmSync(path.join(dir, n), { force: true }); } catch { /* gone */ } }
  }
  put(file, text, { content: false });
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
  if (removed) put(real, out, { content: false, rewrite: true }); // taking values out, always allowed
  return { removed, lines, text: removed ? out : text };
}

// data: the data root (host.dataRoot). env: the environment with the shared space setting (host.env).
// hostName: the agent (host.name), stamped on what is written.
/** @typedef {{ data?: string|null, env?: Env, push?: 'later'|'none', hostName?: string|null }} OpenOptions */
/** @param {Project} project @param {OpenOptions} [opts] */
export function openStore(project, { data, env = process.env, push = 'later', hostName = null } = {}) {
  if (!data) throw new Error('the data folder is unknown');
  // Every value sutarta knows on this machine, not only this folder's (secretset.js), read again.
  watch(data, project.root);
  reread();
  // This repo's own values, common defaults and all, are taken as 0.3.0 took them.
  const own = ownSecrets(data, project.root);
  const store = new Store({ data, project, hostName, ...own });
  store.delivery = sharedDelivery(env);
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
      const shared = new Store({ data, project, hostName, ...own, memDir: path.join(t.dir, 'memories'), lockDir: t.transport.lockPath, lockStaleMs: t.transport.lockStaleMs || 10000, indexDir: path.join(data, 'cache'), indexName: t.id });
      shared.shared = true;
      shared.delivery = store.delivery;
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
  const missing = lines.filter((l) => !cur.split('\n').includes(l) && !holds(l));
  if (missing.length) put(file, (cur && !cur.endsWith('\n') ? '\n' : '') + missing.join('\n') + '\n', { content: false, append: true });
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
  try { put(f, '1\n', { content: false }); } catch { /* Node runs after every call then */ }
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
  put(path.join(data, 'shared', id, 'accepted'), `${new Date().toISOString()}\n${setting ? 'setting\n' : ''}`, { content: false });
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
export function markGreeted(data) { put(path.join(data, 'greeted'), new Date().toISOString() + '\n', { content: false }); }
/** @param {string} data */
export function holdsMemories(data) {
  /** @type {string[]} */
  let projects = [];
  try { projects = fs.readdirSync(path.join(data, 'projects')).slice(0, 200); } catch { return false; }
  return projects.some((p) => { try { return fs.readdirSync(path.join(data, 'projects', p, 'memories')).some((f) => f.endsWith('.md')); } catch { return false; } });
}
