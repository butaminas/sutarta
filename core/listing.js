// @ts-check
// The rules index: one generated file, INDEX.md in the project's own folder of the data folder
// (store.dir), that lists every rule sutarta keeps for a repo outside the instruction files, for the
// person to read in one place. Nothing of it is written into the repo: a generated file there would be
// a change in every checkout and churn with every teammate's update. A rule from a shared space is kept
// in that space; the index only names it.
//
// It is written again only when a rule changes: what was listed last is kept as a hash (state 'listed').
// Nothing in the text depends on the day or the machine.
import path from 'node:path';
import { removeFile, SecretError, shortHash, keyOf, shownMeta } from './store.js';
import { findSecrets, redact } from './secrets.js';
import { unhidden } from './team.js';
import { sharedRules, reach } from './shared-rules.js';
import { pendingFor } from './pending.js';

/** @import { Memory, Meta, Kind } from './types.js' */
/** @import { Store } from './store.js' */

/** @type {[Kind, string, string][]} */
const SECTIONS = [
  ['hold', 'On hold', 'Not to be changed until the end given.'],
  ['block', 'Never', 'A command that must not run, or files that must not be changed.'],
  ['moment', 'Before a command', 'One command must run before another.'],
  ['task', 'For one kind of task', 'Brought up when that task is asked for.'],
  ['note', 'Good to know', 'Facts this code has to account for.'],
  ['convention', 'To be written into the instruction files', 'Agreed in another repo for this one too.'],
];
// With shared_delivery on, a shared decision or convention stays in the shared space.
const SHARED_SECTION = /** @type {const} */ (['convention', 'Shared decisions and conventions', 'Kept in a shared space and given to each session where they apply.']);
const HEAD = (/** @type {string} */ agent, /** @type {string} */ repo, /** @type {boolean} */ shared) => `# Rules kept for ${repo}

Written by sutarta; don't edit it. To change a rule, tell ${agent}, and this file follows.
Decisions and conventions${shared ? ' for this repo alone' : ''} are lines in the instruction files themselves. A rule from a shared space is kept in that space.
`;

// --- one entry ------------------------------------------------------------------------------------

const line = (/** @type {unknown} */ t, n = 400) => { const s = unhidden(String(t || '')).replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1)}…` : s; };
// A code span that survives a backtick in it.
const code = (/** @type {string} */ x) => (x.includes('`') ? `\`\` ${x} \`\`` : `\`${x}\``);
const codes = (/** @type {string[]|undefined} */ list) => (list || []).map((x) => code(line(x))).join(', ');

/** @param {Meta} m */
function endsOf(m) {
  const parts = [];
  if (m.branch && m.into) parts.push(`when ${code(m.branch)} (${m.branch_tip ? `at ${code(m.branch_tip)}` : 'not seen'}${m.ahead === false ? ', nothing on it yet' : ''}) is merged into ${code(m.into)}`);
  if (m.tag) parts.push(`when the tag ${code(m.tag)} exists`);
  if (m.last_day) parts.push(`after ${m.last_day}`);
  return parts.join(', or ');
}

// shared: the setting shared_delivery is on.
/** @param {Memory} m @param {boolean} shared @returns {string[]} */
function entryLines(m, shared) {
  const meta = shownMeta(m);
  /** @type {[string, string][]} */
  const f = [];
  const runs = Array.isArray(meta.run) ? meta.run : [];
  if (meta.kind === 'hold' || (meta.kind === 'block' && (meta.paths || []).length)) f.push(['files', codes(meta.paths)]);
  if (meta.kind === 'block') {
    if (runs.length) f.push(['commands', codes(runs)]);
    f.push(['stops', meta.state === 'active' ? 'every time' : 'held back the first time, stopped from the second']);
  }
  if (meta.kind === 'moment') f.push(['before', codes([meta.before || ''])], ['run first', codes([String(meta.run || '')])]);
  if ((meta.kind === 'moment' || meta.kind === 'task') && (meta.files || []).length) f.push(['only when it changes', codes(meta.files)]);
  if (meta.kind === 'task') { f.push(['task', line(meta.task)]); if (meta.trigger) f.push(['commands', codes(String(meta.trigger).split(',').map((x) => x.trim()))]); }
  if (meta.kind === 'note') { f.push(['about', line(meta.about)]); if ((meta.files || []).length) f.push(['files', codes(meta.files)]); }
  if (meta.until || meta.kind === 'hold') f.push(['until', line(meta.until || 'someone lifts it')]);
  if (meta.until) f.push(['ends by itself', endsOf(meta) || 'no, someone has to lift it']);
  const names = meta.decided_by && meta.decided_by.length ? meta.decided_by : [meta.recorded_by || 'someone'];
  f.push(['who', `${line(names.join(' and '))}, ${meta.said_at || String(meta.recorded_at || '').slice(0, 10)}`]);
  f.push(['why', meta.why ? line(meta.why) : 'no reason given']);
  if (m.room) f.push(['from', `the shared space ${code(line(m.room.name || m.room.id))}`]);
  const { applies, said } = reach(meta);
  if (shared && (m.room || Array.isArray(meta.repos)) && applies) { f.push(['applies in', line(applies)]); if (said) f.push(['said in', line(said)]); }
  return [`- **${line(m.body.split('\n')[0])}** \`${meta.id}\``, ...f.map(([k, v]) => `  - ${k}: ${v}`)];
}

