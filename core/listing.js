// @ts-check
// The rules index: one generated file in the repo (host.indexFile) that lists every rule sutarta keeps
// for it outside the instruction files, so a person can review them in a pull request, and a teammate
// without the agent has them too (check.js reads it).
//
// It is written again only when a rule of this checkout changes: what was listed last is kept as a hash
// (state 'listed'), so switching branches or pulling rewrites nothing. A rule this machine doesn't know
// (a teammate recorded it on theirs) stays as it is; one this machine knows has ended goes. Nothing in
// the text depends on the day or the machine, so two machines with the same rules write the same file.
//
// Never listed: what is kept for one person only, and a rule from a shared space that not everyone who
// can read this repo is sure to read (see sharedHere). The file says so once, whether or not there is
// one: "two rules were left out" would itself tell.
import fs from 'node:fs';
import path from 'node:path';
import { removeFile, SecretError, shortHash } from './store.js';
import { gitDirs, realish } from './repos.js';
import { findSecrets } from './secrets.js';
import { localDate } from './render.js';
import { manifest, sanitize, unhidden } from './team.js';
import { pendingFor } from './pending.js';

/** @import { Memory, Meta, Kind, Room } from './types.js' */
/** @import { Store } from './store.js' */

const MAX_BYTES = 512 * 1024, MAX_ENTRIES = 500;
/** @type {[Kind, string, string][]} */
const SECTIONS = [
  ['hold', 'On hold', 'Not to be changed until the end given.'],
  ['block', 'Never', 'A command that must not run, or files that must not be changed.'],
  ['moment', 'Before a command', 'One command must run before another.'],
  ['task', 'For one kind of task', 'Brought up when that task is asked for.'],
  ['note', 'Good to know', 'Facts this code has to account for.'],
  ['convention', 'To be written into the instruction files', 'Agreed in another repo for this one too.'],
];
const HEAD = (/** @type {string} */ agent) => `# Rules kept for this repo

Written by sutarta; don't edit it. To change a rule, tell ${agent}, and this file follows.
Decisions and conventions are lines in the instruction files themselves. Rules that are personal, or kept where not everyone with this repo can read them, are never listed here.
`;

// --- one entry ------------------------------------------------------------------------------------

