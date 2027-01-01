// @ts-check
// What sutarta did, counted on this machine and never sent anywhere. Per project (state 'stats'), each
// count kept by day so a window can be asked for (`sutarta stats --since 7d`); counts from before days
// were kept (0.2.8) stay as totals and count only without a window. `sutarta stats --all` and
// `sutarta report` read every project in the data folder. A count that fails to be written is lost,
// never retried.
//
// Off unless the person turned it on (option "Keep usage stats"; SUTARTA_STATS=on): then nothing is
// counted and no hook time is kept, and what was kept is deleted (purgeStats). What other features need
// stays either way: when each rule last came up (unused.js), skipped remarks and drafts (remarks.js).
//
// The report is for the person to paste where they choose: by default it names no project, path, rule
// text or file, only numbers ("project 1"); --names puts the folder names in.
import fs from 'node:fs';
import path from 'node:path';
import { Store, appendCapped, removeFile } from './store.js';
import { known } from './remarks.js';
import { localDate } from './render.js';
import { shows } from './unused.js';

/** @import { Memory } from './types.js' */
/** A count's name: saved, saved.<kind>, given, verdict.<v>,
 * sessions, blocked, heldBack, blockLifted, retired. @typedef {string} Stat */
/** @typedef {Record<string, number|string|Record<string, Record<string, number>>> & { since?: string, days?: Record<string, Record<string, number>> }} Stats */

const KEEP_DAYS = 400;
const TIMES = 'timings.log';

let on = false;
/** Set once per process from the host's environment. @param {import('./host.js').Env|undefined} env */
export function useStats(env) { on = String((env || {}).SUTARTA_STATS || '') === 'on'; return on; }
export const statsKept = () => on;

// Delete every count and hook time kept in a data folder (turned off, or kept by 0.2.8 before it was
// a choice). Only the given project's when one is named.
/** @param {string|null|undefined} data @param {string|null} [projectKey] */
export function purgeStats(data, projectKey = null) {
  if (!data) return;
  const dir = path.join(data, 'projects');
  /** @type {string[]} */
  let keys = [];
  try { keys = projectKey ? [projectKey] : fs.readdirSync(dir); } catch { /* none */ }
  for (const k of keys) removeFile(path.join(dir, k, 'state', 'stats.json'));
  removeFile(path.join(data, TIMES));
}

/** @param {Store} store @param {Record<Stat, number>} counts */
export function bumpAll(store, counts) {
  if (!on || !store || store.readOnly) return;
  try {
    const day = localDate();
    store.updateState('stats', (/** @type {Stats} */ cur) => {
      const c = cur && typeof cur === 'object' && !Array.isArray(cur) ? cur : {};
      const days = c.days && typeof c.days === 'object' ? c.days : (c.days = {});
      const d = days[day] || (days[day] = {});
      for (const [k, n] of Object.entries(counts)) d[k] = (Number(d[k]) || 0) + n;
      if (!c.since) c.since = new Date().toISOString();
      const old = Object.keys(days).sort().slice(0, -KEEP_DAYS);
      for (const k of old) delete days[k];
      return c;
    }, /** @type {Stats} */ ({}));
  } catch { /* not counted */ }
}
/** @param {Store} store @param {Stat} key @param {number} [n] */
export const bump = (store, key, n = 1) => bumpAll(store, { [key]: n });
/** A rule kept: the total and by kind. @param {Store} store @param {string} kind */
export const bumpSaved = (store, kind) => bumpAll(store, { saved: 1, [`saved.${kind}`]: 1 });

/** @param {Store} store @returns {Stats} */
export function readStats(store) {
  try { const s = store.getState('stats', /** @type {Stats} */ ({})); return s && typeof s === 'object' && !Array.isArray(s) ? s : {}; } catch { return {}; }
}

// The counts in a window (since: a local date, inclusive), or all of them.
/** @param {Stats} s @param {string|null} since @returns {Record<string, number>} */
export function countsOf(s, since) {
  /** @type {Record<string, number>} */
  const out = {};
  const add = (/** @type {string} */ k, /** @type {unknown} */ v) => { if (typeof v === 'number' && v > 0) out[k] = (out[k] || 0) + v; };
  if (!since) for (const [k, v] of Object.entries(s)) if (k !== 'days' && k !== 'since') add(k, v);
  for (const [day, d] of Object.entries(s.days || {})) if (!since || day >= since) for (const [k, v] of Object.entries(d || {})) add(k, v);
  return out;
}

// "7d", "2w" or a date: the first day counted, as a local date. Null for none; throws on anything else.
/** @param {unknown} v @param {Date} [now] @returns {string|null} */
export function sinceDay(v, now = new Date()) {
  if (v === undefined || v === null || v === true || v === '') return null;
  const t = String(v).trim();
  const rel = /^(\d{1,4})([dw])$/i.exec(t);
  if (rel) { const d = new Date(now); d.setDate(d.getDate() - Number(rel[1]) * (rel[2].toLowerCase() === 'w' ? 7 : 1) + 1); return localDate(d); }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t) && !Number.isNaN(Date.parse(`${t}T12:00:00`))) return t;
  throw new Error(`--since takes a number of days or weeks (7d, 2w) or a date (2026-12-01), not "${t}"`);
}

