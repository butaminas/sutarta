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
import { teamsFor, sanitize, appliesIn, pathsFor, forHost } from './team.js';

export const FORMAT = 1;
const BODY_MAX = 600;
const SESSION_TTL_MS = 3 * 24 * 3600 * 1000;

export class SecretError extends Error {}

function sleep(ms) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms); }

function atomicWrite(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${crypto.randomBytes(3).toString('hex')}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

// Run fn while holding a lock folder. A lock older than staleMs was left by a process that died.
export function dirLock(lock, fn, { staleMs = 10000, tries = 100 } = {}) {
  fs.mkdirSync(path.dirname(lock), { recursive: true });
  const me = `${process.pid}.${crypto.randomBytes(4).toString('hex')}`;
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); fs.writeFileSync(path.join(lock, 'owner'), me); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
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
export function writeChecked(file, text, envValues = []) {
  if (findSecrets(text, { envValues }).length) throw new SecretError('refused: the text looks like it holds a secret');
  atomicWrite(file, text);
}
// One line appended to a trace file (SUTARTA_TRACE, for measuring the hooks): a line that would hold
// a secret is written without its `input`.
// known: fields that are ours and never secret (a transcript's path, a tool call's id: they look random),
// written as they are and left out of the check.
export function appendTrace(file, obj, known = {}) {
  let line = JSON.stringify(obj);
  if (findSecrets(line).length) { const { input, ...rest } = obj; line = JSON.stringify({ ...rest, input: null }); if (findSecrets(line).length) return; }
  if (Object.keys(known).length) line = JSON.stringify({ ...JSON.parse(line), ...known });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, line + '\n');
}
// A rename, or (to another disk) a copy and then a delete. true when it is all at `to`.
export function moveDir(from, to) {
  try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.renameSync(from, to); return true; } catch (e) {
    if (e.code !== 'EXDEV') return false;
  }
  try { fs.cpSync(from, to, { recursive: true, errorOnExist: true, force: false }); } catch { try { fs.rmSync(to, { recursive: true, force: true }); } catch { /* left */ } return false; }
  try { fs.rmSync(from, { recursive: true, force: true }); } catch { return false; }
  return true;
}
export function removeDir(dir) { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* gone */ } }
export function removeFile(file) { try { fs.rmSync(file, { force: true }); } catch { /* gone */ } }

