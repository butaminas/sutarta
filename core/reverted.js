// @ts-check
// Lines the agent wrote that a person took out or rewrote after the session: often there is a rule
// behind that which nobody said. At the next session start the agent asks about it, once.
//
// Kept (state 'written'): per file, hashes of the lines the agent wrote and that were still there when
// its turn ended, and the commit and branch at that time. Never a line's text. What the agent itself
// takes out again, in any session, is dropped from the list when that turn ends. What is gone at a
// session start was taken out in between; git says in which commit, and by whom.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { shortHash } from './store.js';
import { addedLines } from './lines.js';

/** @import { Store } from './store.js' */
/** @import { Host, ToolCall } from './host.js' */

const MAX_FILES = 60, MAX_LINES = 400, MAX_BYTES = 512 * 1024, DAYS = 30, SHOWN = 3;
/** n: how many lines there were at first; h: the ones still there; at, b: the commit and branch then; m: the file's mtime; t: when. @typedef {{ h: string[], n: number, at: string, b: string|null, m: number, t: number }} WrittenFile */
/** @typedef {{ files?: Record<string, WrittenFile> }} Written */

// What a formatter changes (spaces, quotes, commas, semicolons) is not a change here. A line with
// next to nothing on it ("}", "else {") says nothing.
/** @param {string} l */
const bare = (l) => l.replace(/[\s'"`;,]/g, '');
/** @param {string[]} lines */
const hashes = (lines) => [...new Set(lines.map(bare).filter((l) => l.length >= 8 && /\w{3}/.test(l)).map((l) => shortHash(l, 10)))];
/** @param {string} file */
function linesOf(file) {
  try { return fs.statSync(file).size > MAX_BYTES ? null : hashes(fs.readFileSync(file, 'utf8').split('\n')); } catch { return []; }
}

// Before a write goes through: what it adds, as hashes, in the session's scratch.
/** @param {Store} store @param {string|null} sid @param {string|null} rel @param {ToolCall} call */
export function noteWritten(store, sid, rel, call) {
  if (!sid || !rel || store.readOnly || !store.project.git) return;
  const add = hashes(call.edit ? addedLines(call.edit.before, call.edit.after) : String(call.text || '').split('\n'));
  if (!add.length) return;
  store.updateSession(sid, (cur) => {
    const l = cur.lines || (cur.lines = {});
    if (!l[rel] && Object.keys(l).length >= MAX_FILES) return;
    l[rel] = [...new Set([...(l[rel] || []), ...add])].slice(0, MAX_LINES);
  });
}

// The turn ends: what of it is in the files now is the agent's. A file that changed since it was last
// looked at is looked at again.
/** @param {Store} store @param {string|null} sid */
export function settleWritten(store, sid) {
  if (!sid || store.readOnly || !store.project.git) return;
  const add = store.getSession(sid).lines || {};
  const kept = store.getState('written', /** @type {Written} */ ({})).files || {};
  const root = store.project.root;
  const mtime = (/** @type {string} */ f) => { try { return fs.statSync(path.join(root, f)).mtimeMs; } catch { return 0; } };
  const touched = [...new Set([...Object.keys(add), ...Object.keys(kept).filter((f) => kept[f].m !== mtime(f))])];
  if (!touched.length) return;
  const at = (git(root, ['rev-parse', '--verify', '-q', 'HEAD']) || '').slice(0, 12);
  const b = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  store.updateState('written', (cur) => {
    const files = cur.files || (cur.files = {});
    for (const f of touched) {
      const was = files[f];
      // On another branch the file is another file: nothing is concluded from it.
      if (was && !add[f] && was.b !== b) continue;
      const now = linesOf(path.join(root, f));
      const have = new Set(now || []);
      const h = [...new Set([...(was ? was.h : []), ...(add[f] || [])])].filter((x) => have.has(x)).slice(-MAX_LINES);
      if (!h.length) { delete files[f]; continue; }
      files[f] = { h, n: h.length, at, b, m: mtime(f), t: Date.now() };
    }
    const order = Object.keys(files).sort((x, y) => files[y].t - files[x].t);
    for (const f of order.slice(MAX_FILES)) delete files[f];
  }, /** @type {Written} */ ({}));
  if (Object.keys(add).length) store.updateSession(sid, (cur) => { delete cur.lines; });
}

// The lines a diff takes out and puts in, per commit (log) or at once (diff).
/** @param {string} text */
function sides(text) {
  /** @type {string[]} */
  const out = [], inn = [];
  for (const l of text.split('\n')) {
    if (/^-(?!--)/.test(l)) out.push(l.slice(1)); else if (/^\+(?!\+\+)/.test(l)) inn.push(l.slice(1));
  }
  return { out: new Set(hashes(out)), in: new Set(hashes(inn)) };
}

/** @typedef {{ file: string, gone: number, of: number, commits: { id: string, by: string }[], loose: boolean }} Reverted */
// What people took out since: the files, newest first. Looking is the asking: what is returned here is
// not returned again.
/** @param {Store} store @param {Host} host @returns {Reverted[]} */
export function takenOut(store, host) {
  if (store.readOnly || !store.project.git) return [];
  const root = store.project.root;
  const files = store.getState('written', /** @type {Written} */ ({})).files || {};
  const names = Object.keys(files);
  if (!names.length) return [];
  const on = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  /** @type {Reverted[]} */
  const found = [];
  /** @type {Record<string, string[]|null>} */
  const left = {}; // null: forget the file
  /** @type {Map<string, Set<string>>} */
  const moved = new Map(); // by commit: every line put in anywhere since then
  for (const f of names.sort((x, y) => files[y].t - files[x].t)) {
    const w = files[f];
    if (Date.now() - w.t > DAYS * 864e5) { left[f] = null; continue; }
    let m = 0;
    try { m = fs.statSync(path.join(root, f)).mtimeMs; } catch { /* deleted or renamed */ }
    if (m === w.m) continue;
    const now = linesOf(path.join(root, f));
    if (!now) continue;
    const have = new Set(now);
    let gone = w.h.filter((x) => !have.has(x));
    if (!gone.length) continue;
    const ahead = !!w.at && git(root, ['merge-base', '--is-ancestor', w.at, 'HEAD']) !== null;
    // Another branch is checked out, without that work yet: nothing was taken out.
    if (w.b !== on && (!ahead || (w.b && git(root, ['rev-parse', '--verify', '-q', `refs/heads/${w.b}`]) && git(root, ['merge-base', '--is-ancestor', `refs/heads/${w.b}`, 'HEAD']) === null))) continue;
    if (!moved.has(w.at)) {
      const all = sides(git(root, ['diff', '-U0', '--no-color', '--no-ext-diff', w.at || 'HEAD'], { timeout: 5000 }) || '').in;
      for (const u of (git(root, ['ls-files', '--others', '--exclude-standard', '-z']) || '').split('\0').filter(Boolean).slice(0, 50)) for (const h of linesOf(path.join(root, u)) || []) all.add(h);
      moved.set(w.at, all);
    }
    gone = gone.filter((x) => !(moved.get(w.at) || new Set()).has(x));
    // Which commits took them out, and whose they are. The agent's own (said so in the message: another
    // session, a teammate's agent) don't count.
    /** @type {Reverted['commits']} */
    const commits = [];
    const open = new Set(gone);
    if (ahead) {
      const log = git(root, ['log', '-n', '50', '-p', '-U0', '--no-color', '--no-ext-diff', '--format=%x1e%h%x1f%an%x1f%B%x1f', `${w.at}..HEAD`, '--', f], { timeout: 5000 }) || '';
      for (const c of log.split('\x1e').slice(1)) {
        const [id, by, message, diff = ''] = c.split('\x1f');
        const cut = sides(diff).out;
        const hit = gone.filter((x) => cut.has(x));
        if (!hit.length) continue;
        for (const x of hit) open.delete(x);
        if (host.agentCommit && host.agentCommit.test(message)) gone = gone.filter((x) => !cut.has(x));
        else commits.push({ id, by });
      }
    }
    left[f] = w.h.filter((x) => have.has(x));
    // A small touch on many lines is everyday work, not a "no".
    if (!gone.length || (gone.length < 8 && gone.length / w.n < 1 / 3)) continue;
    found.push({ file: f, gone: gone.length, of: w.n, commits: commits.slice(0, 3), loose: gone.some((x) => open.has(x)) });
  }
  if (Object.keys(left).length) {
    store.updateState('written', (cur) => {
      const all = cur.files || {};
      for (const [f, h] of Object.entries(left)) { if (!h || !h.length) delete all[f]; else if (all[f]) { all[f].h = h; try { all[f].m = fs.statSync(path.join(root, f)).mtimeMs; } catch { /* gone */ } } }
      cur.files = all;
    }, /** @type {Written} */ ({}));
  }
  return found;
}

/** @param {Reverted[]} found @param {Host} host */
export function takenOutLine(found, host) {
  if (!found.length) return '';
  const one = (/** @type {Reverted} */ r) => `${r.file} (${r.gone} of ${r.of} line${r.of > 1 ? 's' : ''}${r.commits.length ? `, commit${r.commits.length > 1 ? 's' : ''} ${r.commits.map((c) => `${c.id} by ${c.by}`).join(', ')}` : ''}${r.loose ? `${r.commits.length ? ' and' : ','} not in a commit` : ''})`;
  return `sutarta: since your last session here, a person took out or rewrote lines that you had written: ${found.slice(0, SHOWN).map(one).join('; ')}${found.length > SHOWN ? `; and ${found.length - SHOWN} more files` : ''}. See what they changed (git show <commit> -- <file>, or git diff and the file itself). Then ask the person once, in one or two lines at the end of your first reply, whether a rule is behind it, naming what changed. If they say yes, record it with the ${host.words.remember}, with the reason they give. If not, or if they don't answer, leave it: don't guess a rule, don't ask again, and don't put the lines back.`;
}