// --- what a project's rules show ------------------------------------------------------------------

// How a hold ended, from what was written when it ended: never its words.
/** @param {Memory} m */
function endedHow(m) {
  const by = Array.isArray(m.meta.ended_by) ? m.meta.ended_by.join(',') : String(m.meta.ended_by || '');
  const why = String(m.meta.ended_why || '');
  if (why === 'moved to personal') return 'moved to personal';
  if (by !== 'sutarta') return 'ended by the person';
  if (/^its other part\b/.test(why)) return 'with its other part in a shared space';
  if (/^the day it was for\b/.test(why)) return 'its day was over';
  if (/^the branch .* was merged/.test(why)) return 'its branch was merged';
  return 'ended by itself';
}

// The holds that ended, each once: a shared space is read for every repo that uses it.
/** @param {Store[]} stores @param {string|null} since */
function ended(stores, since) {
  /** @type {Record<string, number>} */
  const out = {};
  const holds = stores.flatMap((s) => [...s.listOwn({ status: 'ended', kind: ['hold'] }), ...(s.rooms.length ? s.list({ status: 'ended', kind: ['hold'] }) : [])]);
  for (const m of new Map(holds.map((h) => [h.meta.id, h])).values()) {
    if (since && localDate(new Date(String(m.meta.ended_at || 0))) < since) continue;
    const how = endedHow(m);
    out[how] = (out[how] || 0) + 1;
  }
  return out;
}
/** Those in the shared spaces, which no project's own numbers hold. @param {Store[]} spaces @param {string|null} since */
export function endedShared(spaces, since) { try { return ended(spaces, since); } catch { return {}; } }
/** @param {Record<string, number>} holdsEnded */
export const endedText = (holdsEnded) => `${sum(holdsEnded)}${sum(holdsEnded) ? ` (${list(holdsEnded)})` : ''}`;

/** @typedef {{ counts: Record<string, number>, holdsEnded: Record<string, number>, drafts: number, neverCameUp: number }} Summary */
/** @param {Store} store @param {string|null} since @returns {Summary} */
export function summarize(store, since) {
  const counts = countsOf(readStats(store), since);
  /** @type {Record<string, number>} */
  let holdsEnded = {};
  try { holdsEnded = ended([store], since); } catch { /* none */ }
  let drafts = 0;
  try { drafts = known(store).filter((r) => r.s === 'draft').length; } catch { /* none */ }
  let neverCameUp = 0;
  try {
    const ever = new Set(/** @type {{ ever?: string[] }} */ (store.getState('unused', {})).ever || []);
    neverCameUp = store.listOwn({ kind: ['hold', 'block', 'moment', 'task', 'note'] }).filter((m) => shows(m) && !ever.has(m.meta.id)).length;
  } catch { /* none */ }
  return { counts, holdsEnded, drafts, neverCameUp };
}

const list = (/** @type {Record<string, number>} */ o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', ');
const sum = (/** @type {Record<string, number>} */ o) => Object.values(o).reduce((a, b) => a + b, 0);
/** @param {Record<string, number>} c @param {string} prefix */
const byPrefix = (c, prefix) => Object.fromEntries(Object.entries(c).filter(([k]) => k.startsWith(prefix)).map(([k, v]) => [k.slice(prefix.length), v]));

/** @param {Summary} a @param {Summary} b @returns {Summary} */
function add(a, b) {
  const merge = (/** @type {Record<string, number>} */ x, /** @type {Record<string, number>} */ y) => { const o = { ...x }; for (const [k, v] of Object.entries(y)) o[k] = (o[k] || 0) + v; return o; };
  return { counts: merge(a.counts, b.counts), holdsEnded: merge(a.holdsEnded, b.holdsEnded), drafts: a.drafts + b.drafts, neverCameUp: a.neverCameUp + b.neverCameUp };
}

// --- every project on this machine ----------------------------------------------------------------

/** @typedef {{ key: string, name: string, store: Store }} Known */
/** The projects in a data folder, each with a read-only view of its store. @param {string} data @returns {Known[]} */
export function projectsIn(data) {
  const dir = path.join(data, 'projects');
  let keys = [];
  try { keys = fs.readdirSync(dir); } catch { return []; }
  /** @type {Known[]} */
  const out = [];
  for (const key of keys.sort()) {
    let p;
    try { p = JSON.parse(fs.readFileSync(path.join(dir, key, 'project.json'), 'utf8')); } catch { continue; }
    if (!p || typeof p !== 'object') continue;
    const project = { ...p, key };
    try { out.push({ key, name: path.basename(String(p.root || key)), store: new Store({ data, project }) }); } catch { /* unreadable */ }
  }
  return out;
}

// --- hook times -----------------------------------------------------------------------------------

