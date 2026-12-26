// @ts-check
// The rules the plugin keeps itself, because a line in an instruction file can't express them:
//   hold    hands off some paths until a condition is met (a branch merged, a day over)
//   moment  run a command before another one ("lint before every commit")
//   task    a rule for one kind of task ("every hotfix gets a changelog line")
// This module decides when one applies and when one has ended. hook.js acts on it.
import fs from 'node:fs';
import path from 'node:path';
import { git } from './git.js';
import { createHash } from 'node:crypto';
import { butClasses, matches, reaches, readings, globToRegExp, expandBraces } from './glob.js';
import { rel } from './lines.js';
import { asSpelled, foldsCase, realPath, spellingAt } from './disk.js';
import { commands, expand, isShell, normalise, scriptName, words } from './shell.js';
import { localDate } from './render.js';
import { STOP } from './text.js';
import { chainOf, gitDirs, realish } from './repos.js';
import { patched, writtenBy } from './writes.js';

/** @import { Command, Memory, Meta } from './types.js' */
/** The last answer for a rule's branch, by the memory's id: a hash of the tips, why it is over, the last tip, and whether git here has had the branch. @typedef {Record<string, { k: string, r: string|null, t: string, seen?: boolean }>} BranchCache */

// --- conditions ---------------------------------------------------------------------------------


