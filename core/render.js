// @ts-check
// How a memory is shown: who said it and when, in words, always with the absolute date.
import { oneLine } from './team.js';

export function localDate(d = new Date()) {
  const p = (/** @type {number} */ n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** @param {string} ymd */
function dayNumber(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

/** How many days ago a day was. @param {string} ymd @param {Date} [now] */
export const daysAgo = (ymd, now = new Date()) => dayNumber(localDate(now)) - dayNumber(ymd);

/** @param {string|undefined} ymd @param {Date} [now] */
export function relativeDay(ymd, now = new Date()) {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd || '';
  const diff = daysAgo(ymd, now);
  if (diff === 0) return 'today';
  if (diff === 1) return 'yesterday';
  if (diff > 1 && diff < 7) return `${diff} days ago`;
  if (diff === -1) return 'tomorrow';
  return '';
}

// "Ana, yesterday (2026-12-04)" / "you, today (2026-12-05)" / "Ana and Ben, 2026-11-20"
// Names and dates may come from a teammate's file: each on one line and cut, and no more than ten names.
/** @param {Partial<import('./types.js').Meta>} meta @param {{ now?: Date, me?: string|null }} [opts] */
export function attribution(meta, { now = new Date(), me = null } = {}) {
  const said = /** @type {string[]} */ ([]).concat(meta.decided_by || []), name = (/** @type {string} */ n) => (me && n === me ? 'you' : oneLine(n, 80));
  const all = (said.length ? said : [meta.recorded_by || 'someone']).map(name), names = all.length > 10 ? [...all.slice(0, 10), `${all.length - 10} more`] : all;
  const who = names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1] : names[0];
  const when = oneLine(meta.said_at || String(meta.recorded_at || '').slice(0, 10), 20);
  const rel = relativeDay(when, now);
  let out = rel ? `${who}, ${rel} (${when})` : `${who}, ${when}`;
  if (meta.recorded_by && said.length && !said.includes(meta.recorded_by)) {
    out += `, recorded by ${name(meta.recorded_by)}`;
  }
  return out;
}

// Resolve "today", "yesterday", "N days ago", or an ISO date to YYYY-MM-DD (local time).
/** @param {string|undefined} word @param {Date} [now] */
export function resolveDay(word, now = new Date()) {
  const w = String(word || 'today').trim().toLowerCase();
  if (/^\d{4}-\d{2}-\d{2}$/.test(w)) return w;
  const back = (/** @type {number} */ n) => { const d = new Date(now); d.setDate(d.getDate() - n); return localDate(d); };
  if (w === 'today' || w === 'now') return back(0);
  if (w === 'yesterday') return back(1);
  const m = w.match(/^(\d+)\s+days?\s+ago$/);
  if (m) return back(Number(m[1]));
  return null;
}