// --- which rules are listed -----------------------------------------------------------------------

// Every rule in force for this repo, from this machine's store and the shared spaces it reads.
/** @param {Store} store @param {import('./host.js').Host} host @returns {Memory[]} */
function toList(store, host) {
  const have = new Map();
  for (const m of [...store.list({ kind: ['hold', 'block', 'moment', 'task'] }), ...store.notes(), ...pendingFor(store, store.project.root, host), ...sharedRules(store, store.project.root, host)]) have.set(store.delivery ? keyOf(m) : m.meta.id, m);
  return [...have.values()].sort((a, b) => (a.meta.id < b.meta.id ? -1 : 1));
}

// --- writing it -----------------------------------------------------------------------------------

/** @param {{ kind: Kind, lines: string[] }[]} entries @param {string} agent @param {string} repo @param {boolean} shared */
function render(entries, agent, repo, shared) {
  const parts = [HEAD(agent, repo, shared)];
  for (const [kind, title, about] of SECTIONS.map((s) => (shared && s[0] === SHARED_SECTION[0] ? SHARED_SECTION : s))) {
    const rows = entries.filter((e) => e.kind === kind);
    if (rows.length) parts.push(`## ${title}\n\n${about}\n\n${rows.map((e) => e.lines.join('\n')).join('\n')}\n`);
  }
  return parts.join('\n');
}

// Where the index of a store's project is: in its own folder of the data folder, never in the repo.
/** @param {Store} store */
export const indexFile = (store) => path.join(store.dir, 'INDEX.md');

// Bring the file up to date. 'new': it was made just now; 'changed'; 'gone': its last rule ended; null:
// left as it is. Never throws: a rule is kept whether or not it could be listed.
/** @param {Store} store @param {import('./host.js').Host} host @returns {'new'|'changed'|'gone'|null} */
export function syncListing(store, host) {
  try { return sync(store, host); } catch { return null; }
}
/** @param {Store} store @param {import('./host.js').Host} host */
function sync(store, host) {
  if (store.readOnly) return null;
  const file = indexFile(store);
  // A rule with what looks like a secret in it is left out, the rest is listed.
  const mine = toList(store, host).map((m) => ({ kind: m.meta.kind === 'decision' ? /** @type {Kind} */ ('convention') : m.meta.kind, lines: entryLines(m, store.delivery).map((l) => redact(l, { envValues: store.envValues }).text) }))
    .filter((e) => !findSecrets(e.lines.join('\n'), { envValues: store.envValues }).length);
  const sig = shortHash(JSON.stringify(mine.map((e) => e.lines)), 16);
  const last = store.getState('listed', /** @type {Record<string, string>} */ ({}));
  if (last.index === sig) return null;
  const done = () => { store.updateState('listed', (cur) => { cur.index = sig; }, /** @type {Record<string, string>} */ ({})); };
  const had = !!last.index;
  if (!mine.length) { removeFile(file); done(); return had ? 'gone' : null; }
  try { store.safeWrite(file, render(mine, host.words.agent, path.basename(store.project.root || '') || 'this repo', store.delivery)); } catch (e) { if (e instanceof SecretError) return null; throw e; }
  done();
  return had ? 'changed' : 'new';
}