// A memory's id: its local date and 8 random hex characters. A new id is checked under the lock, so
// two writers can't take the same one. Only id-shaped files are read (a sync tool's conflicted copy
// such as `20261209-1a2b3c4d (1).md` is left alone).
export const ID_RE = /^\d{8}-[0-9a-f]{8}$/;
const ID_FILE = /^\d{8}-[0-9a-f]{8}\.md$/;
export function newId(now = new Date()) {
  return localDate(now).replace(/-/g, '') + '-' + crypto.randomBytes(4).toString('hex');
}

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
  constructor({ data, project, envValues = [], guardValues = envValues, memDir = null, lockDir = null, lockStaleMs = 10000, indexDir = null, hostName = null, indexName = null }) {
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
    this.rooms = [];
    this.team = null;
    this.envValues = envValues;
    this.guardValues = guardValues;
    // A store written by a newer version of the plugin is left alone: every write becomes a no-op.
    this.readOnly = (readJson(path.join(this.dir, 'project.json'), {}).format || 0) > FORMAT;
  }

  // --- filtering -------------------------------------------------------------------------------
  clean(value) { return redactDeep(value, { envValues: this.envValues }).value; }
  cleanText(text) { return redact(text, { envValues: this.envValues }).text; }
  assertClean(text) {
    if (findSecrets(text, { envValues: this.envValues }).length) throw new SecretError('refused: the text still looks like it holds a secret');
  }
  safeWrite(file, text) {
    if (this.readOnly) return;
    this.assertClean(text);
    atomicWrite(file, text);
  }
  // Fields that steer the plugin (a hold's condition, a block's pattern) must never be half-redacted:
  // refuse the write instead of keeping "[removed]" where a condition was.
  cleanMeta(meta) {
    const r = redactDeep(meta, { envValues: this.envValues });
    if (r.removed) throw new SecretError('refused: a field holds what looks like a secret');
    return r.value;
  }

  // --- locking ---------------------------------------------------------------------------------
  withLock(fn) {
    fs.mkdirSync(this.dir, { recursive: true });
    return dirLock(this.lockPath, fn, { staleMs: this.lockStaleMs });
  }

  // --- project ---------------------------------------------------------------------------------
  saveProject() {
    if (this.readOnly) return;
    const file = path.join(this.dir, 'project.json');
    const prev = readJson(file, {});
    const next = this.clean({ ...prev, ...this.project, format: FORMAT, first_seen: prev.first_seen || new Date().toISOString() });
    delete next.last_seen;
    if (JSON.stringify(prev, Object.keys(prev).sort()) !== JSON.stringify(next, Object.keys(next).sort())) {
      this.safeWrite(file, JSON.stringify(next, null, 2) + '\n');
    }
  }

  // --- memories --------------------------------------------------------------------------------
  memoryFile(id) {
    if (!ID_RE.test(id)) throw new Error(`bad memory id: ${id}`);
    return path.join(this.memDir, id + '.md');
  }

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
    const full = this.cleanMeta({
      format: FORMAT,
      id: meta.id || newId(now),
      status: 'active',
      audience: 'me',
      recorded_at: now.toISOString(),
      ...meta,
    });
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
  teamOverlay(m, room = this.team) {
    if (!m || !room || room.accepted) return m;
    let o = null;
    try { o = this.getState('team-overlay', {})[m.meta.id]; } catch { /* none */ }
    return o ? { ...m, meta: { ...m.meta, ...o }, local: true } : m;
  }
  // A room's memory as this project reads it: cleaned, with this machine's changes over it, its paths
  // the ones for this repo (`<repo>:glob` → glob), and the room it came from. null when it doesn't
  // apply here or is for another agent.
  fromRoom(room, m, { scoped = true } = {}) {
    if (!m || (scoped && !appliesIn(m.meta, room.names))) return null;
    const c = this.teamOverlay(sanitize(m, this.envValues), room);
    if (!c || !forHost(c.meta, this.hostName)) return null;
    if (Array.isArray(c.meta.paths)) c.meta.paths = pathsFor(c.meta.paths, room.names);
    if (Array.isArray(c.meta.files)) c.meta.files = pathsFor(c.meta.files, room.names);
    c.room = room;
    return c;
  }
  // The room that holds memory `id` and applies it here, or null.
  roomOf(id) {
    for (const r of this.rooms) { try { if (r.store.hasOwn(id) && this.fromRoom(r, r.store.read(id))) return r; } catch { /* not this one */ } }
    return null;
  }
  teamRead(id) {
    const r = this.roomOf(id);
    return r ? this.fromRoom(r, r.store.read(id)) : null;
  }

  read(id) {
    try {
      const { meta, body } = parse(fs.readFileSync(this.memoryFile(id), 'utf8'));
      return { meta, body };
    } catch { return this.teamRead(id); }
  }

  list({ status = 'active', kind = null } = {}) {
    const own = this.listOwn({ status, kind }).filter((m) => forHost(m.meta, this.hostName));
    if (!this.rooms.length) return own;
    // An overlay only ever ends a memory, so for the active ones the active files are enough.
    const seen = new Set(own.map((m) => m.meta.id));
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
  notes(pre = null) {
    if (pre) return this.notesNow(pre);
    const tkey = this.rooms.map((r) => r.store._scan?.key).join('|');
    if (this._notes && this._scan && this._notes.key === this._scan.key && this._notes.tkey === tkey) return this._notes.list;
    const list = this.notesNow();
    this._notes = { key: this._scan?.key, tkey, list };
    return list;
  }
  notesNow(pre = null) {
    const own = this.list({ kind: 'note' }).filter((m) => !pre || pre(m));
    const seen = new Set(own.map((m) => m.meta.id));
    const others = [];
    for (const r of this.rooms) {
      for (const m of r.store.listOwn({ kind: 'note' })) {
        if (seen.has(m.meta.id) || Array.isArray(m.meta.repos) || r.names.includes(m.meta.repo) || (pre && !pre(m))) continue;
        const c = this.fromRoom(r, m, { scoped: false });
        if (c && c.meta.status === 'active') { seen.add(c.meta.id); others.push(c); }
      }
    }
    return own.concat(others);
  }
  // Whether any note could reach this project, without cleaning one (for the hot-roots file): its
  // own, or a room's that names this repo in its repos or names none (those reach every listed repo).
  hasNotes() {
    return this.listOwn({ kind: 'note' }).length > 0
      || this.rooms.some((r) => r.store.listOwn({ kind: 'note' }).some((m) => !Array.isArray(m.meta.repos) || appliesIn(m.meta, r.names)));
  }

  listOwn({ status = 'active', kind = null } = {}) {
    const out = [];
    for (const { meta, body } of this.scan(status === 'active' ? 'active' : 'all')) {
      if (meta.format > FORMAT) continue; // written by a newer version: leave it alone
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
    if ((!deep || this._scan.checked) && this._scan[which]) return this._scan[which];
    const base = path.join(this.indexDir, `scan-${this.indexName}`);
    if (!deep) {
      const c = readJson(`${base}.${which}.json`, null);
      if (c && c.v === 3 && c.key === key && Array.isArray(c.items)) return (this._scan[which] = this.unskip(c.items));
    }
    const cached = readJson(`${base}.all.json`, null);
    const ok = cached && cached.v === 3 && Array.isArray(cached.items);
    let names;
    try { names = fs.readdirSync(this.memDir).filter((f) => ID_FILE.test(f)).sort(); } catch { return []; }
    const known = new Map(ok ? cached.items.map((i) => [i.f, i]) : []);
    const items = [];
    let changed = !ok || names.length !== cached.items.length;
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
    this._scan = { key, all: items, active, checked: deep };
    this.deep = false;
    // Nothing changed and the folder may still change: the index stays as it is (writing it means a
    // secret check of all of it). Once the folder has settled, it is written with the new key.
    if (!this.readOnly && !(deep && !changed)) {
      try {
        this.writeIndex(`${base}.all.json`, key, items);
        this.writeIndex(`${base}.active.json`, key, active);
      } catch { /* no index: read the files next time */ }
    }
    return this._scan[which];
  }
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
  writeIndex(file, key, items) {
    try { this.safeWrite(file, JSON.stringify({ v: 3, key, items })); return; } catch (e) { if (!(e instanceof SecretError)) throw e; }
    const safe = items.map((i) => (findSecrets(JSON.stringify(i), { envValues: this.envValues }).length ? { f: i.f, t: i.t, n: i.n, skip: true } : i));
    this.safeWrite(file, JSON.stringify({ v: 3, key, items: safe }));
  }
  unskip(items) {
    return items.some((i) => i.skip) ? items.map((i) => (i.skip ? this.parseFile(i.f) : i)).filter(Boolean) : items;
  }

  // patch: the fields to change, or a function from the current fields to them (read under the lock,
  // so a count such as breaches isn't lost when two agents raise it at once).
  update(id, patch) {
    const room = !fs.existsSync(this.memoryFile(id)) ? this.roomOf(id) : null;
    if (room) {
      if (!room.accepted) { // not shared from this machine: the change stays here
        this.updateState('team-overlay', (cur) => {
          const clean = this.cleanMeta(typeof patch === 'function' ? patch(this.teamRead(id).meta) : patch);
          cur[id] = { ...(cur[id] || {}), ...clean };
        });
        return { ...this.teamRead(id), local: true };
      }
      const r = room.store.update(id, patch);
      this.teamChanged(`${patch.status === 'ended' ? 'end' : 'update'} ${r.meta.kind} ${id}`, room);
      return { ...r, team: true, room };
    }
    return this.withLock(() => {
      const cur = this.read(id);
      if (!cur) throw new Error(`no memory ${id}`);
      if (cur.meta.format > FORMAT) throw new Error(`memory ${id} was written by a newer version`);
      // The new fields must be clean (refused otherwise); what was stored before is redacted if a .env
      // value has since appeared in it, so a rule can always be ended.
      const meta = { ...this.clean(cur.meta), ...this.cleanMeta(typeof patch === 'function' ? patch(cur.meta) : patch), id: cur.meta.id };
      const body = this.cleanText(cur.body);
      // A teammate's rule is never rewritten with parts of it removed by this machine's .env.
      if (this.shared && (body !== cur.body || JSON.stringify(this.clean(cur.meta)) !== JSON.stringify(cur.meta))) throw new SecretError('refused: this shared rule holds a value from this machine\'s .env');
      this.safeWrite(this.memoryFile(id), serialize(meta, body));
      return { meta, body };
    });
  }

  end(id, { by, why }) {
    return this.update(id, { status: 'ended', ended_at: new Date().toISOString(), ended_by: by || null, ended_why: why || null, ...(this.hostName ? { ended_host: this.hostName } : {}) });
  }

  // Whether this store itself holds the memory (not a shared space's copy).
  hasOwn(id) { try { return fs.existsSync(this.memoryFile(id)); } catch { return false; } }

  // A personal memory taken out (it moved to the team).
  remove(id) {
    if (this.readOnly) return;
    this.withLock(() => fs.rmSync(this.memoryFile(id), { force: true }));
  }

  // Record a change in the shared space (git: a commit); send it in the background unless the caller sends it itself.
  teamChanged(what, room = this.team) {
    let r;
    // Busy (a sync in progress) or failing: the file stays in memories/ and the next sync commits it.
    const t = room.transport;
    try { r = t.record(`sutarta: ${what}`, { envValues: this.envValues, wait: room.push !== 'later' }); } catch (e) { r = { error: e.message }; }
    if (r.error && room.push === 'later') t.sendLater();
    room.lastCommit = r;
    if (!r.error && !r.nothing && room.push === 'later') t.sendLater();
    return r;
  }

  // --- small state -----------------------------------------------------------------------------
  getState(name, fallback = {}) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad state name');
    return readJson(path.join(this.dir, 'state', name + '.json'), fallback);
  }
  setState(name, value) {
    if (!/^[a-z0-9-]+$/.test(name)) throw new Error('bad state name');
    this.safeWrite(path.join(this.dir, 'state', name + '.json'), JSON.stringify(this.clean(value)) + '\n');
  }
  // Read it, change it and write it in one locked step (hooks run in parallel). fn may mutate or return a new value.
  updateState(name, fn, fallback = {}) {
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
  setHot(on, { prefixes = null, extra = [] } = {}) {
    if (this.readOnly) return;
    const f = path.join(this.data, 'hot', this.project.key);
    let kept = [];
    try { kept = this.getState('hot-extra', []); } catch { /* none */ }
    if (Array.isArray(kept) && kept.length) { extra = [...extra, ...kept.filter((x) => typeof x === 'string')]; if (!on) { on = true; prefixes = []; } }
    if (!on) { if (fs.existsSync(f)) fs.rmSync(f, { force: true }); return; }
    let cur = null;
    try { cur = fs.readFileSync(f, 'utf8'); } catch { /* none yet */ }
    // Spellings seen before are kept while they exist (the sutarta command knows only the root; a hook knows both).
    const trim = (r) => String(r).replace(/\/+$/, '') || '/';
    const known = this.getState('hot-roots', []);
    const roots = [...new Set([...(Array.isArray(known) ? known : []), this.project.root, this.alias].filter(Boolean).map(trim))].filter((r) => fs.existsSync(r)).slice(0, 8);
    if (JSON.stringify(roots) !== JSON.stringify(known)) { try { this.setState('hot-roots', roots); } catch { /* next time */ } }
    const rels = prefixes === null ? [''] : [...new Set(prefixes.map((p) => String(p).replace(/^\.?\/+/, '').replace(/\/+$/, '')))];
    const lines = [...new Set([...roots.flatMap((r) => rels.map((p) => (p ? `${r}/${p}` : r))), ...extra.map(trim)])];
    let text = lines.join('\n') + '\n';
    if (!lines.length) text = '*\n';
    if (lines.length > 32 || lines.some((r) => /["\\\u0000-\u001f]/.test(r)) || findSecrets(text).length) text = '*\n';
    if (cur !== text) atomicWrite(f, text);
  }

  // The lines of this project's hot file ([] when it has none).
  hotLines() {
    try { return fs.readFileSync(path.join(this.data, 'hot', this.project.key), 'utf8').split('\n').filter(Boolean); } catch { return []; }
  }

  // --- per-session scratch ---------------------------------------------------------------------
  sessionFile(sessionId) {
    const safe = String(sessionId || 'none').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 80) || 'none';
    return path.join(this.dir, 'sessions', safe + '.json');
  }
  getSession(sessionId) { return readJson(this.sessionFile(sessionId), {}); }
  // The sweep baseline: per knowledge file (keyed by a hash of its path) its mtime, size and line
  // hashes. Hashes only, so it is written even when the store is read-only.
  baselineFile(sessionId) { return this.sessionFile(sessionId).replace(/\.json$/, '.lines.json'); }
  getBaseline(sessionId) { return readJson(this.baselineFile(sessionId), {}); }
  setBaseline(sessionId, value) {
    const text = JSON.stringify(value) + '\n';
    this.assertClean(text);
    atomicWrite(this.baselineFile(sessionId), text);
  }
  setSession(sessionId, value) {
    this.safeWrite(this.sessionFile(sessionId), JSON.stringify(this.clean(value)) + '\n');
  }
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
export function shortHash(value, n = 12) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, n);
}

// The project's identity (git common dir, origin, root commit) costs four git calls. The session start
// works it out and caches it; the other hooks read the cache.
function identityFile(data, dir) { return path.join(data, 'cache', `id-${shortHash(dir, 16)}.json`); }
export function readIdentity(data, dir) {
  const id = readJson(identityFile(data, dir), null);
  return id && id.key && id.root ? id : null;
}
export function writeIdentity(data, dir, project) {
  const text = JSON.stringify(project) + '\n';
  if (findSecrets(text).length) return; // a project path that looks like a secret: just don't cache it
  atomicWrite(identityFile(data, dir), text);
}

// The lists a session's walks found (core/walk.js), kept for the session. A new one clears the files of
// sessions older than SESSION_TTL_MS.
export function saveWalks(file, lists) {
  const text = JSON.stringify(lists) + '\n';
  if (findSecrets(text).length) return; // a path that looks like a secret: walked again instead
  if (!fs.existsSync(file)) {
    const dir = path.dirname(file);
    let names = [];
    try { names = fs.readdirSync(dir).filter((n) => /^walks-.+\.json$/.test(n)); } catch { /* none */ }
    for (const n of names) { try { if (Date.now() - fs.statSync(path.join(dir, n)).mtimeMs > SESSION_TTL_MS) fs.rmSync(path.join(dir, n), { force: true }); } catch { /* gone */ } }
  }
  atomicWrite(file, text);
}

// A line's fingerprint for the sweep baseline: the person's own lines are known by these, never kept.
export const lineHash = (line) => shortHash(String(line).replace(/\r$/, '').trim(), 10);

// Redact secrets in a knowledge file, line by line, leaving alone the lines whose hash is in `keep`
// (the lines the file had before the agent touched it: the person's own). keep = null sweeps every line.
// Writes through a symlink. Returns { removed, lines (1-based numbers of the lines changed), text }, or
// null when the file can't be read.
export function sweepLines(file, envValues, keep = null) {
  let real, text;
  try { real = fs.realpathSync(file); text = fs.readFileSync(real, 'utf8'); } catch { return null; }
  if (text.includes('\u0000')) return null; // binary: not knowledge
  let removed = 0;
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

// data: the data root (host.dataRoot). env: the environment with the shared-memory setting (host.env).
// hostName: the agent (host.name), stamped on what is written.
export function openStore(project, { data, env = process.env, push = 'later', hostName = null } = {}) {
  if (!data) throw new Error('the data folder is unknown');
  const envValues = storeSecrets(project.root), guardValues = guardSecrets(project.root);
  const store = new Store({ data, project, envValues, guardValues, hostName });
  // Each shared space that lists the project: a second store over its memories/. Sending memory to
  // a git repo needs the person's yes, given once per shared space on this machine (sutarta shared
  // accept, or connect); a folder stays on this machine, so being listed is the yes.
  let found = [];
  try { found = teamsFor(project, data, env); } catch { /* an unreadable shared space: none for this session */ }
  if (found.length) {
    // A yes given before it was per shared space (per project, by connect) still counts, once.
    let old = null;
    try { old = store.getState('team', {}).id || null; } catch { /* none */ }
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
export function writeEnvFile(file, vars, { pathPrepend = null } = {}) {
  if (!file) return;
  const q = (v) => "'" + String(v).replace(/'/g, "'\\''") + "'";
  let cur = '';
  try { cur = fs.readFileSync(file, 'utf8'); } catch { /* new */ }
  const lines = Object.entries(vars).filter(([, v]) => v != null).map(([k, v]) => `export ${k}=${q(v)}`);
  if (pathPrepend) lines.push(`case ":$PATH:" in *:${q(pathPrepend)}:*) ;; *) export PATH=${q(pathPrepend)}:"$PATH" ;; esac`);
  const missing = lines.filter((l) => !cur.split('\n').includes(l));
  if (missing.length) fs.appendFileSync(file, (cur && !cur.endsWith('\n') ? '\n' : '') + missing.join('\n') + '\n');
}

// Whether the hook after a tool call needs Node in this session (run.sh skips it when this file is
// missing and the call's input gives no other reason): set when a call reaches a watched block or a
// moment rule, or a failure was noted this turn; cleared at the next prompt.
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
export function markHere(store, root, id, what) {
  store.updateState('pending-here', (cur) => ({ ...(cur || {}), [root]: { ...((cur || {})[root] || {}), [id]: { ...what, date: new Date().toISOString().slice(0, 10) } } }));
}
// Whether the person said yes, on this machine, to keeping memories in the git room with this id.
export const roomYes = (data, id) => fs.existsSync(path.join(data, 'shared', String(id), 'accepted'));
// The person's yes, on this machine, to keeping memories in a git room (a rule said here for other
// repos goes there). A folder never leaves the machine: it needs none.
// setting: the yes is the location saved in the person's setting, so it goes when that does.
export function markRoomAccepted(data, id, { setting = false } = {}) {
  if (!/^[0-9a-f]{6,32}$/.test(String(id))) throw new Error('bad room id');
  atomicWrite(path.join(data, 'shared', id, 'accepted'), `${new Date().toISOString()}\n${setting ? 'setting\n' : ''}`);
}
const yesFromSetting = (data, id) => { try { return /^setting$/m.test(fs.readFileSync(path.join(data, 'shared', id, 'accepted'), 'utf8')); } catch { return false; } };
// The yeses that follow the person's setting, brought in line with it (ids: the git locations saved
// there now): one for each, and none left for a location they took out, however it was first given.
export function settingYeses(data, ids) {
  const want = new Set(ids);
  let have = [];
  try { have = fs.readdirSync(path.join(data, 'shared')).filter((d) => /^[0-9a-f]{6,32}$/.test(d)); } catch { /* none yet */ }
  for (const id of have) if (!want.has(id) && yesFromSetting(data, id)) removeFile(path.join(data, 'shared', id, 'accepted'));
  for (const id of want) if (!yesFromSetting(data, id)) markRoomAccepted(data, id, { setting: true });
}

// The first session after install: greeted once, never again. A data folder that already holds a
// memory (an earlier version's) needs no greeting. Bounded: at most 200 project folders looked at.
export const greeted = (data) => fs.existsSync(path.join(data, 'greeted'));
export function markGreeted(data) { atomicWrite(path.join(data, 'greeted'), new Date().toISOString() + '\n'); }
export function holdsMemories(data) {
  let projects = [];
  try { projects = fs.readdirSync(path.join(data, 'projects')).slice(0, 200); } catch { return false; }
  return projects.some((p) => { try { return fs.readdirSync(path.join(data, 'projects', p, 'memories')).some((f) => f.endsWith('.md')); } catch { return false; } });
}