// Every branch name git knows here, local or on a remote, with the ref to read it from (local first).
/** @param {string} root */
function branchRefs(root) {
  const out = git(root, ['for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes']);
  /** @type {Map<string, string>} */
  const map = new Map();
  for (const r of (out || '').split('\n').filter(Boolean)) {
    if (r.endsWith('/HEAD')) continue;
    const local = r.startsWith('refs/heads/');
    const name = local ? r.slice(11) : r.replace(/^refs\/remotes\/[^/]+\//, '');
    if (local || !map.has(name)) map.set(name, r);
  }
  return map;
}

// The branch work lands in: origin's default, else main/master/trunk/develop, else the current one.
/** @param {string} root @param {Map<string, string>} names */
function defaultBranch(root, names) {
  const h = git(root, ['symbolic-ref', '--short', '-q', 'refs/remotes/origin/HEAD']);
  if (h && names.has(h.replace(/^origin\//, ''))) return h.replace(/^origin\//, '');
  for (const b of ['main', 'master', 'trunk', 'develop']) if (names.has(b)) return b;
  const cur = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return cur && cur !== 'HEAD' ? cur : null;
}

/** @param {string} x @param {number} n */
const shortHash = (x, n) => createHash('sha256').update(String(x)).digest('hex').slice(0, n);
/** @param {string} root @param {string} a @param {string} b */
const isAncestor = (root, a, b) => git(root, ['merge-base', '--is-ancestor', a, b]) !== null;
/** @param {string} x */
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** @param {string} d */
export const validDay = (d) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false; const x = new Date(d + 'T12:00:00'); return !Number.isNaN(x.getTime()) && localDate(x) === d; };

/** When a rule ends. @typedef {Pick<Partial<Meta>, 'branch'|'into'|'branch_tip'|'base'|'ahead'|'tag'|'last_day'>} End */
// What ends a rule, as the agent gives it: its last day (YYYY-MM-DD), a branch (once it is merged into the
// default one, or "<branch> into <other>"), "tag <name>" (once git has it; it needn't yet), or a day and one of these with
// a comma. null: one of them is no real day, no branch here or no name for a tag, or there are two of a sort.
/** @param {string} ends @param {{ root: string }} at @returns {End|null} */
export function endsOn(ends, { root }) {
  /** @type {End} */
  const out = {};
  const names = branchRefs(root), parts = ends.split(',').map((x) => x.trim());
  if (parts.filter(validDay).length > 1 || parts.filter((x) => !validDay(x)).length > 1) return null; // two days: only one would count
  const tipOf = (/** @type {string|null} */ b) => { const ref = b && names.get(b); return ref ? git(root, ['rev-parse', '--verify', '-q', ref]) : null; };
  for (const part of parts) {
    if (validDay(part)) { out.last_day = part; continue; }
    // No branch has a space in its name. The tag's may come in quotes, or in full.
    const tag = /^tag\s+(\S+)$/i.exec(part)?.[1].replace(/^(['"`])(.*)\1$/, '$2').replace(/^refs\/tags\//, '');
    if (tag) {
      if (newestTags(root) === null || git(root, ['check-ref-format', `refs/tags/${tag}`]) === null) return null;
      out.tag = tag;
      continue;
    }
    const [branch, into = defaultBranch(root, names)] = part.split(/\s+into\s+/);
    const tip = tipOf(branch), intoTip = into !== branch ? tipOf(into) : null;
    if (!tip || !intoTip) return null;
    Object.assign(out, { branch, into, branch_tip: tip.slice(0, 12), base: (git(root, ['merge-base', tip, intoTip]) || '').slice(0, 12) || undefined, ahead: !isAncestor(root, tip, intoTip) });
  }
  return out;
}

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const nth = (/** @type {string[]} */ names, /** @type {string} */ w) => (w.length < 3 ? -1 : names.findIndex((n) => n === w || (n.startsWith(w) && w.length <= 4)));
/**
 * The last day that words name exactly ("just for today", "until Friday", "the end of the week", "31 December"), counted
 * from the day they were said; null: they name none. or: the later day they may mean as well ("until Friday", said on a
 * Friday). fits: may this day be meant by them? ("until Friday" may leave Friday out.)
 * @param {string|undefined} words @param {string} [said] @returns {{ day: string, or?: string, fits: (day: string) => boolean }|null}
 */
export function dayNamed(words, said = localDate(new Date())) {
  const from = (/** @type {string} */ day, /** @type {number} */ n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return localDate(d); };
  let w = String(words || '').toLowerCase().replace(/['"`‘’“”]/g, '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
  w = w.replace(/^(?:just |only )?(?:(?:for|until|till|through) )?/, '');
  const before = /^before /.test(w);
  if (before) w = w.slice(7);
  const rest = w.replace(/^(?:the )?(?:end|rest) of (?:the )?/, ''), whole = rest !== w;
  if (before && whole) return null;
  w = rest.replace(/ (?:ends|is over)$/, '');
  /** @param {string} day @param {string} [or] */
  const on = (day, or) => {
    const days = [day, ...(or ? [or] : [])].map((d) => (before ? from(d, -1) : d));
    return { day: days[0], ...(or ? { or: days[1] } : {}), fits: (/** @type {string} */ d) => days.some((x) => d === x || (!before && x > said && d === from(x, -1))) };
  };
  if (/^(?:today|tonight)$/.test(w) || (whole && w === 'day')) return before ? null : on(said);
  if (w === 'tomorrow') return on(from(said, 1));
  const now = new Date(`${said}T12:00:00`).getDay();
  if (w === 'this week' || (whole && w === 'week')) { const day = from(said, (7 - now) % 7); return before ? null : { day, fits: (d) => d >= said && d <= day }; }
  const week = /^(this |next )?([a-z]+)$/.exec(w), on7 = week ? nth(DAYS, week[2]) : -1;
  if (week && on7 >= 0) {
    const n = (on7 - now + 7) % 7;
    if (!n) return before || week[1] === 'next ' ? on(from(said, 7)) : on(said, from(said, 7));
    return week[1] === 'next ' ? on(from(said, n), from(said, n + 7)) : on(from(said, n));
  }
  let weekday = -1;
  w = w.replace(/^([a-z]+),? (?=.*\d)/, (all, d) => ((weekday = nth(DAYS, d)) >= 0 ? '' : all));
  // "Friday 31 December" where that is a Thursday: the date, or the Friday next to it.
  const dated = (/** @type {string} */ day) => {
    const off = weekday < 0 ? 0 : ((weekday - new Date(`${day}T12:00:00`).getDay() + 10) % 7) - 3, near = from(day, off);
    if (!off) return on(day);
    const [a, b] = [day, near < said ? from(near, 7) : near].sort();
    return on(a, b);
  };
  if (validDay(w)) return dated(w);
  const m = /^(?:the )?(\d{1,2})(?:st|nd|rd|th)?(?: of)? ([a-z]+)(?:,? (\d{4}))?$/.exec(w), us = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/.exec(w);
  const [d, month, year] = m ? [m[1], nth(MONTHS, m[2]), m[3]] : us ? [us[2], nth(MONTHS, us[1]), us[3]] : ['', -1, ''];
  if (month < 0) return null;
  const day = (/** @type {string|number} */ y) => `${y}-${String(month + 1).padStart(2, '0')}-${d.padStart(2, '0')}`, y = Number(said.slice(0, 4));
  const found = year ? day(year) : day(y) >= said ? day(y) : day(y + 1);
  return validDay(found) ? dated(found) : null;
}
// What ends a rule: --ends where it is given, else what --until names by itself, a branch or a day. Of two days it may
// mean, the later. {}: nothing sutarta checks (--ends none); null: neither can be read.
/** @param {{ until: string, ends?: string, said?: string }} given @param {{ root: string }} at @returns {End|null} */
export function endGiven({ until, ends, said }, at) {
  if (/^none$/i.test(ends || '')) return {};
  const end = endsOn(ends ?? until, at), named = end || ends !== undefined ? null : dayNamed(until, said);
  return named ? { last_day: named.or || named.day } : end;
}

/** The newest tags here, or null without a git repo. @param {string} root */
export const newestTags = (root) => git(root, ['for-each-ref', '--sort=-creatordate', '--count=3', '--format=%(refname)', 'refs/tags'])?.split('\n').filter(Boolean).map((r) => r.slice(10)) ?? null;
// By the name git gives back: a pattern also finds v1/x for v1, and a file name V1 for v1 where case doesn't count.
/** @param {string} root @param {string} tag */
const hasTag = (root, tag) => (git(root, ['for-each-ref', '--format=%(refname)', `refs/tags/${tag}`]) || '').split('\n').includes(`refs/tags/${tag}`);
/** Does something in git end it, which only the repo it is in can see? @param {Partial<Meta>} meta */
export const endsInGit = (meta) => !!(meta.branch || meta.tag);

// git's icase would read [A-Z] in either case too, so a glob with one spells its other letters both ways instead.
/** @param {string[]} globs @param {string} root */
const pathspecs = (globs, root) => {
  const icase = foldsCase(spellingAt(root));
  return (globs || []).flatMap(expandBraces).flatMap(readings)
    // git takes a pattern for the folder it names only, not for what is in it.
    .flatMap((g) => (g.includes('[') && !/[*?]$/.test(g) ? [g, `${g.replace(/\/$/, '')}/**`] : [g])).map((g) => {
    if (icase && g.includes('[')) return `:(glob)${butClasses(g, (x) => x.replace(/[a-z]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`))}`;
    const how = [/[*?[]/.test(g) ? 'glob' : '', icase ? 'icase' : ''].filter(Boolean).join();
    return how ? `:(${how})${g}` : g;
  });
};

// A branch that had nothing of its own and then only took `into` in (git merge main: a fast-forward)
// looks merged, but nothing was done on it yet. Its log tells, where this checkout has one.
/** @param {string} root @param {string} branch @param {string} into @param {string} tip */
function onlyCaughtUp(root, branch, into, tip) {
  const main = git(root, ['rev-list', '--first-parent', '-n', '2000', into]);
  if (!main || !main.split('\n').some((c) => c.startsWith(tip))) return false; // merged with a commit of its own
  const log = git(root, ['reflog', 'show', '--format=%gs', `refs/heads/${branch}`, '--']);
  return !!log && !log.split('\n').some((l) => /^(?:commit|cherry-pick|rebase|am\b)|Merge made/.test(l));
}

// Merged into `into` (one of its refs): the tip is in it; or every commit of the branch has an
// equal one there (a rebase merge); or the branch changed the held paths and `into` now has them
// exactly as the branch does (a squash merge).
/** @param {string} root @param {BranchEnd} meta @param {string} tip @param {string} into */
function landed(root, meta, tip, into) {
  if (isAncestor(root, tip, into) && (meta.ahead !== false || (!tip.startsWith(meta.branch_tip || '') && !onlyCaughtUp(root, meta.branch, into, tip)))) return true;
  const cherry = git(root, ['cherry', into, tip]);
  if (cherry && cherry.split('\n').every((l) => l.startsWith('-'))) return true;
  // Squash: `into` has every file the branch changed (since where it forked, now) exactly as the branch
  // has it, and the change touched the held paths or at least `into` moved. A branch that only took
  // main in (git merge main) changed nothing of its own since the live merge-base.
  const mb = git(root, ['merge-base', into, tip]);
  if (!mb) return false;
  const files = (git(root, ['diff', '--name-only', mb, tip]) || '').split('\n').filter(Boolean);
  if (!files.length || files.length > 500) return false;
  return git(root, ['diff', '--quiet', into, tip, '--', ...files.map((f) => `:(literal)${f}`)]) !== null;
}

/** A hold's branch end. @typedef {Partial<Meta> & { branch: string }} BranchEnd */
/** @param {BranchEnd} meta @param {string} root @param {BranchCache|null} cache @returns {string|null} */
function branchMerged(meta, root, cache) {
  if (!meta.into) { // recorded before `into` was kept: compare with HEAD, never while on the branch itself
    const head = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
    if (head === meta.branch) return null;
  }
  const into = meta.into || 'HEAD';
  const list = git(root, ['for-each-ref', '--format=%(refname) %(objectname)', `refs/heads/${meta.branch}`, `refs/remotes/*/${meta.branch}`, ...(meta.into ? [`refs/heads/${into}`, `refs/remotes/*/${into}`] : [])]);
  const rows = (list || '').split('\n').filter(Boolean).map((l) => l.split(' '));
  const isOf = (/** @type {string} */ r, /** @type {string} */ n) => r === `refs/heads/${n}` || new RegExp(`^refs/remotes/[^/]+/${esc(n)}$`).test(r);
  const tips = rows.filter(([r]) => isOf(r, meta.branch)).map(([, o]) => o);
  const intos = meta.into ? rows.filter(([r]) => isOf(r, into)).map(([, o]) => o) : [git(root, ['rev-parse', 'HEAD']) || ''].filter(Boolean);
  if (!intos.length) return null;
  const key = shortHash(`${tips.join(',')}>${intos.join(',')}`, 16); // hashed: raw SHAs look like tokens to the secret filter
  const last = cache && meta.id ? cache[meta.id] : null;
  if (last && tips.length) last.seen = true; // also in an entry from before this was kept
  if (last && last.k === key) return last.r;
  let r = null;
  // The last tip seen (12 characters: a full SHA reads as a token to the secret filter), so a branch
  // that moved and was then deleted is judged by what it held last.
  const tip = tips[0] || (last && last.t) || meta.branch_tip;
  if (tip && intos.some((i) => landed(root, meta, tip, i))) r = `the branch ${meta.branch} was merged${tips.length ? '' : ' (and deleted)'}`;
  if (cache && meta.id) cache[meta.id] = { k: key, r, t: String(tip).slice(0, 12), ...(tips.length || last?.seen ? { seen: true } : {}) };
  return r;
}

// Why a kept rule no longer applies, or null while it still does. `cache` (optional) keeps the last
// answer per hold for the same branch tips, so an unchanged repo costs one git call.
/** @param {Partial<Meta>} meta @param {{ root: string, now?: Date, cache?: BranchCache|null }} opts */
export function conditionMet(meta, { root, now = new Date(), cache = null }) {
  if (dayOver(meta, now)) return `the day it was for (${meta.last_day}) is over`;
  if (meta.tag && hasTag(root, meta.tag)) return `the tag ${meta.tag} is there`;
  if (meta.branch) return branchMerged({ ...meta, branch: meta.branch }, root, cache);
  return null;
}
/** Its last day has passed: the part of an end that every repo can tell. @param {Partial<Meta>} meta @param {Date} [now] */
export const dayOver = (meta, now = new Date()) => !!meta.last_day && localDate(now) > meta.last_day;

// The same for a rule of any kind as a repo reads it (home: this repo's name in its shared space). A branch or a
// tag lives in one repo (ends_in): elsewhere only the day counts, and the rule ends there once that repo sees it.
/** @param {Memory} m @param {{ root: string, home?: string, now?: Date, cache?: BranchCache|null }} at */
export function over(m, { root, home = '', ...at }) {
  return conditionMet(elsewhere(m, home) ? { ...m.meta, branch: null, tag: null } : m.meta, { root, ...at });
}
/** @param {Memory} m @param {string} home */
const elsewhere = (m, home) => endsInGit(m.meta) && !!m.meta.ends_in && !(m.room ? m.room.names : [home]).includes(m.meta.ends_in);
/** Is the branch that ends it gone from this repo, which was seen to have it? A clone that never fetched it can't tell. For a rule that isn't over: then nothing ends it. @param {Memory} m @param {{ root: string, home?: string, cache: BranchCache }} at */
export function branchGone(m, { root, home = '', cache }) {
  const { branch, into } = m.meta;
  if (!branch || !into || !cache[m.meta.id]?.seen || elsewhere(m, home)) return false;
  const names = branchRefs(root);
  return names.has(into) && !names.has(branch);
}

// --- holds ----------------------------------------------------------------------------------------

/** @param {Memory[]} holds @param {string|null} relPath @param {string} root */
export function holdFor(holds, relPath, root) {
  if (!relPath) return null;
  return holds.find((h) => (h.meta.paths || []).some((g) => matches(g, relPath, root))) || null;
}

const READERS = new Set(['cat', 'less', 'more', 'head', 'tail', 'grep', 'rg', 'ag', 'ls', 'wc', 'diff', 'file', 'stat', 'bat', 'jq', 'tree', 'echo', 'printf', 'test', '[']);
const PM = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const LOCKS = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb'];
const EDITORS = new Set(['ed', 'ex', 'vi', 'vim', 'nvim', 'nano', 'emacs', 'pico', 'micro']);
// What an inline script does that writes a file (node -e, python -c, a heredoc fed to python).
const WRITES_CODE = /\b(?:write\w*|append(?:File)\w*|unlink\w*|rmSync|rmdir\w*|rename\w*|copyFile\w*|truncate\w*|rmtree)\s*\(|\b(?:os|shutil)\.(?:replace|move|remove|rename|copy\w*)\s*\(|\.(?:unlink|rename|rmdir|touch|write_text|write_bytes)\s*\(|\bopen\s*\([^)]*,\s*['"][wax+]|\.write_(?:text|bytes)\b/;

/** @param {string} root @param {string} cwd @param {string} p */
const toRel = (root, cwd, p) => rel(root, p.replace(/^~(?=\/)/, process.env.HOME || '~'), cwd);

const GLOB = /[*?[{]/;
/** @param {string} p */
const isFolder = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
// A shell glob in an argument, expanded on disk (as the shell would), relative to the root.
// read.all turns false when there may be more: past the most it lists, behind a link to a folder, deeper than it looks, or in a folder that ** matches.
// read.made: what the line has written before, which isn't on disk yet; read.lost: what it has removed.
/** @param {string} root @param {string} here @param {string} p @param {{ most: number, all: boolean, made?: Iterable<string>, lost?: Removed }} [read] @returns {string[]} */
function expandGlob(root, here, p, read = { most: 2000, all: true }) {
  // The folder before the first wildcard, wherever and however it is written; the shell matches the rest by name.
  const top = p.split(/[*?[{]/)[0].replace(/[^/]*$/, ''), from = toRel(root, here, top || '.');
  if (from === null) return [];
  const rest = path.posix.normalize(p.slice(top.length)), parts = rest.split('/'), deep = rest.includes('**') ? Infinity : parts.length - 1;
  /** @type {RegExp} */
  let re;
  /** @type {RegExp[]} */
  let each = [];
  try { re = globToRegExp(rest); if (deep !== Infinity && !rest.includes('{')) each = parts.map((x) => globToRegExp(x)); } catch { return []; }
  /** @type {Set<string>} */
  const out = new Set();
  const walk = (/** @type {string} */ dir, /** @type {number} */ depth) => {
    let entries;
    try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name === '.git' || e.name === 'node_modules') continue;
      if (out.size >= read.most) { read.all = false; return; }
      const r = dir ? `${dir}/${e.name}` : e.name;
      if (read.lost?.has(path.join(root, r))) continue;
      if (re.test(from ? r.slice(from.length + 1) : r)) { out.add(r); if (deep === Infinity && e.isDirectory()) read.all = false; }
      else if (e.isDirectory() && depth < 6) walk(r, depth + 1);
      else if (depth < deep && (!each[depth] || each[depth].test(e.name)) && (e.isDirectory() || (e.isSymbolicLink() && isFolder(path.join(root, r))))) read.all = false;
    }
  };
  walk(from, 0);
  for (const n of putIn(from, read.made, read.lost)) {
    if (!SOMETHING.test(n)) { if (re.test(n)) out.add(path.posix.join(from, n)); } else if (n === '*' || deep) read.all = false;
  }
  return [...out];
}
// What the line removed, each path with its turn: what is written there later is there again.
class Removed {
  constructor(/** @type {string} */ root, /** @type {Map<string, number>} */ turns) { this.root = root; this.turns = turns; this.gone = /** @type {Map<string, number>} */ (new Map()); }
  // Was it, or a folder it is in, removed after that turn?
  has(/** @type {string} */ p, turn = 0) {
    for (let up = ''; this.gone.size && p !== up; up = p, p = path.dirname(p)) if ((this.gone.get(p) || 0) > turn) return true;
    return false;
  }
  /** Something the line wrote. @param {string} x */
  undid(x) { return this.has(path.join(this.root, x), this.turns.get(x) ?? Infinity); }
}
// What the line put in a folder before, by its path in it. '*', 'sub/*': something, the line doesn't say what.
const SOMETHING = /(?:^|\/)\*$/;
/** @param {string} dir @param {Iterable<string>} [made] @param {Removed} [lost] @returns {string[]} */
function putIn(dir, made = [], lost) {
  const names = [];
  if (!dir.startsWith('..')) for (const x of made) {
    const at = x === '.' ? '' : x.replace(SOMETHING, '');
    const over = !at || at === dir || dir.startsWith(`${at}/`);
    if ((over || !dir || x.startsWith(`${dir}/`)) && !lost?.undid(x)) names.push(over ? '*' : dir ? x.slice(dir.length + 1) : x);
  }
  return names;
}

// Redirect targets, read quote-aware: > "file", >> 'file', >| file, &> file (not 2>&1, not '>' in quotes).
/** @param {string} text */
function redirects(text) {
  const out = [];
  const s = String(text);
  /** @type {string|null} */
  let quote = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = null; else if (c === '\\' && quote === '"') i++; continue; }
    if (c === "'" || c === '"') { quote = c; continue; }
    if (c === '\\') { i++; continue; }
    if (c !== '>') continue;
    if (s[i - 1] === '<' || s[i - 1] === '-') continue; // <> and -> are not output redirects
    let j = i + 1;
    if (s[j] === '>') j++;
    if (s[j] === '|') j++;
    if (s[j] === '&') { i = j; continue; } // >&2
    while (s[j] === ' ' || s[j] === '\t') j++;
    const w = words(s.slice(j).match(/^(?:'[^']*'|"(?:\\.|[^"\\])*"|[^\s<>|&;])+/)?.[0] || '')[0];
    if (w) out.push(w);
    i = j;
  }
  return out;
}

// The files a patch changes, from its +++/--- lines; '.' when it can't be read.
/** @param {string} file */
function patchFilesAt(file) {
  let text;
  try { text = fs.readFileSync(file, 'utf8'); } catch { return ['.']; }
  const out = new Set();
  for (const m of text.matchAll(/^(?:\+\+\+|---) (?:[ab]\/)?(\S+)/gm)) if (m[1] !== '/dev/null') out.add(m[1]);
  return out.size ? [...out] : ['.'];
}

// Heredoc bodies taken out of a command line (so their lines aren't read as commands), returned apart.
/** @param {string} line */
export function heredocs(line) {
  /** @type {string[]} */
  const bodies = [];
  // Several on one line (cat <<A <<B) follow each other: each round takes the first left on its line, and marks it.
  let text = String(line), more = true;
  for (let i = 0; more && i < 8; i++) {
    more = false;
    text = text.replace(/<(<-?\s*(['"]?)([A-Za-z_]\w*)\2[^\n]*)\n([\s\S]*?)\n[ \t]*\3[ \t]*(?=\n|$)/g, (m, head, q, tag, body) => { bodies.push(body); more ||= head.includes('<<'); return `<\0${head}`; });
  }
  return { text: text.replaceAll('<\0', '<'), bodies };
}

/** @param {string} code */
const literals = (code) => [...String(code).matchAll(/(['"`])([^'"`\n\s]{1,200})\1/g)].map((m) => m[2]).filter((x) => /[/.]/.test(x) && !/^\.+$/.test(x) && !/^[a-z]+:\/\//i.test(x));
/** @param {string[]} args @param {string[]} names */
const optValue = (args, names) => { const i = args.findIndex((x) => names.includes(x)); return i >= 0 ? args[i + 1] : null; };

// What a whole-tree git discard writes: only paths with uncommitted changes (DISCARD_ALL: ignored
// files too, as `git clean -x` removes them).
export const DISCARD = ':discard', DISCARD_ALL = ':discard-all';
// Programs that put files somewhere (writes.js). The others name what they change.
const PLACES = /^(?:cp|mv|ln|install|rsync|scp|ditto|dd|curl|wget|unzip|(?:bsd|g)?tar|python[\d.]*)$/;

// What is written through a link: the file it leads to, also when that isn't there yet.
/** @param {string} p */
function linked(p) {
  try { if (!fs.lstatSync(p).isSymbolicLink()) return p; } catch { return p; }
  for (let i = 0; i < 10; i++) {
    try { fs.statSync(p); break; } catch { /* not there, or a link to nothing yet */ }
    try { p = path.resolve(realish(path.dirname(p)), fs.readlinkSync(p)); } catch { break; }
  }
  return realish(p);
}
const REMOVES = new Set(['rm', 'rmdir', 'unlink', 'mv', 'ln', 'install', 'rsync', 'ditto']); // given a link, these change the link and not what it leads to
const MANY = 2000; // files read by name, for all the copies in one line
// The files in a folder, by their paths in it; null: it isn't one that can be read, or there are more than are left to read.
/** @param {string} dir @param {{ left: number }} budget @returns {string[]|null} */
function filesIn(dir, budget) {
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ at) => {
    for (const e of fs.readdirSync(path.join(dir, at), { withFileTypes: true })) {
      if (--budget.left < 0) throw new Error('too many');
      if (e.isDirectory()) walk(path.join(at, e.name)); else out.push(path.join(at, e.name));
    }
  };
  try { if (budget.left > 0) { walk(''); return out; } } catch { /* below */ }
  return null;
}
// A linked worktree: removing or moving one whole changes none of the files a rule is about.
/** @param {string} dir */
const isWorktree = (dir) => { const d = gitDirs(dir); return !!d && d.gitdir !== d.common; };
// Is this ln the other half of a check that there is nothing at its target: [ -L x ] || ln -s y x, if [ ! -e x ]; then ln -s y x?
/** @param {Command} c @param {Command|undefined} before @param {string|undefined} to */
const onlyIfNone = (c, before, to) => !!before && !!to && /^(?:test|\[\[?)$/.test(before.argv[0] || '') && before.argv.includes(to) && /(?:^|\s)!\s/.test(before.text) !== (c.op === '||');

// Commands that bring no removed file back but by a name bashWrites sees. After any other (a build, git checkout) it may be there again.
const PLAIN = /^(?:rm|rmdir|unlink|mkdir|touch|tee|cp|mv|ln|install|rsync|ditto|cd|chmod|true|:|\[\[)$/;
// A line where a command that runs doesn't show that those before it did: ||, if, for, a function, ! and &.
const BRANCHES = /\|\||\(\s*\)|(?:^|[^&>])&(?![&>])|(?:^|[;&|({\n])\s*(?:!|if|for|while|until|case|select|function)\s/;

// The project paths a shell command would change (best effort; reads are never counted). '.' means
// "anything": a whole-tree git discard, a stash. 'src/*': something in src, the line doesn't say what.
// alone: git run in a repo inside this one changes nothing here, and a folder's content not known counts less (writesIn).
/** @param {string} command @param {{ root: string, cwd?: string, alone?: boolean }} opts @returns {string[]} */
export function bashWrites(command, { root, cwd, alone = false }) {
  const out = new Set();
  let here = cwd || root;
  /** @type {Record<string, string[]>} */
  const vars = {};
  const patchFiles = (/** @type {string|null|undefined} */ f) => (f ? patchFilesAt(path.resolve(here, f)) : ['.']);
  const top = realish(root);
  /** @type {Map<string, string>} */
  const folders = new Map();
  const budget = { left: MANY };
  let names = 10 * MANY; // what the patterns in the line may stand for, counted apart: a big folder must not hide them
  // Taken away or replaced earlier in the line: a link that was there leads nowhere any more.
  /** @type {Set<string>} */
  const cut = new Set();
  const full = (/** @type {string} */ p) => path.resolve(here, p.replace(/^~(?=\/|$)/, process.env.HOME || '~'));
  const isCut = (/** @type {string} */ abs) => { for (let p = abs, up = ''; cut.size && p !== up; up = p, p = path.dirname(p)) if (cut.has(p)) return true; return false; };
  // What the line removed. sure: that certainly happened, as rm and all after it are joined by &&. maybe: it may have failed
  // or not have run (rm x; …), so it counts only for what can't be told anyway, the names in a folder copied under its own
  // name or by rsync, and a folder on hold as a whole stays refused.
  let turn = 0;
  /** @type {Map<string, number>} */
  const turns = new Map();
  const sure = new Removed(root, turns), maybe = new Removed(root, turns);
  // "build/*" in quotes is no pattern, and the shell's * leaves out .env.
  const pathsOf = (/** @type {Command} */ c, /** @type {string[]} */ list) => list.flatMap((p) => (!GLOB.test(p) ? [full(p)] : /["'\\{]|\*\*/.test(c.text) || twoWays(p) ? []
    : expandGlob(root, here, p, { most: MANY, all: true, made: out }).filter((r) => !/(?:^|\/)\./.test(r)).map((r) => path.join(root, r))));
  const lose = (/** @type {Command} */ c, /** @type {string[]} */ paths) => {
    turn++;
    for (const r of certain && c.text.replace(/^[\s({]+/, '').startsWith(c.argv[0]) ? [sure, maybe] : [maybe]) for (const p of paths) r.gone.set(p, turn);
  };
  const wholeTree = (/** @type {string} */ p) => isWorktree(full(p)) && realish(full(p)) === top;
  const take = (/** @type {string[]} */ list) => { for (const p of list) if (!twoWays(p)) for (const x of GLOB.test(p) ? expandGlob(root, here, p).map((r) => path.join(root, r)) : [full(p)]) cut.add(x); };
  // A path as it is written, and where it is when a link leads there. itself: the link is what changes, not what it leads to.
  const put = (/** @type {string} */ p, itself = false) => {
    const abs = full(p), dir = path.dirname(abs);
    const found = (/** @type {string} */ from, /** @type {string} */ to) => { const r = path.relative(from, to); if (r.startsWith('..') || path.isAbsolute(r)) return; const n = r.split(path.sep).join('/') || '.'; out.add(n); turns.set(n, ++turn); };
    found(root, abs);
    if (isCut(abs)) return;
    let real = folders.get(dir);
    if (!real) folders.set(dir, real = realish(dir));
    const at = path.join(real, path.basename(abs));
    found(top, itself && !p.endsWith('/') ? at : linked(at));
  };
  const add = (/** @type {string|null|undefined} */ p, itself = false) => {
    if (!p || p.startsWith('-')) return;
    if (!GLOB.test(p) || isName(p)) put(p, itself);
    if (GLOB.test(p)) for (const r of expandGlob(root, here, p)) put(path.join(root, r), itself);
  };
  // What a folder's content, or an archive's, becomes where it lands.
  const land = (/** @type {import('./writes.js').Written['lands'][0]} */ { from, to, fresh, all }, itself = false) => {
    if (toRel(root, here, to) === null) return;
    const names = from ? filesIn(full(from), budget) : null;
    const read = (/** @type {Removed} */ r) => (from ? [...(names || []).filter((n) => !r.has(path.join(full(from), n))), ...putIn(path.relative(root, full(from)), out, r)] : []);
    const certainly = read(sure), there = all ? certainly : read(maybe);
    for (const n of there.filter((x) => !SOMETHING.test(x))) if (!fresh || isCut(full(to)) || maybe.has(path.join(full(to), n)) || !fs.existsSync(path.join(full(to), n))) put(path.join(to, n), itself);
    if (there.length !== certainly.length) put(path.join(to, '*'), itself);
    if (!names || there.some((x) => SOMETHING.test(x))) put(isDir(to) && (!all || alone) ? path.join(to, '*') : to, itself);
  };
  // pages/[id].vue: quoted it is that file, and unquoted too when no other fits. Any other pattern only where a file is called so.
  const isName = (/** @type {string} */ p) => !/[*?{]/.test(p) || fs.existsSync(full(p));
  // Does it stand for other files too? Quotes are gone here, so which the shell took can't be told: what it writes counts both ways, what it takes away neither.
  const twoWays = (/** @type {string} */ p) => p.includes('[') && isName(p) && expandGlob(root, here, p).some((r) => path.join(root, r) !== full(p));
  const exists = (/** @type {string} */ p) => { if (GLOB.test(p)) return expandGlob(root, here, p).length > 0; try { fs.statSync(path.resolve(here, p)); return true; } catch { return false; } };
  const isDir = (/** @type {string} */ p, noLink = false) => { try { return !isCut(full(p)) && (noLink ? fs.lstatSync : fs.statSync)(full(p)).isDirectory(); } catch { return false; } };
  // What a command substitution runs writes too: $(…), `…` and <(…) are looked at on their own.
  let line = String(command);
  const SUB = /\$\(([^()]*)\)|`([^`]*)`|<\(([^()]*)\)/;
  for (let n = 0, m = SUB.exec(line); n < 8 && m; n++, m = SUB.exec(line)) {
    for (const r of bashWrites(m[1] ?? m[2] ?? m[3] ?? '', { root, cwd, alone })) out.add(r);
    line = `${line.slice(0, m.index)}"$SUB"${line.slice(m.index + m[0].length)}`;
  }
  const { text, bodies } = heredocs(line);
  const cs = commands(text), certain = !BRANCHES.test(text);
  // Scripts this line writes from a heredoc (cat > x.py <<E), by path: run later in the line, they are read as one fed to the
  // interpreter is. Only when it is sure which text belongs to which command.
  const docsOf = (/** @type {Command} */ c) => (c.text.match(/(?<!<)<<(?!<)/g) || []).length;
  /** @type {Map<string, string>} */
  const scripts = new Map();
  let docs = cs.reduce((n, c) => n + docsOf(c), 0) === bodies.length ? 0 : NaN;
  cs.forEach((c, ci) => {
    // for VAR in <words>; do … "$VAR" …: the loop variable stands for its words.
    if (c.argv[0] === 'for' && c.argv[2] === 'in') { vars[c.argv[1]] = c.argv.slice(3); return; }
    const a = c.argv.flatMap((x) => { const m = x.match(/^\$\{?(\w+)\}?$/); return m && vars[m[1]] ? vars[m[1]] : [x]; });
    // … | xargs <writer>: its files are what the commands before it in the pipe named.
    if (/^\s*xargs\b/.test(c.text) && c.op === '|') {
      for (let k = ci - 1; k >= 0; k--) {
        a.push(...cs[k].argv.slice(1).filter((x) => !x.startsWith('-') && exists(x)));
        if (cs[k].op !== '|') break;
      }
    }
    step(c, a, cs[ci - 1]);
  });
  return [...out];

  /** @param {Command} c @param {string[]} a @param {Command} [before] */
  function step(c, a, before) {
    const cmd = path.basename(a[0] || '');
    if (c.op !== '&&') sure.gone.clear();
    if ((c.op === '||' && cmd !== 'true') || !(PLAIN.test(cmd) || READERS.has(cmd)) || /[$`]|^\s*xargs\b|\s--(?:parents|relative)\b/.test(c.text) || (cmd === 'rsync' && a.some((x) => /^-\w*R/.test(x)))) { sure.gone.clear(); maybe.gone.clear(); }
    if ((cmd === 'cd' || cmd === 'pushd') && a[1] && a[1] !== '-') { here = path.resolve(here, a[1].replace(/^~(?=\/|$)/, process.env.HOME || '~')); return; }
    // Redirections, read from the text with quoted parts taken out (grep '>' is not a redirect).
    for (const t of redirects(c.text)) add(t);
    const args = a.slice(1), doc = docsOf(c) === 1 ? bodies[docs] : undefined;
    docs += docsOf(c);
    if (doc !== undefined && (cmd === 'cat' || cmd === 'tee')) for (const t of [...redirects(c.text), ...(cmd === 'tee' ? args.filter((x) => !/^[-<>]/.test(x)) : [])]) scripts.set(full(t), `${/>>|\s-a\b/.test(c.text) ? `${scripts.get(full(t)) || ''}\n` : ''}${doc}`);
    // Plain arguments: no options, no redirections and their targets (< in, > out, 2>&1).
    const given = args.filter((x, i) => x && !/^\d?[<>]|^&>/.test(x) && !/^\d?[<>]{1,2}[|&]?$|^&>>?$/.test(args[i - 1] || '')), files = given.filter((x) => !x.startsWith('-'));
    // Inline scripts and heredocs fed to an interpreter: the paths they name, when they write.
    const shell = /^(?:(?:ba|z|da|k)?sh|source|\.)$/.test(cmd), itself = scripts.get(full(a[0] || ''));
    const script = itself ?? (shell || INTERPRETERS.has(cmd) ? files.map((x) => scripts.get(full(x))).find((x) => x !== undefined) : undefined);
    if (script !== undefined && (shell || (itself !== undefined && !/^#!.*\b(?:node|python[\d.]*|ruby|php|perl|deno|bun|tsx)\b/.test(script)))) { for (const w of bashWrites(script, { root, cwd: here, alone })) out.add(w); return; }
    if (script !== undefined && WRITES_CODE.test(script)) literals(script).forEach((x) => add(x));
    if (INTERPRETERS.has(cmd) || /^(?:ba|z|da|k)?sh$/.test(cmd)) {
      const code = [optValue(args, ['-e', '-c', '--eval', '-p', '--print', '-E', '-pe', '-ne', '-r']), ...(/<</.test(c.text) ? bodies : [])].filter(Boolean).join('\n');
      const inPlace = (cmd === 'perl' || cmd === 'ruby') && args.some((x) => /^-\w*i/.test(x));
      if (/^(?:ba|z|da|k)?sh$/.test(cmd) && /<</.test(c.text) && !optValue(args, ['-c'])) { for (const b of bodies) for (const w of bashWrites(b, { root, cwd: here, alone })) out.add(w); return; }
      if (code || inPlace) {
        if (code && WRITES_CODE.test(code)) literals(code).forEach((x) => add(x));
        if (inPlace) files.filter((x) => exists(x)).forEach((x) => add(x, true));
        return;
      }
    }
    if (READERS.has(cmd)) return;
    if (cmd === 'sed' || cmd === 'ruby' || cmd === 'awk' || cmd === 'gawk') {
      const inPlace = args.some((x) => /^-[a-zA-Z]*i/.test(x) || /^--in-place(?:=|$)/.test(x) || x === 'inplace');
      if (inPlace) files.filter((x) => exists(x)).forEach((x) => add(x, !args.includes('--follow-symlinks')));
      return;
    }
    if (['rm', 'rmdir', 'touch', 'truncate', 'tee', 'shred', 'unlink', 'patch'].includes(cmd) || EDITORS.has(cmd)) {
      if (cmd === 'patch' && !files.length) { const src = (c.text.match(/<\s*(\S+)/) || [])[1] || optValue(args, ['-i', '--input']); patchFiles(src).forEach((x) => add(x)); return; }
      (EDITORS.has(cmd) ? files.filter((x) => exists(x)) : files).forEach((x) => { if (cmd !== 'rm' || !wholeTree(x)) add(x, REMOVES.has(cmd)); });
      if (cmd === 'rm' || cmd === 'unlink') take(files);
      if ((cmd === 'rm' && args.every((x) => !x.startsWith('-') || /^(?:-[rRfvd]+|--|--recursive|--force|--verbose)$/.test(x))) || cmd === 'unlink') lose(c, pathsOf(c, files));
    } else if (cmd === 'apply_patch' || cmd === 'applypatch') {
      patched(String(command)).forEach((x) => add(x));
    } else if (PLACES.test(cmd)) {
      // The files a pattern stands for are what gets a name in the folder they go to.
      const both = given.some((x) => !x.startsWith('-') && twoWays(x));
      const from = (/** @type {boolean} */ asNames) => writtenBy(cmd, given.flatMap((x) => {
        if (x.startsWith('-') || !GLOB.test(x) || (asNames && isName(x))) return [x];
        const read = { most: names, all: cmd !== 'ln' || !x.includes('{'), made: out, lost: sure }, all = expandGlob(root, here, x, read);
        names -= all.length;
        return [...all.map((r) => path.join(root, r)), ...(all.length && read.all ? [] : [x])]; // not all of them known, or {a,b} for a link to nothing: the pattern counts too, in the folder it goes to
      }), isDir);
      const w = from(false), named = both ? from(true) : null; // 'app/[slug]/page.tsx' is that file, whatever else is in app/s
      named?.sure.forEach((x) => (isName(x) ? put(x, REMOVES.has(cmd)) : add(x, REMOVES.has(cmd))));
      named?.lands.forEach((x) => land(x, REMOVES.has(cmd)));
      // This ln runs only where there is no link; the rest of the line also where there is one.
      const none = cmd === 'ln' && onlyIfNone(c, before, files.at(-1)) && !isCut(full(files[files.length - 1])), gone = new Set(w?.gone);
      if (none) take(files.slice(-1));
      const moved = cmd === 'mv' && w?.gone.length && args.every((x) => !x.startsWith('-') || /^(?:-[fvhT]+|--|--force|--verbose|--no-target-directory)$/.test(x)) ? pathsOf(c, files.slice(0, -1)) : [];
      w?.sure.forEach((x) => { if (names <= 0 && GLOB.test(x)) put(x, true); if (!gone.has(x) || !wholeTree(x)) add(x, REMOVES.has(cmd)); });
      w?.lands.forEach((x) => (cmd === 'mv' && x.from && isWorktree(full(x.from)) ? add(x.to, true) : land(x, REMOVES.has(cmd))));
      if (none) cut.delete(full(files[files.length - 1]));
      if (w && (w.gone.length || (cmd === 'ln' && !none && args.some((x) => /^-[A-Za-z]*f|^--force$/.test(x))))) take(w.sure);
      if (moved.length) lose(c, moved);
    } else if (cmd === 'find' && (args.includes('-delete') || args.some((x, i) => (x === '-exec' || x === '-execdir') && /^(?:rm|mv|sed|perl|truncate|shred)$/.test(path.basename(args[i + 1] || ''))))) {
      const dir = files[0] || '.';
      const name = optValue(args, ['-name', '-iname', '-path']);
      if (name) { for (const r of expandGlob(root, here, path.posix.join(dir, '**', name))) out.add(r); for (const r of expandGlob(root, here, path.posix.join(dir, name))) out.add(r); }
      else add(dir);
    } else if (cmd === 'sort') {
      add(optValue(args, ['-o', '--output']));
    } else if (cmd === 'prettier' || cmd === 'eslint' || cmd === 'stylelint' || cmd === 'black' || cmd === 'ruff' || cmd === 'gofmt' || cmd === 'rustfmt') {
      if (args.some((x) => ['--write', '-w', '--fix', 'format'].includes(x)) || cmd === 'black' || cmd === 'rustfmt') (files.filter((x) => !['format', 'check'].includes(x)).length ? files.filter((x) => !['format', 'check'].includes(x)) : ['.']).forEach((x) => add(x));
    } else if (cmd === 'git') {
      const gc = a.indexOf('-C');
      if (gc > 0 && a[gc + 1]) here = path.resolve(here, a[gc + 1]);
      if (toRel(root, here, '.') === null || (alone && chainOf(here)[0] !== top)) return; // another repository
      const g = canonical(a).slice(1);
      const sub = g[0];
      const rest = g.slice(1);
      const dd = rest.indexOf('--');
      const paths = dd >= 0 ? rest.slice(dd + 1) : null;
      const plain = (/** @type {string[]} */ skip) => rest.filter((x, i) => !x.startsWith('-') && !skip.includes(rest[i - 1]));
      const own = (/** @type {string} */ x) => add(x, true); // git changes a link, never what it leads to
      const discard = (/** @type {string[]} */ list) => list.forEach((x) => (x === '.' && toRel(root, here, '.') === '' ? out.add(DISCARD) : own(x)));
      if (sub === 'checkout' || sub === 'restore') {
        if (rest.includes('--staged') && !rest.includes('--worktree') && !rest.includes('-W')) return; // the index only
        discard(paths || plain(['-b', '-B', '--orphan', '-s', '--source', '-c']).filter((x) => x === '.' || exists(x)));
      } else if (sub === 'rm') {
        (paths || plain([])).forEach(own);
        if (!rest.some((x) => /^(?:--cached|--dry-run|-[a-z]*n[a-z]*)$/.test(x))) take(paths || plain([]));
      } else if (sub === 'mv') {
        const w = writtenBy('mv', rest.filter((x) => x !== '--'), (p) => isDir(p, true));
        w?.sure.forEach(own); w?.lands.forEach((x) => land(x, true));
        if (w?.gone.length) take(w.sure);
      } else if (sub === 'reset') {
        if (rest.includes('--hard') || rest.includes('--merge') || rest.includes('--keep')) out.add(DISCARD);
      } else if (sub === 'clean') {
        if (rest.some((x) => /^-\w*f/.test(x) || x === '--force')) {
          const list = paths || plain(['-e', '--exclude']);
          const all = rest.some((x) => /^-\w*[xX]/.test(x));
          if (list.length) list.forEach(own); else out.add(all ? DISCARD_ALL : DISCARD);
        }
      } else if (sub === 'stash') {
        // git stash -- <file>, git stash -m <text>: with no word first it is a push.
        const verb = rest[0] && !rest[0].startsWith('-') ? rest[0] : 'push';
        if (verb === 'push' || verb === 'save') {
          const list = verb === 'save' ? [] : paths || plain(['-m', '--message', '--pathspec-from-file']).filter((x) => x !== 'push');
          // From any folder of the repo it takes every change; from a folder it is given, the changes in that one.
          if (!list.length) { if (chainOf(here)[0] === top) out.add(DISCARD); else own('.'); }
          for (const x of list) {
            const all = rest.some((o) => /^(?:-\w*[ua]|--include-untracked|--all)$/.test(o));
            const changed = isDir(x, true) && chainOf(here)[0] === top ? git(here, ['status', '--porcelain', '-z', '--no-renames', `--untracked-files=${all ? 'all' : 'no'}`, '--', x]) : null;
            if (changed === null) own(x); else for (const n of changed.split('\0')) if (n) out.add(n.slice(3));
          }
        }
        else if (['pop', 'apply'].includes(verb)) {
          const ref = rest.filter((x) => !x.startsWith('-'))[1];
          const names = git(root, ['stash', 'show', '--name-only', '--include-untracked', ...(ref ? [ref] : [])]);
          if (names === null) add('.'); else names.split('\n').filter(Boolean).forEach((f) => out.add(f));
        }
      } else if (sub === 'apply' || sub === 'am') {
        if (!rest.some((x) => ['--check', '--stat', '--numstat', '--summary', '--cached'].includes(x))) {
          const list = plain(['-p', '--directory', '--exclude', '--include']);
          if (sub === 'apply' && list.length) list.forEach((f) => patchFiles(f).forEach((x) => add(x))); else add('.');
        }
      }
    } else if (PM.has(cmd)) {
      if (args.some((x) => x === '-g' || x === '--global')) return;
      const dir = optValue(args, ['--prefix', '-C', '--dir', '--cwd']) || '.';
      const words = args.filter((x, i) => !x.startsWith('-') && !['--prefix', '-C', '--dir', '--cwd', '--filter', '-F', '-w', '--workspace'].includes(args[i - 1]));
      const [verb, ...names] = words;
      const manifest = () => { add(path.join(dir, 'package.json')); LOCKS.forEach((f) => add(path.join(dir, f))); };
      if (['install', 'i', 'add'].includes(verb)) { if (names.length) manifest(); else LOCKS.forEach((f) => add(path.join(dir, f))); }
      else if (['remove', 'rm', 'uninstall', 'un', 'update', 'up', 'upgrade', 'dedupe', 'link', 'unlink', 'set-script', 'init'].includes(verb)) manifest();
      else if (verb === 'pkg' && ['set', 'delete', 'fix'].includes(names[0])) add(path.join(dir, 'package.json'));
      else if (verb === 'version' && names.length) manifest();
    } else if (cmd === 'composer' && ['require', 'remove', 'update'].includes(files[0])) { add('composer.json'); add('composer.lock'); }
    else if (cmd === 'composer' && files[0] === 'install') add('composer.lock');
    else if (['pip', 'pip3', 'poetry', 'uv'].includes(cmd) && ['add', 'remove', 'lock'].includes(files[0])) ['requirements.txt', 'pyproject.toml', 'poetry.lock', 'uv.lock'].forEach((x) => add(x));
    else if (cmd === 'go' && (files[0] === 'get' || (files[0] === 'mod' && ['tidy', 'edit'].includes(files[1])))) { add('go.mod'); add('go.sum'); }
    else if (cmd === 'sqlite3' && args.some((x) => /\b(?:drop|delete|truncate|update|insert|alter|replace|vacuum)\b/i.test(x))) add(files[0]);
  }
}

/**
 * Does the command that holds this text write this file, from the root? One that only quotes it (git pull && grep '<text>' file)
 * doesn't: the file has it from somewhere else.
 * @param {string} line @param {(typed: string) => boolean} holds @param {string} file @param {{ root: string, cwd?: string }} at
 */
export function writesWith(line, holds, file, at) {
  const { text, bodies } = heredocs(line), cs = commands(text);
  let next = 0;
  const whole = cs.map((c) => { const n = (c.text.match(/<<-?\s*['"]?[A-Za-z_]/g) || []).length, own = bodies.slice(next, next += n); return { c, own }; });
  // F=notes.md, set once: a file named so is read as that one.
  const sets = [...text.matchAll(/(?:^|[;&\n])\s*(?:export\s+)?([A-Za-z_]\w*)=(['"]?)([\w./@-]+)\2(?=\s*(?:[;&\n]|$))/g)], once = sets.filter((s) => sets.filter((o) => o[1] === s[1]).length === 1);
  const named = (/** @type {string} */ t) => once.reduce((out, [, name, , value]) => out.replace(new RegExp(`\\$(?:${name}\\b|\\{${name}\\})`, 'g'), () => value), t);
  const typed = (/** @type {typeof whole} */ some) => some.map(({ c, own }, i) => `${i ? (some[i].c.op === '|' ? ' | ' : '\n') : ''}${c.text}${own.map((b) => `\n${b}\n${/<<-?\s*['"]?([A-Za-z_]\w*)/.exec(c.text)?.[1]}`).join('')}`).join('');
  return whole.some((w, i) => {
    if (w.c.argv[0] === 'git' || !(holds(w.c.text) || w.own.some(holds))) return false;
    // With the folder it runs in, what it is piped into, and, for LINE='…', the commands that use it.
    const name = w.c.argv.length ? null : /^\s*(?:export\s+)?([A-Za-z_]\w*)=/.exec(w.c.text)?.[1];
    let piped = true, deep = 0;
    // { …; } >> file: the end of the group it is in says where it goes.
    const end = whole.findIndex((x, k) => k > i && (/^\s*\{/.test(x.c.text) ? (deep++, false) : /^\s*\}/.test(x.c.text) && deep-- === 0));
    const with_ = whole.filter((x, k) => {
      if (k < i) return /^(?:cd|pushd)$/.test(x.c.argv[0] || '');
      if (k === i || k === end) return true;
      piped &&= x.c.op === '|';
      return piped || (!!name && x.c.argv[0] !== 'git' && new RegExp(`\\$\\{?${name}\\b`).test(x.c.text)) || (!!name && x.c.argv[0] === 'cd');
    });
    return bashWrites(named(typed(with_)), at).includes(file);
  });
}

/** Checkouts of a repo that a line reaches from another folder (a worktree, or another repo), and the line as it was typed. @typedef {{ cwd: string, command: string, roots: string[] }} Checkouts */
/** What a shell command would change in a repo, in every checkout of it the line reaches: the path, and the root it is in. @param {string} command @param {{ root: string, cwd?: string }} here @param {Checkouts} [others] */
export function writesIn(command, here, others) {
  const out = bashWrites(command, here).map((p) => ({ p, at: here.root }));
  // One checkout may be inside another: what is written belongs to the nearest.
  for (const at of others?.roots || []) for (const p of bashWrites(others?.command || '', { root: at, cwd: others?.cwd, alone: true })) if (p.startsWith(':') || chainOf(path.join(at, p))[0] === realish(at)) out.push({ p, at });
  return out;
}

// --- moments ----------------------------------------------------------------------------------------

// Interpreter options that set how a program runs, not which: --env-file=.env, --inspect, -u.
const SETTING = /^(?:--[a-z][\w-]*=.*|--(?:no|inspect|experimental|trace|enable|disable|max|stack|unhandled|env-file)[\w-]*|-[uBOW]\w*)$/;
const INTERPRETERS = new Set(['node', 'nodejs', 'python', 'python3', 'ruby', 'php', 'perl', 'deno', 'bun', 'tsx', 'ts-node']);

// The command a container runner runs, which is what a rule is about: `sail artisan x` and
// `docker compose exec app php artisan x` both run `php artisan x`. [] when it runs nothing we can name.
const VALUED = new Set(['-u', '--user', '-w', '--workdir', '-e', '--env', '--env-file', '--index', '-f', '--file', '-p', '--project-name']);
/** @param {string[]} a */
function container(a) {
  if (a[0] === 'sail') {
    if (a[1] === 'artisan' || a[1] === 'art') return ['php', 'artisan', ...a.slice(2)];
    return ['php', 'composer', 'node', 'npm', 'npx', 'pnpm', 'yarn', 'bun', 'python', 'python3'].includes(a[1]) ? a.slice(1) : null;
  }
  let i;
  if (a[0] === 'docker' && a[1] === 'exec') i = 2;
  else if ((a[0] === 'docker' && a[1] === 'compose') || a[0] === 'docker-compose') {
    i = a[0] === 'docker' ? 2 : 1;
    while (i < a.length && a[i].startsWith('-')) i += VALUED.has(a[i]) ? 2 : 1;
    if (a[i] !== 'exec' && a[i] !== 'run') return null;
    i++;
  } else return null;
  while (i < a.length && a[i].startsWith('-')) i += VALUED.has(a[i]) ? 2 : 1;
  const rest = a.slice(i + 1);
  return rest.length ? rest.map((x, j) => (j === 0 ? path.basename(x) : x)) : [];
}

// argv of a command in a form two spellings of one command share: git's global options dropped
// (git -C x commit → git commit), an interpreter's own options dropped (node --env-file=.env x.mjs
// → node x.mjs), ./ dropped from paths, the program by its base name.
/** @param {string[]} argv @returns {string[]} */
export function canonical(argv) {
  const a = argv.map((x, i) => (i === 0 ? path.basename(x) : x.replace(/^\.\//, '')));
  const inside = container(a);
  if (inside) return inside.length ? canonical(inside) : a;
  if (INTERPRETERS.has(a[0])) {
    let i = 1;
    while (i < a.length && SETTING.test(a[i])) i++;
    return [a[0], ...a.slice(i)];
  }
  argv = a;
  if (['npm', 'pnpm', 'yarn', 'bun'].includes(argv[0])) return argv.filter((x, i) => i === 0 || !/^(?:-s|--silent|-q|--quiet|--loglevel=\w+)$/.test(x));
  if (argv[0] !== 'git') return argv;
  const out = ['git'];
  for (let i = 1; i < argv.length; i++) {
    if (['-C', '-c', '--git-dir', '--work-tree'].includes(argv[i])) { i++; continue; }
    if (/^--(git-dir|work-tree)=/.test(argv[i]) || /^--no-pager$|^-P$/.test(argv[i])) continue;
    out.push(...argv.slice(i)); break;
  }
  return out;
}

/** @param {string[]} argv @param {string[]} prefix */
const startsWith = (argv, prefix) => prefix.length > 0 && prefix.every((w, i) => argv[i] === w);

// The index of the first simple command in `line` that is the moment's trigger (e.g. git commit).
/** @param {string} line @param {string} before */
export function triggerIndex(line, before) {
  const want = canonical(commands(before)[0]?.argv || []);
  if (!want.length) return -1;
  return commands(heredocs(line).text).findIndex((c) => !c.argv.includes('--dry-run') && startsWith(canonical(c.argv), want));
}

// The simple commands a precondition comes down to (a script's body, expanded), as canonical text.
/** @param {string} run @param {string} root */
export function leaves(run, root) {
  const all = expand(run, root);
  const out = all.filter((c, i) => !(all[i + 1] && all[i + 1].viaScript && scriptName(c.argv) === all[i + 1].viaScript));
  return [...new Set(out.map((c) => canonical(c.argv).join(' ')))];
}

// Does command `a` run `b`? Same words, or the same script body (npm run x vs node scripts/x.mjs).
// Does command line `a` run all of `b`? Same words, or every simple command `b` comes down to.
/** @param {string} a @param {string} b @param {string} root */
export function runsCommand(a, b, root) {
  if (normalise(a) === normalise(b)) return true;
  const A = new Set(leaves(a, root));
  const B = leaves(b, root);
  return B.length > 0 && B.every((x) => A.has(x));
}

// Does the line run the precondition before the trigger (`npm run lint && git commit …`)?
// Only `&&` counts: with `;` or `||` the trigger runs whether or not the precondition passed.
/** @param {string} line @param {string} run @param {string} before @param {string} root */
export function chainedBefore(line, run, before, root) {
  const cs = commands(heredocs(line).text);
  const at = triggerIndex(line, before);
  if (at <= 0) return false;
  if (cs.slice(1, at + 1).some((c) => c.op !== '&&')) return false;
  return runsCommand(cs.slice(0, at).map((c) => c.argv.join(' ')).join(' && '), run, root);
}

// --- notes ----------------------------------------------------------------------------------------

// A word's stem, enough to match "shipping"/"ship", "merging"/"merge", "releases"/"released".
/** @param {string} w */
export function stem(w) {
  let x = w.toLowerCase();
  if (x.length > 4 && x.endsWith('ing')) x = x.slice(0, -3);
  else if (x.length > 3 && x.endsWith('ed')) x = x.slice(0, -2);
  else if (x.length > 3 && x.endsWith('es') && /(?:ss|sh|ch|x|z)es$/.test(x)) x = x.slice(0, -2);
  else if (x.length > 2 && x.endsWith('s') && !x.endsWith('ss')) x = x.slice(0, -1);
  if (x.length > 3 && /([bdgklmnprt])\1$/.test(x)) x = x.slice(0, -1); // shipp → ship, cutt → cut
  if (x.length > 3 && x.endsWith('e')) x = x.slice(0, -1);
  return x;
}

const WORD_STOP = new Set([...STOP].filter((w) => !['new', 'add', 'make', 'get', 'use', 'up', 'out', 'down', 'off'].includes(w)));
/** @param {string|null|undefined} text */
export function taskWords(text) {
  return String(text).toLowerCase().replace(/[`'’]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length >= 2 && !WORD_STOP.has(w) && !/^\d+$/.test(w)).map(stem);
}

// A team note's topics (--about 'auth, login, user session'): the phrases that bring it up.
/** @type {Map<string, string[]>} */
const topicCache = new Map();
/** @param {string|undefined} about @returns {string[]} */
export function noteTopics(about) {
  const key = String(about || '');
  const hit = topicCache.get(key);
  if (hit) return hit;
  const out = key.split(',').map((p) => p.trim()).filter((p) => taskWords(p).length);
  if (topicCache.size < 5000) topicCache.set(key, out);
  return out;
}
// Does a prompt, a file path or a command touch one of a note's topics? Paths are split into words
// first (resources/js/pages/auth/LoginForm.vue → auth, login, form).
// subject: a string, or what subjectWords made of it (to split it once for many notes).
/** @param {string} subject */
export function subjectWords(subject) { return wordSet(String(subject || '').replace(/([a-z0-9])([A-Z])/g, '$1 $2')); }
/** @param {Set<string>|string|null|undefined} subject @param {string|undefined} about */
export function noteMatches(subject, about) {
  const topics = noteTopics(about);
  if (!topics.length || !subject) return false;
  const have = subject instanceof Set ? subject : subjectWords(subject);
  return topics.some((t) => { const want = taskWords(t); return want.length && want.every((w) => have.has(w)); });
}

/** @param {string} text */
function wordSet(text) {
  const words = String(text).toLowerCase().replace(/[`'’]/g, '').split(/[^a-z0-9]+/).filter(Boolean);
  const have = new Set(words.map(stem));
  for (let i = 0; i + 1 < words.length; i++) have.add(stem(words[i] + words[i + 1]));
  return have;
}
// --- blocks ---------------------------------------------------------------------------------------

// The spellings of one forbidden command: itself, and the body of its package script when that is a
// single command (npm run reset → node scripts/reset.mjs). A script that chains several commands
// is matched by its name only, so a block never catches the harmless steps inside it.
/** @param {string} run @param {string} root */
export function spellings(run, root) {
  const top = commands(run);
  if (top.length !== 1) return top.map((c) => canonical(c.argv));
  const out = [canonical(top[0].argv)];
  const inner = expand(run, root).slice(1);
  if (inner.length === 1) out.push(canonical(inner[0].argv));
  return out;
}

// Does a command line run one of a block's commands (in any spelling, also through another script)?
// One command covers another: the same package script under any manager (npm run x, pnpm x,
// yarn x, npm run-script x), or the same words in order with the options anywhere and in any order
// (git push --force covers git push origin main --force; rm -rf covers rm -fr and rm -r -f).
// A bare program (git, npm, rm) is never a pattern: it would stop every use of the tool.
/** @param {string[]} argv */
export const tooBroad = (argv) => argv.length < 2 && !String(argv[0] || '').includes('/');
/** @param {string[]} have @param {string[]} want */
export function covers(have, want) {
  const hs = scriptName(have), ws = scriptName(want);
  if (ws) return hs === ws;
  if (tooBroad(want)) return false;
  if (have[0] !== want[0]) return false;
  const same = FLAG_ALIAS[want[0]] || {};
  const flags = (/** @type {string[]} */ argv) => new Set(argv.slice(1).filter((x) => /^-/.test(x)).flatMap((x) => (/^-[a-zA-Z]{2,}$/.test(x) ? [...x.slice(1)].map((ch) => '-' + ch) : [x.replace(/=.*$/, '')])).map((f) => same[f] || f));
  const plain = (/** @type {string[]} */ argv) => argv.slice(1).filter((x) => !/^-/.test(x));
  const hw = plain(have), ww = plain(want);
  let i = 0;
  for (const w of ww) { while (i < hw.length && hw[i] !== w) i++; if (i++ >= hw.length) return false; }
  const hf = flags(have);
  return [...flags(want)].every((f) => hf.has(f));
}

// Long and short spellings of the same flag, for the programs a block most often names.
/** @type {Record<string, Record<string, string>>} */
const FLAG_ALIAS = {
  rm: { '--recursive': '-r', '-R': '-r', '--force': '-f' },
  cp: { '--recursive': '-r', '-R': '-r', '--force': '-f' },
  mv: { '--force': '-f' },
  git: { '--force': '-f' },
};
// A path argument as the repo sees it: an absolute one inside the repo made relative, and ../ folded.
/** @param {string} root */
const inRepo = (root) => (/** @type {string} */ x, /** @type {number} */ i) => {
  if (i === 0 || /^-|:\/\//.test(x) || !x.includes('/')) return x;
  if (path.isAbsolute(x)) return root && (x === root || x.startsWith(root + '/')) ? path.relative(root, x) || '.' : x;
  return path.normalize(x);
};
// A path argument as the disk spells it, when it only differs in that: node SCRIPTS/db.mjs runs scripts/db.mjs.
/** @param {string} root */
const spelledArg = (root) => (/** @type {string} */ x, /** @type {number} */ i) => {
  if (i === 0 || !root || /^-|:\/\//.test(x) || !/[/.]/.test(x)) return x;
  const abs = path.resolve(root, x), as = asSpelled(abs);
  return as === abs ? x : path.isAbsolute(x) ? as : path.relative(realPath(root), as);
};
// What runs the file named after it: a shell, or this shell itself (. x.sh, source x.sh).
const startsFile = (/** @type {string} */ program) => isShell(program) || program === '.' || program === 'source';
// What can't be known before the shell runs: a variable, what a command prints, a glob, another person's home.
export const UNKNOWN = /[$`*?[{]|^~[^/]/;
// Which argument names the file a command runs. -1: none (bash -c runs its text); -2: it is only read (bash -n).
/** @param {string[]} argv */
export function fileAt(argv) {
  let i = 0;
  if (startsFile(argv[0] || '')) {
    for (i = 1; /^[-+]/.test(argv[i] || ''); i += /o$/.test(argv[i]) ? 2 : 1) { // -o pipefail
      const [, c, n] = (isShell(argv[0]) && /^-[a-zA-Z]*?(?:(c)|(n))/.exec(argv[i])) || [];
      if (c || n) return n ? -2 : -1;
    }
  }
  return argv[i] && (i || argv[i].includes('/')) ? i : -1;
}
// A file of the project that is run by its path is one command however it is started: ./x.sh, sh x.sh, bash x.sh, its
// whole path, or from another folder. As [sh, the file from the root, its arguments]; null for anything else, also for
// a program that a package manager put in the project, and a path that isn't known.
/** @param {string[]} argv @param {string} root @returns {string[]|null} */
export function asScript(argv, root) {
  const i = fileAt(argv), file = i < 0 || UNKNOWN.test(argv[i]) ? null : toRel(root, root, argv[i]);
  return !file || /(?:^|\/)(?:node_modules|vendor)\//.test(file) ? null : ['sh', file, ...argv.slice(i + 1)];
}
/** Is a block's command such a file? @param {string} run @param {string} root */
export const runsScript = (run, root) => { const top = commands(run); return top.length === 1 && !!asScript(top[0].argv, root); };
// Does a command name a known file to run? Then only the file itself tells whether it is the blocked one (scriptBlocked
// in ./route.js), not its name. With anything unknown in the path, the name still counts.
const namesFile = (/** @type {string[]} */ argv) => { const i = fileAt(argv); return i === -2 || (i >= 0 && !UNKNOWN.test(argv[i]) && canonical(argv)[0] === path.basename(argv[0])); };
/** @param {string} line @param {string[]} runs @param {string} root */
export function runsBlocked(line, runs, root) {
  const all = expand(line, root), as = (/** @type {{ argv: string[] }[]} */ cs) => cs.map((c) => canonical(c.argv.map(spelledArg(root)).map(inRepo(root))));
  const every = as(all), unnamed = as(all.filter((c) => !namesFile(c.argv)));
  for (const r of runs) {
    const have = runsScript(r, root) ? unnamed : every;
    for (const want of spellings(r, root).map((w) => w.map(spelledArg(root)))) {
      if (want.length && have.some((h) => covers(h, want))) return r;
    }
  }
  return null;
}

// Does a written path hit a protected one (the path itself, or a folder that holds it)?
// The glob a written path falls under: the path itself, a folder that holds the glob, '.' (anything),
// or a discard when a covered path has uncommitted changes.
/** @param {string} written @param {string[]|undefined} globs @param {string} root */
export function hitsPath(written, globs, root) {
  if (!globs || !globs.length) return null;
  if (written === '.') return globs[0];
  if (written === DISCARD || written === DISCARD_ALL) return globs.find((g) => root && dirty(root, g, written === DISCARD_ALL)) || null;
  return globs.find((g) => reaches(g, written, root)) || null;
}

/** @param {string} root @param {string} glob @param {boolean} ignored */
function dirty(root, glob, ignored) {
  const out = git(root, ['status', '--porcelain', '--untracked-files=all', ...(ignored ? ['--ignored'] : []), '--', ...pathspecs([glob], root)]);
  return out === null ? true : out.length > 0; // can't tell: assume it would
}