const line = (/** @type {unknown} */ t, n = 400) => { const s = unhidden(String(t || '')).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
// A code span that survives a backtick in it.
const code = (/** @type {string} */ x) => (x.includes('`') ? `\`\` ${x} \`\`` : `\`${x}\``);
const codes = (/** @type {string[]|undefined} */ list) => (list || []).map((x) => code(line(x))).join(', ');
const readCodes = (/** @type {string} */ t) => [...t.matchAll(/(`+)\s?(.+?)\s?\1(?!`)/g)].map((m) => m[2]);

/** @param {Meta} m */
function endsOf(m) {
  const parts = [];
  if (m.branch && m.into) parts.push(`when ${code(m.branch)} (${m.branch_tip ? `at ${code(m.branch_tip)}` : 'not seen'}${m.ahead === false ? ', nothing on it yet' : ''}) is merged into ${code(m.into)}`);
  if (m.last_day) parts.push(`after ${m.last_day}`);
  return parts.join(', or ');
}

/** @param {Memory} m @returns {string[]} */
function entryLines(m) {
  const { meta } = m;
  /** @type {[string, string][]} */
  const f = [];
  const runs = Array.isArray(meta.run) ? meta.run : [];
  if (meta.kind === 'hold' || (meta.kind === 'block' && (meta.paths || []).length)) f.push(['files', codes(meta.paths)]);
  if (meta.kind === 'block') {
    if (runs.length) f.push(['commands', codes(runs)]);
    f.push(['stops', meta.state === 'active' ? 'every time' : 'held back the first time, stopped from the second']);
  }
  if (meta.kind === 'moment') f.push(['before', codes([meta.before || ''])], ['run first', codes([String(meta.run || '')])]);
  if (meta.kind === 'task') { f.push(['task', line(meta.task)]); if (meta.trigger) f.push(['commands', codes(String(meta.trigger).split(',').map((x) => x.trim()))]); }
  if (meta.kind === 'note') { f.push(['about', line(meta.about)]); if ((meta.files || []).length) f.push(['files', codes(meta.files)]); }
  if (meta.until || meta.kind === 'hold') f.push(['until', line(meta.until || 'someone lifts it')]);
  if (meta.until) f.push(['ends by itself', endsOf(meta) || 'no, someone has to lift it']);
  const names = meta.decided_by && meta.decided_by.length ? meta.decided_by : [meta.recorded_by || 'someone'];
  f.push(['who', `${line(names.join(' and '))}, ${meta.said_at || String(meta.recorded_at || '').slice(0, 10)}`]);
  f.push(['why', meta.why ? line(meta.why) : 'no reason given']);
  if (m.room) f.push(['from', 'a shared space']);
  return [`- **${line(m.body.split('\n')[0])}** \`${meta.id}\``, ...f.map(([k, v]) => `  - ${k}: ${v}`)];
}

const ENTRY = /^[-*] \*\*(.+)\*\* `(\d{8}-[0-9a-f]{8})`\s*$/;
/** An entry of the file: its lines, and what they say. @typedef {{ id: string, kind: Kind, lines: string[], memory: Memory|null }} Listed */

// The file's entries. What a line says is taken as it stands in the file: what a reviewer read is what
// counts. A conflict's markers are skipped, so both sides' entries are there.
/** @param {string} text @returns {Listed[]} */
export function readListing(text) {
  /** @type {Listed[]} */
  const out = [];
  if (text.length > MAX_BYTES) return out;
  /** @type {Kind|null} */
  let kind = null;
  /** @type {Listed|null} */
  let cur = null;
  for (const raw of text.split(/\r?\n/)) {
    if (/^(?:<{7}|={7}|>{7}|\|{7})/.test(raw)) { cur = null; continue; }
    const h = /^## (.+?)\s*$/.exec(raw);
    if (h) { kind = (SECTIONS.find((s) => s[1] === h[1]) || [null])[0]; cur = null; continue; }
    const e = ENTRY.exec(raw);
    if (e) { cur = kind && out.length < MAX_ENTRIES ? { id: e[2], kind, lines: [raw.trimEnd()], memory: null } : null; if (cur) out.push(cur); continue; }
    if (cur && /^\s+[-*] /.test(raw)) cur.lines.push(raw.trimEnd()); else cur = null;
  }
  const seen = new Set();
  return out.filter((x) => !seen.has(x.id) && seen.add(x.id)).map((x) => ({ ...x, memory: memoryOf(x) }));
}

/** @param {Listed} x @returns {Memory|null} */
function memoryOf({ id, kind, lines }) {
  /** @type {Record<string, string>} */
  const f = {};
  for (const l of lines.slice(1)) { const m = /^\s+[-*] ([a-z ]+): (.*)$/.exec(l); if (m) f[m[1]] = m[2]; }
  const body = (ENTRY.exec(lines[0]) || [])[1] || '';
  const who = /^(.*), (\d{4}-\d{2}-\d{2})$/.exec(f.who || '');
  const ends = f['ends by itself'] || '';
  const branch = /when `([^`]+)` \((?:at `([0-9a-f]{7,12})`|not seen)(, nothing on it yet)?\) is merged into `([^`]+)`/.exec(ends);
  const day = /\bafter (\d{4}-\d{2}-\d{2})$/.exec(ends);
  const files = f.files ? readCodes(f.files) : [];
  /** @type {Meta} */
  const meta = {
    format: 1, id, status: 'active', kind, audience: 'team', recorded_at: '',
    decided_by: who ? who[1].split(' and ') : [], said_at: who ? who[2] : '', why: !f.why || f.why === 'no reason given' ? null : f.why,
    ...(f.until ? { until: f.until } : {}),
    ...(day ? { last_day: day[1] } : {}),
    ...(branch ? { branch: branch[1], branch_tip: branch[2] || null, into: branch[4], ahead: !branch[3] } : {}),
    ...(kind === 'hold' || kind === 'block' ? { paths: files } : {}),
    ...(kind === 'block' ? { run: f.commands ? readCodes(f.commands) : [], state: /every time/.test(f.stops || '') ? 'active' : 'watch' } : {}),
    ...(kind === 'moment' ? { before: readCodes(f.before || '')[0], run: readCodes(f['run first'] || '')[0] } : {}),
    ...(kind === 'task' ? { task: f.task || '' } : {}),
    ...(kind === 'note' ? { about: f.about || '', files } : {}),
  };
  return sanitize({ meta, body });
}

// --- which rules are listed -----------------------------------------------------------------------

// The shared space whose rules may stand in this repo's files. Who can read a repo and who can read a
// space is not known here, so: the only space that lists the repo, or of several the one that lists the
// most repos (the one everybody has). A rule that is only in a narrower one was put there because not
// everybody should see it.
/** @param {Store} store @returns {Room|null} */
function sharedHere(store) {
  const rooms = store.rooms.map((r) => { let n = 0; try { n = Object.keys(manifest(r.dir).repos).length; } catch { /* unreadable: the narrowest */ } return { r, n }; }).sort((a, b) => b.n - a.n);
  if (!rooms.length || (rooms.length > 1 && rooms[0].n === rooms[1].n)) return null;
  return rooms[0].r.accepted ? rooms[0].r : null;
}

/** @param {Store} store @param {Memory} m @param {Room|null} open */
const listed = (store, m, open) => (m.room ? !!open && m.room.id === open.id : !m.meta.personal && !(store.team && store.team.accepted && m.meta.audience === 'me'));

// The rules this machine would list, by id, with the conventions agreed elsewhere for this repo that
// are not in its instruction files yet.
/** @param {Store} store @param {import('./host.js').Host} host @returns {Memory[]} */
function toList(store, host) {
  const open = sharedHere(store);
  const pending = pendingFor(store, store.project.root, host);
  const have = new Map();
  for (const m of [...store.list({ kind: ['hold', 'block', 'moment', 'task'] }), ...store.notes(), ...pending]) if (listed(store, m, open)) have.set(m.meta.id, m);
  return [...have.values()].sort((a, b) => (a.meta.id < b.meta.id ? -1 : 1));
}

// --- writing it -----------------------------------------------------------------------------------

// In the middle of a rebase or a merge a changed file would get in git's way.
/** @param {string} root */
function busy(root) {
  const d = gitDirs(root);
  return !d || ['rebase-merge', 'rebase-apply', 'MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD', 'BISECT_LOG'].some((f) => fs.existsSync(path.join(d.gitdir, f)));
}

/** @param {string} file */
const read = (file) => { try { return fs.readFileSync(file, 'utf8'); } catch { return null; } };

/** @param {Listed[]} entries @param {string} agent */
function render(entries, agent) {
  const parts = [HEAD(agent)];
  for (const [kind, title, about] of SECTIONS) {
    const rows = entries.filter((e) => e.kind === kind).sort((a, b) => (a.id < b.id ? -1 : 1));
    if (rows.length) parts.push(`## ${title}\n\n${about}\n\n${rows.map((e) => e.lines.join('\n')).join('\n')}\n`);
  }
  return parts.join('\n');
}

const OFF = /^(?:off|0|false|no)$/i;
/** Off by the person's option, or nowhere to write. @param {import('./host.js').Host} host */
export const listingOn = (host) => !!host.indexFile && !OFF.test(String((host.env || {}).SUTARTA_INDEX || ''));

// Bring the file up to date. 'new': it was made just now; 'changed'; 'gone': its last rule ended; null:
// left as it is. Never throws: a rule is kept whether or not it could be listed.
/** @param {Store} store @param {import('./host.js').Host} host @returns {'new'|'changed'|'gone'|null} */
export function syncListing(store, host) {
  try { return sync(store, host); } catch { return null; }
}
/** @param {Store} store @param {import('./host.js').Host} host */
function sync(store, host) {
  const root = store.project.root;
  if (!host.indexFile || !listingOn(host) || store.readOnly || !store.project.git) return null;
  const file = path.join(root, host.indexFile);
  if (path.relative(realish(root), realish(file)) !== path.relative(root, file)) return null; // a link out of the repo
  // A rule with what looks like a secret in it is left out, the rest is listed.
  const mine = toList(store, host).map((m) => ({ id: m.meta.id, kind: m.meta.kind === 'decision' ? /** @type {Kind} */ ('convention') : m.meta.kind, lines: entryLines(m), memory: m }))
    .filter((e) => !findSecrets(e.lines.join('\n'), { envValues: store.envValues }).length);
  const sig = shortHash(JSON.stringify(mine.map((e) => e.lines)), 16), key = shortHash(root, 16);
  const last = store.getState('listed', /** @type {Record<string, string>} */ ({}));
  const text = read(file);
  const conflict = !!text && /^<{7}/m.test(text);
  if (last[key] === sig && !conflict) return null;
  if (!conflict && busy(root)) return null;
  const done = () => { store.updateState('listed', (cur) => { cur[key] = sig; }, /** @type {Record<string, string>} */ ({})); };
  if (!mine.length && text === null) { if (last[key]) done(); return null; }
  const ids = new Set(mine.map((e) => e.id));
  const known = new Set([store, ...store.rooms.map((r) => r.store)].flatMap((s) => s.listOwn({ status: null }).map((m) => m.meta.id)));
  const today = localDate();
  const theirs = readListing(text || '').filter((e) => !ids.has(e.id) && !known.has(e.id) && !(e.memory?.meta.last_day && e.memory.meta.last_day < today));
  const all = [...mine, ...theirs];
  if (!all.length) { removeFile(file); done(); return 'gone'; }
  const next = render(all, host.words.agent);
  if (next === (text || '').replace(/\r\n/g, '\n')) { done(); return null; }
  try { store.safeWrite(file, next); } catch (e) { if (e instanceof SecretError) return null; throw e; }
  done();
  return text === null ? 'new' : 'changed';
}

// The rules the file lists that this machine doesn't keep itself: a teammate's. An entry past its last
// day is over.
/** @param {string} root @param {import('./host.js').Host} host @param {Set<string>} known @returns {Memory[]} */
export function listedByOthers(root, host, known) {
  const text = host.indexFile ? read(path.join(root, host.indexFile)) : null;
  const today = localDate();
  return readListing(text || '').flatMap((e) => (e.memory && !known.has(e.id) && !(e.memory.meta.last_day && e.memory.meta.last_day < today) ? [e.memory] : []));
}

// Take one entry out of the file (its rule was ended here, and no store on this machine holds it).
/** @param {Store} store @param {import('./host.js').Host} host @param {string} id @returns {Memory|null} */
export function unlist(store, host, id) {
  if (!host.indexFile) return null;
  const file = path.join(store.project.root, host.indexFile);
  const entries = readListing(read(file) || '');
  const it = entries.find((e) => e.id === id);
  if (!it) return null;
  const rest = entries.filter((e) => e !== it);
  if (rest.length) store.safeWrite(file, render(rest, host.words.agent)); else removeFile(file);
  return it.memory;
}