const MAX_TIMES = 256 * 1024;
// One line per hook that ran Node: when, which, how long since the process started (Node's start and
// the plugin's own work). Kept to the last few thousand.
/** @param {string|null|undefined} data @param {string} event @param {number} ms */
export function noteTime(data, event, ms) {
  if (!on || !data || !/^[A-Za-z:]{1,40}$/.test(event) || !Number.isFinite(ms)) return;
  const file = path.join(data, TIMES);
  try {
    appendCapped(file, `${Math.round(Date.now() / 1000)} ${event} ${Math.round(ms)}`, MAX_TIMES);
  } catch { /* not kept */ }
}
/** @param {string} data @param {string|null} since @returns {{ n: number, p50: number, p95: number }|null} */
export function hookTimes(data, since) {
  let text = '';
  try { text = fs.readFileSync(path.join(data, TIMES), 'utf8'); } catch { return null; }
  const from = since ? Date.parse(`${since}T00:00:00`) / 1000 : 0;
  const ms = text.split('\n').map((l) => l.split(' ')).filter((p) => p.length === 3 && Number(p[0]) >= from).map((p) => Number(p[2])).filter(Number.isFinite).sort((a, b) => a - b);
  if (!ms.length) return null;
  const at = (/** @type {number} */ p) => ms[Math.min(ms.length - 1, Math.max(0, Math.ceil(p * ms.length) - 1))];
  return { n: ms.length, p50: at(0.5), p95: at(0.95) };
}

// --- the rows -------------------------------------------------------------------------------------

/** @param {Summary} s @returns {[string, string][]} */
function rows({ counts: c, holdsEnded, drafts, neverCameUp }) {
  const n = (/** @type {string} */ k) => c[k] || 0;
  const kinds = byPrefix(c, 'saved.'), verdicts = byPrefix(c, 'verdict.');
  return [
    ['sessions', String(n('sessions'))],
    ['rules saved', `${n('saved')}${sum(kinds) ? ` (${list(kinds)})` : ''}`],
    ['background check', sum(verdicts) ? list(Object.fromEntries(Object.entries(verdicts).map(([k, v]) => [k === 'noAnswer' ? 'no answer' : k, v]))) : 'none'],
    ['drafts brought up again', String(n('given'))],
    ['drafts not saved', String(drafts)],
    ['blocks hit', `${n('blocked')}${n('heldBack') ? ` (and held back once: ${n('heldBack')})` : ''}`],
    ['blocks lifted by you', String(n('blockLifted'))],
    ['holds started', String(n('saved.hold'))],
    ['holds ended', endedText(holdsEnded)],
    ['rules retired', String(n('retired'))],
    ['rules that never came up', String(neverCameUp)],
  ];
}

/** @param {string} how  the host's way to turn them on */
export const statsOff = (how) => `Usage stats are off, so nothing is counted. To keep them (numbers only, on this machine): ${how}`;

/** @param {Summary} s @param {{ title: string }} o */
export function statsText(s, { title }) {
  return [title, ...rows(s).map(([k, v]) => `  ${k.padEnd(42)}${v}`)].join('\n');
}

// --- the report -----------------------------------------------------------------------------------

/** @param {string} data @param {{ since: string|null, names?: boolean, version?: string, spaces?: Store[] }} o */
export function report(data, { since, names = false, version = '', spaces = [] }) {
  const shared = endedShared(spaces, since);
  const all = projectsIn(data).map((p) => ({ ...p, s: summarize(p.store, since) }))
    .filter((p) => sum(p.s.counts) || sum(p.s.holdsEnded) || p.s.drafts || p.s.neverCameUp)
    .sort((a, b) => (b.s.counts.sessions || 0) - (a.s.counts.sessions || 0) || (a.key < b.key ? -1 : 1));
  const total = all.reduce((t, p) => add(t, p.s), /** @type {Summary} */ ({ counts: {}, holdsEnded: shared, drafts: 0, neverCameUp: 0 }));
  const table = (/** @type {[string, string][]} */ r) => ['| | |', '|---|---|', ...r.map(([k, v]) => `| ${k} | ${v} |`)].join('\n');
  const t = hookTimes(data, since);
  const parts = [
    `# sutarta report${version ? ` (${version})` : ''}`,
    '',
    `${since ? `Since ${since}` : 'Since counting began'}, on one machine. ${names ? 'Projects by folder name.' : 'Projects by number: no names, paths, rule text or file names.'} Counted from 0.2.9 on, except saved, asked, skipped, blocks hit and asks waved off, which earlier versions counted too (only without --since).`,
    '',
    `## All projects (${all.length})`,
    '',
    table(rows(total)),
    '',
    `Hook time on this machine: ${t ? `median ${t.p50} ms, p95 ${t.p95} ms (${t.n} hooks that ran Node)` : 'none recorded yet'}.`,
  ];
  all.forEach((p, i) => parts.push('', `## ${names ? p.name.replace(/[\r\n|`]/g, ' ') : `Project ${i + 1}`}`, '', table(rows(p.s))));
  if (sum(shared)) parts.push('', '## Shared spaces', '', table([['holds ended', endedText(shared)]]));
  parts.push('', '## Your notes', '',
    '1. What it caught that you would otherwise have had to repeat:',
    '2. What it missed:',
    '3. When it asked for nothing:',
    '4. A block that was wrong or annoying:',
    '5. Anything that felt slow:', '');
  return parts.join('\n');
}
