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
import { matches, globToRegExp, expandBraces } from './glob.js';
import { commands, expand, expandCommands, normalise, scriptName, matched, redirected } from './shell.js';
import { localDate } from './render.js';
import { STOP } from './text.js';

/** @import { Command, Memory, Meta } from './types.js' */
/** The last answer for a hold's branch, by the rule's key (space and file): a hash of the tips, why it is over, the last tip. @typedef {Record<string, { k: string, r: string|null, t: string }>} BranchCache */

// --- conditions ---------------------------------------------------------------------------------

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** @param {Date} d @param {number} n */
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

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
const validDay = (d) => { const x = new Date(d + 'T12:00:00'); return !Number.isNaN(x.getTime()) && localDate(x) === d; };

// A merge said with no branch git can check could never be seen to happen; "until Jonas sends the
// wording" is a person's to lift.
export const MERGE_WORD = /\bmerg/i;
// The only words a tag end is read from, as the whole of --until: "until <tag> is tagged", "after <tag>
// is released", "<tag> exists" (the first word may be left out), or "when <tag> is tagged". A plain
// version (v2.0.0, 2.1.0, v3.0.0-rc.1) stands as it is; any other name goes in quotes. Anything else,
// "QA approves the v2.0.0 release" too, stays until the person ends it.
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const VERSION = /^v?\d+(?:\.\d+)*(?:[-+][0-9A-Za-z.-]*[0-9A-Za-z])?$/;
const QUOTED = /^(["'`])([^"'`]+)\1$/;
const TAG_END = /^\s*(?:(?:until|after)\s+)?(\S+)\s+(?:is\s+(?:tagged|released)|exists)\s*\.?\s*$/i;
const TAG_WHEN = /^\s*when\s+(\S+)\s+is\s+tagged\s*\.?\s*$/i;
/** @param {string} until */
function tagNamed(until) {
  const said = (TAG_END.exec(until) || TAG_WHEN.exec(until))?.[1];
  if (!said) return null;
  const quoted = QUOTED.exec(said);
  if (quoted) return quoted[2];
  return VERSION.test(said) && !DATE_ONLY.test(said) ? said : null;
}

// What ends a hold, read from its --until text: a branch merged into another, and/or a last day.
/** When something ends, read from words. @typedef {Pick<Partial<Meta>, 'branch'|'into'|'branch_tip'|'base'|'ahead'|'last_day'|'tag'> & { invalid?: string }} End */
/** @param {string} until @param {{ root: string, now?: Date }} opts @returns {End} */
export function parseUntil(until, { root, now = new Date() }) {
  const u = String(until || '');
  // A day named alone (--until Friday, --until tomorrow) reads as "until" that day.
  let lower = u.toLowerCase();
  if (/^\s*(?:next\s+)?(?:sunday|monday|tuesday|wednesday|thursday|friday|saturday|tomorrow)\b/.test(lower)) lower = `until ${lower.trim()}`;
  /** @type {End} */
  const out = {};
  if (/\bmerg/i.test(u)) {
    const names = branchRefs(root);
    const said = [...names.keys()].filter((b) => new RegExp(`(^|[\\s'"\`(])${esc(b)}(?=$|[\\s'"\`),.;:!?])`).test(u));
    const intoSaid = (u.match(/\b(?:into|to)\s+(?:the\s+)?[`'"]?([\w./-]+?)[`'"]?(?=$|[\s),.;:!?])/i) || [])[1];
    let into = intoSaid && names.has(intoSaid) ? intoSaid : null;
    const named = said.filter((b) => b !== into).sort((a, b) => b.length - a.length)[0];
    if (named) {
      into = into || defaultBranch(root, names);
      const tipOf = (/** @type {string|null} */ b) => { const ref = b && names.get(b); return ref ? git(root, ['rev-parse', '--verify', '-q', ref]) : null; };
      const tip = tipOf(named);
      const intoTip = into !== named ? tipOf(into) : null;
      if (tip && intoTip) {
        out.branch = named;
        out.into = into;
        out.branch_tip = tip.slice(0, 12);
        out.base = (git(root, ['merge-base', tip, intoTip]) || '').slice(0, 12) || undefined;
        out.ahead = !isAncestor(root, tip, intoTip);
      }
    }
  }
  // A tag, which need not exist yet.
  if (!out.branch) {
    const name = tagNamed(u);
    if (name && git(root, ['check-ref-format', `refs/tags/${name}`]) !== null) out.tag = name;
    // No day is read out of the name: 'release-2027-01-05' is not a date to expire on.
    if (name) lower = lower.split(name.toLowerCase()).join(' tag ');
  }
  // A last day.
  let m;
  const today = /\b(?:today|tonight|this (?:morning|afternoon|evening)|end of (?:the )?day)\b/.exec(lower);
  // "until <day>" and "till <day>" include that day; only "before <day>" ends the day before it.
  if (/\b(?:until|till|through)\s+(?:the\s+end\s+of\s+)?tomorrow\b/.test(lower)) out.last_day = localDate(addDays(now, 1));
  else if (/\bbefore tomorrow\b/.test(lower) || (today && !/\bnot\s+$/.test(lower.slice(0, today.index)))) out.last_day = localDate(now);
  else if ((m = lower.match(/(?<![\w./+-])(\d{4}-\d{2}-\d{2})(?![\w+/]|-\w|\.\w)/))) { // not part of a name
    if (!validDay(m[1])) out.invalid = m[1];
    else out.last_day = /\bbefore\s+\d/.test(lower) ? localDate(addDays(new Date(m[1] + 'T12:00:00'), -1)) : m[1];
  } else if ((m = lower.match(/\b(?:until|till|before|through|end of|on)\s+(?:next\s+)?(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/))) {
    const want = WEEKDAYS.indexOf(m[1]);
    const ahead = ((want - now.getDay() + 7) % 7) || 7;
    const day = addDays(now, ahead);
    out.last_day = /^before\b/.test(m[0]) ? localDate(addDays(day, -1)) : localDate(day);
  } else if (/\bthis week\b/.test(lower)) out.last_day = localDate(addDays(now, (7 - now.getDay()) % 7));
  return out;
}

/** @param {string[]} globs */
const pathspecs = (globs) => (globs || []).flatMap(expandBraces).map((g) => (/[*?[]/.test(g) ? `:(glob)${g}` : g));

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
/** @param {BranchEnd} meta @param {string} root @param {BranchCache|null} cache @param {string} [rule] its key @returns {string|null} */
function branchMerged(meta, root, cache, rule) {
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
  const last = cache && rule ? cache[rule] : null;
  if (last && last.k === key) return last.r;
  let r = null;
  // The last tip seen (12 characters: a full SHA reads as a token to the secret filter), so a branch
  // that moved and was then deleted is judged by what it held last.
  const tip = tips[0] || (last && last.t) || meta.branch_tip;
  if (tip && intos.some((i) => landed(root, meta, tip, i))) r = `the branch ${meta.branch} was merged${tips.length ? '' : ' (and deleted)'}`;
  if (cache && rule) cache[rule] = { k: key, r, t: String(tip).slice(0, 12) };
  return r;
}

// Why a kept rule no longer applies, or null while it still does. `cache` (optional) keeps the last
// answer per hold for the same branch tips, so an unchanged repo costs one git call.
/** @param {Partial<Meta>} meta @param {{ root: string, now?: Date, cache?: BranchCache|null, key?: string }} opts */
export function conditionMet(meta, { root, now = new Date(), cache = null, key }) {
  if (meta.last_day && localDate(now) > meta.last_day) return `the day it was for (${meta.last_day}) is over`;
  if (meta.tag && git(root, ['rev-parse', '--verify', '-q', `refs/tags/${meta.tag}`]) !== null) return `the tag ${meta.tag} exists`;
  if (meta.branch) return branchMerged({ ...meta, branch: meta.branch }, root, cache, key);
  return null;
}

// The end as this repo can check it: a branch or a tag lives in the one repo the rule names (ends_in).
// Anywhere else only the day counts; the rule ends there once that repo sees the merge or the tag.
/** @param {Memory} m @param {{ team?: { name?: string }|null }} store @returns {Partial<Meta>} */
export function endHere(m, store) {
  const away = (m.meta.branch || m.meta.tag) && m.meta.ends_in && !(m.room ? m.room.names : [store.team?.name || '']).includes(m.meta.ends_in);
  return away ? { ...m.meta, branch: null, tag: null } : m.meta;
}

// --- holds ----------------------------------------------------------------------------------------

/** @param {Memory[]} holds @param {string|null} relPath */
export function holdFor(holds, relPath) {
  if (!relPath) return null;
  return holds.find((h) => (h.meta.paths || []).some((g) => matches(g, relPath))) || null;
}

const READERS = new Set(['cat', 'less', 'more', 'head', 'tail', 'grep', 'rg', 'ag', 'ls', 'wc', 'diff', 'file', 'stat', 'bat', 'jq', 'tree', 'echo', 'printf', 'test', '[']);
const PM = new Set(['npm', 'pnpm', 'yarn', 'bun']);
const LOCKS = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lockb'];
const EDITORS = new Set(['ed', 'ex', 'vi', 'vim', 'nvim', 'nano', 'emacs', 'pico', 'micro']);
// What an inline script does that writes a file (node -e, python -c, a heredoc fed to python).
const WRITES_CODE = /\b(?:write\w*|append(?:File)\w*|unlink\w*|rmSync|rmdir\w*|rename\w*|copyFile\w*|truncate\w*|rmtree)\s*\(|\b(?:os|shutil)\.(?:replace|move|remove|rename|copy\w*)\s*\(|\.(?:unlink|rename|rmdir|touch|write_text|write_bytes)\s*\(|\bopen\s*\([^)]*,\s*['"][wax+]|\.write_(?:text|bytes)\b/;

/** @param {string} root @param {string} cwd @param {string} p */
function toRel(root, cwd, p) {
  const abs = path.resolve(cwd || root, p.replace(/^~(?=\/)/, process.env.HOME || '~'));
  const inside = (/** @type {string} */ x) => { const r = path.relative(root, x); return r.startsWith('..') || path.isAbsolute(r) ? null : r.split(path.sep).join('/'); };
  const r = inside(abs);
  if (r !== null) return r;
  // Reached through a symlink: resolve the nearest part that exists.
  let head = abs, tail = '';
  for (let i = 0; i < 40 && head !== path.dirname(head); i++) {
    try { return inside(path.join(fs.realpathSync(head), tail)); } catch { tail = path.join(path.basename(head), tail); head = path.dirname(head); }
  }
  return null;
}

const GLOB = /[*?[{]/;
// A shell glob in an argument, expanded on disk (as the shell would), relative to the root.
/** @param {string} root @param {string} here @param {string} p @returns {string[]} */
function expandGlob(root, here, p) {
  const rel = toRel(root, here, p.split(/[*?[{]/)[0].replace(/[^/]*$/, '') || '.');
  if (rel === null) return [];
  const full = toRel(root, here, '.') ;
  const pattern = path.posix.join(full === null ? '' : full, p).replace(/^\.\//, '');
  let re;
  try { re = globToRegExp(pattern.startsWith('/') ? path.posix.relative(root, pattern) : pattern); } catch { return []; }
  /** @type {string[]} */
  const out = [];
  const walk = (/** @type {string} */ dir, /** @type {number} */ depth) => {
    let entries;
    try { entries = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (out.length >= 2000 || e.name === '.git' || e.name === 'node_modules') continue;
      const r = dir ? `${dir}/${e.name}` : e.name;
      if (re.test(r)) out.push(r);
      else if (e.isDirectory() && depth < 6) walk(r, depth + 1);
    }
  };
  walk(rel, 0);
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
function heredocs(line) {
  /** @type {string[]} */
  const bodies = [];
  const text = String(line).replace(/(<<-?\s*(['"]?)([A-Za-z_]\w*)\2[^\n]*)\n([\s\S]*?)\n[ \t]*\3[ \t]*(?=\n|$)/g, (m, head, q, tag, body) => { bodies.push(body); return head; });
  return { text, bodies };
}

/** @param {string} code */
const literals = (code) => [...String(code).matchAll(/(['"`])([^'"`\n\s]{1,200})\1/g)].map((m) => m[2]).filter((x) => /[/.]/.test(x) && !/^\.+$/.test(x) && !/^[a-z]+:\/\//i.test(x));
/** @param {string[]} args @param {string[]} names */
const optValue = (args, names) => { const i = args.findIndex((x) => names.includes(x)); return i >= 0 ? args[i + 1] : null; };

// What a whole-tree git discard writes: only paths with uncommitted changes (DISCARD_ALL: ignored
// files too, as `git clean -x` removes them).
export const DISCARD = ':discard', DISCARD_ALL = ':discard-all';

// The project paths a shell command would change (best effort; reads are never counted). '.' means
// "anything": a whole-tree git discard, a stash.
/** @param {string} command @param {{ root: string, cwd?: string }} opts @returns {string[]} */
export function bashWrites(command, { root, cwd }) {
  const out = new Set();
  let here = cwd || root;
  /** @type {Record<string, string[]>} */
  const vars = {};
  const patchFiles = (/** @type {string|null|undefined} */ f) => (f ? patchFilesAt(path.resolve(here, f)) : ['.']);
  const add = (/** @type {string|null|undefined} */ p) => {
    if (!p || p.startsWith('-')) return;
    if (GLOB.test(p)) { for (const r of expandGlob(root, here, p)) out.add(r); return; }
    const r = toRel(root, here, p); if (r !== null) out.add(r || '.');
  };
  const exists = (/** @type {string} */ p) => { if (GLOB.test(p)) return expandGlob(root, here, p).length > 0; try { fs.statSync(path.resolve(here, p)); return true; } catch { return false; } };
  const isDir = (/** @type {string} */ p) => { try { return fs.statSync(path.resolve(here, p)).isDirectory(); } catch { return false; } };
  // What a command substitution runs writes too: $(…), `…` and <(…) are looked at on their own.
  let line = String(command);
  const SUB = /\$\(([^()]*)\)|`([^`]*)`|<\(([^()]*)\)/;
  for (let n = 0, m = SUB.exec(line); n < 8 && m; n++, m = SUB.exec(line)) {
    for (const r of bashWrites(m[1] ?? m[2] ?? m[3] ?? '', { root, cwd })) out.add(r);
    line = `${line.slice(0, m.index)}"$SUB"${line.slice(m.index + m[0].length)}`;
  }
  const { text, bodies } = heredocs(line);
  const cs = commands(text);
  cs.forEach((c, ci) => {
    // for VAR in <words>; do … "$VAR" …: the loop variable stands for its words.
    if (c.argv[0] === 'for' && c.argv[2] === 'in') { vars[c.argv[1]] = c.argv.slice(3); return; }
    const a = c.argv.flatMap((x) => { const m = x.match(/^\$\{?(\w+)\}?$/); return m && vars[m[1]] ? vars[m[1]] : [x]; });
    // … | xargs <writer>: its files are what the commands before it in the pipe named.
    if (c.wrappers.includes('xargs') && c.op === '|') {
      for (let k = ci - 1; k >= 0; k--) {
        a.push(...cs[k].argv.slice(1).filter((x) => !x.startsWith('-') && exists(x)));
        if (cs[k].op !== '|') break;
      }
    }
    step(c, a);
  });
  return [...out];

  /** @param {Command} c @param {string[]} a */
  function step(c, a) {
    const cmd = path.basename(a[0] || '');
    if ((cmd === 'cd' || cmd === 'pushd') && a[1] && a[1] !== '-') { here = path.resolve(here, a[1].replace(/^~(?=\/|$)/, process.env.HOME || '~')); return; }
    for (const { op, target } of c.redirects) {
      if (op.startsWith('>') && !(op === '>&' && /^[0-9-]+$/.test(target))) add(target);
    }
    const heredoc = c.redirects.some(({ op }) => op.startsWith('<<'));
    const args = a.slice(1);
    let files = args.filter((x) => x && !x.startsWith('-'));
    // Inline scripts and heredocs fed to an interpreter: the paths they name, when they write.
    if (INTERPRETERS.has(cmd) || /^(?:ba|z|da|k)?sh$/.test(cmd)) {
      const code = [optValue(args, ['-e', '-c', '--eval', '-p', '--print', '-E', '-pe', '-ne', '-r']), ...(heredoc ? bodies : [])].filter(Boolean).join('\n');
      const inPlace = (cmd === 'perl' || cmd === 'ruby') && args.some((x) => /^-\w*i/.test(x));
      if (/^(?:ba|z|da|k)?sh$/.test(cmd) && heredoc && !optValue(args, ['-c'])) { for (const b of bodies) for (const w of bashWrites(b, { root, cwd: here })) out.add(w); return; }
      if (code || inPlace) {
        if (code && WRITES_CODE.test(code)) literals(code).forEach(add);
        if (inPlace) files.filter((x) => exists(x)).forEach(add);
        return;
      }
    }
    if (READERS.has(cmd)) return;
    if (cmd === 'sed' || cmd === 'ruby' || cmd === 'awk' || cmd === 'gawk') {
      const inPlace = args.some((x) => /^-[a-zA-Z]*i/.test(x) || /^--in-place(?:=|$)/.test(x) || x === 'inplace');
      if (inPlace) files.filter((x) => exists(x)).forEach(add);
      return;
    }
    if (['rm', 'rmdir', 'touch', 'truncate', 'tee', 'shred', 'unlink', 'patch'].includes(cmd) || EDITORS.has(cmd)) {
      if (cmd === 'patch' && !files.length) { const src = c.redirects.find(({ op }) => op === '<')?.target || optValue(args, ['-i', '--input']); patchFiles(src).forEach(add); return; }
      (EDITORS.has(cmd) ? files.filter((x) => exists(x)) : files).forEach(add);
    } else if (cmd === 'mv' || cmd === 'cp' || cmd === 'ln' || cmd === 'install' || cmd === 'rsync') {
      // -t DIR / --target-directory=DIR names the target first; then every file is a source.
      const t = optValue(args, ['-t', '--target-directory']) ?? (args.find((x) => x.startsWith('--target-directory=')) || '').slice(19);
      if (t) { files.filter((x) => x !== t).forEach((x) => add(path.join(t, path.basename(x)))); add(t); if (cmd === 'mv') files.filter((x) => x !== t).forEach(add); return; }
      const target = files[files.length - 1];
      const srcs = files.slice(0, -1);
      if (target && (isDir(target) || target.endsWith('/'))) srcs.forEach((x) => add(path.join(target, path.basename(x))));
      else add(target);
      if (cmd === 'mv') srcs.forEach(add);
    } else if (cmd === 'find' && (args.includes('-delete') || args.some((x, i) => (x === '-exec' || x === '-execdir') && /^(?:rm|mv|sed|perl|truncate|shred)$/.test(path.basename(args[i + 1] || ''))))) {
      const dir = files[0] || '.';
      const name = optValue(args, ['-name', '-iname', '-path']);
      if (name) { for (const r of expandGlob(root, here, path.posix.join(dir, '**', name))) out.add(r); for (const r of expandGlob(root, here, path.posix.join(dir, name))) out.add(r); }
      else add(dir);
    } else if (cmd === 'dd') {
      args.filter((x) => x.startsWith('of=')).forEach((x) => add(x.slice(3)));
    } else if (cmd === 'curl' || cmd === 'wget') {
      add(optValue(args, ['-o', '--output', '-O', '--output-document']));
    } else if (cmd === 'sort') {
      add(optValue(args, ['-o', '--output']));
    } else if (cmd === 'prettier' || cmd === 'eslint' || cmd === 'stylelint' || cmd === 'black' || cmd === 'ruff' || cmd === 'gofmt' || cmd === 'rustfmt') {
      if (args.some((x) => ['--write', '-w', '--fix', 'format'].includes(x)) || cmd === 'black' || cmd === 'rustfmt') (files.filter((x) => !['format', 'check'].includes(x)).length ? files.filter((x) => !['format', 'check'].includes(x)) : ['.']).forEach(add);
    } else if (cmd === 'git') {
      const gc = a.indexOf('-C');
      if (gc > 0 && a[gc + 1]) here = path.resolve(here, a[gc + 1]);
      if (toRel(root, here, '.') === null) return; // another repository
      const g = canonical(a).slice(1);
      const sub = g[0];
      const rest = g.slice(1);
      const dd = rest.indexOf('--');
      const paths = dd >= 0 ? rest.slice(dd + 1) : null;
      const plain = (/** @type {string[]} */ skip) => rest.filter((x, i) => !x.startsWith('-') && !skip.includes(rest[i - 1]));
      const discard = (/** @type {string[]} */ list) => list.forEach((x) => (x === '.' && toRel(root, here, '.') === '' ? out.add(DISCARD) : add(x)));
      if (sub === 'checkout' || sub === 'restore') {
        if (rest.includes('--staged') && !rest.includes('--worktree') && !rest.includes('-W')) return; // the index only
        discard(paths || plain(['-b', '-B', '--orphan', '-s', '--source', '-c']).filter((x) => x === '.' || exists(x)));
      } else if (sub === 'rm' || sub === 'mv') {
        (paths || plain([])).forEach(add);
      } else if (sub === 'reset') {
        if (rest.includes('--hard') || rest.includes('--merge') || rest.includes('--keep')) out.add(DISCARD);
      } else if (sub === 'clean') {
        if (rest.some((x) => /^-\w*f/.test(x) || x === '--force')) {
          const list = paths || plain(['-e', '--exclude']);
          const all = rest.some((x) => /^-\w*[xX]/.test(x));
          if (list.length) list.forEach(add); else out.add(all ? DISCARD_ALL : DISCARD);
        }
      } else if (sub === 'stash') {
        const verb = rest.find((x) => !x.startsWith('-')) || 'push';
        if (['push', 'save'].includes(verb) || rest.every((x) => x.startsWith('-'))) discard(paths && paths.length ? paths : ['.']);
        else if (['pop', 'apply'].includes(verb)) {
          const ref = rest.filter((x) => !x.startsWith('-'))[1];
          const names = git(root, ['stash', 'show', '--name-only', '--include-untracked', ...(ref ? [ref] : [])]);
          if (names === null) add('.'); else names.split('\n').filter(Boolean).forEach((f) => out.add(f));
        }
      } else if (sub === 'apply' || sub === 'am') {
        if (!rest.some((x) => ['--check', '--stat', '--numstat', '--summary', '--cached'].includes(x))) {
          const list = plain(['-p', '--directory', '--exclude', '--include']);
          if (sub === 'apply' && list.length) list.forEach((f) => patchFiles(f).forEach(add)); else add('.');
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
    else if (['pip', 'pip3', 'poetry', 'uv'].includes(cmd) && ['add', 'remove', 'lock'].includes(files[0])) ['requirements.txt', 'pyproject.toml', 'poetry.lock', 'uv.lock'].forEach(add);
    else if (cmd === 'go' && (files[0] === 'get' || (files[0] === 'mod' && ['tidy', 'edit'].includes(files[1])))) { add('go.mod'); add('go.sum'); }
    else if (cmd === 'sqlite3' && args.some((x) => /\b(?:drop|delete|truncate|update|insert|alter|replace|vacuum)\b/i.test(x))) add(files[0]);
  }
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
  const is = triggerOf(before);
  return is ? commands(heredocs(line).text).findIndex(is) : -1;
}
// Whether a command is the trigger: its words first, and what the trigger names as redirected is
// redirected too (the order is free). null: no trigger.
const pairs = (/** @type {Command} */ c) => redirected(c).map((p) => p.join(' '));
/** @param {string} before @returns {((c: Command) => boolean)|null} */
function triggerOf(before) {
  const trigger = commands(before)[0];
  const want = canonical(trigger?.argv || []);
  if (!trigger || !want.length) return null;
  const moved = pairs(trigger);
  return (c) => {
    if (c.argv.includes('--dry-run') || !startsWith(canonical(c.argv), want)) return false;
    const has = pairs(c);
    return moved.every((w) => has.includes(w));
  };
}
// Every simple command of the line that is the trigger, as its words.
/** @param {string} line @param {string} before @returns {string[][]} */
export function triggerCommands(line, before) {
  const is = triggerOf(before);
  return is ? commands(heredocs(line).text).filter(is).map((c) => c.argv) : [];
}

// The simple commands a precondition comes down to (a script's body, expanded), as canonical text.
// ran: the line is one that ran, not a precondition: it also counts without what it wrote to.
/** @param {string} run @param {string} root @param {boolean} [ran] */
export function leaves(run, root, ran = false) {
  return leavesOf(expand(run, root), ran);
}
// Every form a command that ran counts in: with or without what it wrote to, and what it discarded.
const RAN_AS = [true, false, /** @type {const} */ ('stdout')].flatMap((writes) => [true, false].map((discards) => ({ writes, discards })));
/** @param {Command[]} all @param {boolean} ran */
function leavesOf(all, ran) {
  const out = all.filter((c, i) => !(all[i + 1] && all[i + 1].viaScript && scriptName(c.argv) === all[i + 1].viaScript));
  return [...new Set(out.flatMap((c) => (ran ? RAN_AS.map((as) => matched(c, as)) : [matched(c)]).map((w) => canonical(w).join(' '))))];
}

// Does command `a` run `b`? Same words, or the same script body (npm run x vs node scripts/x.mjs).
// Does command line `a` run all of `b`? Same words, or every simple command `b` comes down to.
/** @param {string} a @param {string} b @param {string} root */
export function runsCommand(a, b, root) {
  if (normalise(a) === normalise(b)) return true;
  const A = new Set(leaves(a, root, true));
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
  const done = new Set(leavesOf(expandCommands(cs.slice(0, at), root), true));
  const want = leaves(run, root);
  return want.length > 0 && want.every((x) => done.has(x));
}

// --- tasks ----------------------------------------------------------------------------------------

// Does the person's prompt name the kind of task a task rule is for?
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

// Does the person's prompt name the kind of task a task rule is for? Every word of the task (or of
// one of its other wordings, --also) must be in the prompt; "hot fix" also matches "hotfix".
// A team note's topics (--about 'auth, login, user session'): the phrases that bring it up. A phrase
// of only everyday words ("user", "server", "test") would come up in every session: left out.
const BROAD = new Set(['user', 'users', 'server', 'servers', 'test', 'tests', 'testing', 'app', 'api', 'data', 'code', 'file', 'files', 'page', 'pages', 'config', 'change', 'fix', 'update', 'feature', 'project', 'repo', 'service', 'frontend', 'backend', 'front', 'back', 'end', 'ui', 'side', 'web', 'memory', 'process', 'processes', 'performance', 'cache', 'database', 'db', 'queue', 'job', 'jobs', 'error', 'errors', 'log', 'logs', 'request', 'requests', 'response', 'model', 'models', 'component', 'components', 'environment', 'env']);
/** @type {Set<string>|null} */
let broadStems = null;
/** @type {Map<string, string[]>} */
const topicCache = new Map();
/** @param {string|undefined} about @returns {string[]} */
export function noteTopics(about) {
  const key = String(about || '');
  const hit = topicCache.get(key);
  if (hit) return hit;
  const broad = broadStems || (broadStems = new Set([...BROAD].flatMap((w) => taskWords(w))));
  const out = key.split(',').map((p) => p.trim()).filter((p) => p && taskWords(p).some((w) => !broad.has(w)));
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
/** @param {string} prompt @param {string|null|undefined} task @param {string|null} [also] */
export function taskMatches(prompt, task, also = '') {
  const have = wordSet(prompt);
  const phrases = [task, ...String(also || '').split(',')].map(taskWords).filter((w) => w.length);
  return phrases.some((want) => want.every((w) => have.has(w)));
}

// --- blocks ---------------------------------------------------------------------------------------

// The spellings of one forbidden command: itself, and the body of its package script when that is a
// single command (npm run reset → node scripts/reset.mjs). A script that chains several commands
// is matched by its name only, so a block never catches the harmless steps inside it.
/** @param {string} run @param {string} root */
export function spellings(run, root) {
  const top = commands(run);
  if (top.length !== 1) return top.map((c) => canonical(matched(c)));
  const out = [canonical(matched(top[0]))];
  const inner = expand(run, root).slice(1);
  if (inner.length === 1) out.push(canonical(matched(inner[0])));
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
/** @param {string} line @param {string[]} runs @param {string} root */
export function runsBlocked(line, runs, root) {
  const have = expand(line, root).map((c) => canonical(matched(c).map(inRepo(root))));
  for (const r of runs) {
    for (const want of spellings(r, root)) {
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
  return globs.find((g) => matches(g, written) || expandBraces(g).some((x) => x.replace(/\/\*\*$/, '').startsWith(written + '/'))) || null;
}

// A moment or task rule given --files applies only when the working tree has a change in them (staged,
// unstaged or new). No files, or git can't say: it applies.
/** @param {Partial<Meta>} meta @param {string} root */
export function touchesFiles(meta, root) {
  const files = (meta.files || []).filter((g) => typeof g === 'string');
  return !files.length || files.some((g) => dirty(root, g, false));
}

// The commands of a line without what isn't a word of theirs: redirects, heredocs, comments.
const NOT_WORDS = /(\\.|"(?:\\[\s\S]|[^"\\])*"|'[^']*')|(?:(?<!\S)\d+|&)?(?:>>?\|?|<<?<?-?)&?[ \t]*(?:"(?:\\.|[^"\\])*"|'[^']*'|[^\s<>|&;()'"]*)|(?<!\S)#[^\n]*/g;
/** @param {string} command */
const worded = (command) => commands(heredocs(command).text.replace(NOT_WORDS, (m, kept) => kept ?? ' '));

// The git subcommands that leave the index, HEAD and the branches alone (add, branch, config, fetch and
// remote only in some forms). Anything else — restore, reset, checkout, pull, merge, rebase, stash, rm,
// mv, an alias — may change what a later step on the line commits or sends.
const KEEPS = new Set('add blame branch cat-file check-ignore commit config count-objects describe diff fetch for-each-ref grep help log ls-files ls-remote ls-tree merge-base name-rev push reflog remote rev-list rev-parse shortlog show show-ref status tag version'.split(' '));
/** @type {Record<string, (args: string[]) => boolean>} */
const MOVES = {
  add: (args) => args.some((x) => (x.startsWith('-') && x !== '--') || /[*?[\]{}~$`]|^:/.test(x)), // only literal paths are read
  branch: (args) => args.some((x) => !/^(?:-a|-r|-v|-vv|--all|--remotes|--list|--show-current|--contains|--merged|--no-merged)$/.test(x)),
  config: (args) => !args.some((x) => /^(?:-l|--list|--get|--get-all|--get-regexp)$/.test(x)),
  fetch: (args) => args.some((x) => x.includes(':')), // a refspec that writes a branch
  remote: (args) => !!args.length && !/^(?:-v|--verbose|show|get-url)$/.test(args[0]),
};
// Commands that move a tag or a remote's branch: what a change is compared with. A tag operation counts
// whenever another command shares the line, a fetch when something follows it; alone, the command is
// the step itself. A push only moves the comparison up to what is here, so what was read holds.
/** @type {Record<string, (args: string[]) => boolean>} */
const REFS = {
  tag: (args) => args.some((x) => !/^--(?:sort|format|column)\b/.test(x)) && !args.some((x) => /^(?:-l|--list|--contains|--no-contains|--points-at|--merged|--no-merged|-n\d*|-v|--verify)(?:=|$)/.test(x)),
  fetch: (args) => !args.includes('--dry-run'),
};
// A --files condition read before the line runs isn't certain when the line first moves what it is read
// from, or changes the mode of one of the files.
/** @param {string} command @param {string[]} files @param {string} root @param {string|undefined} cwd */
function moves(command, files, root, cwd) {
  let here = cwd || root;
  const steps = worded(command);
  const shared = steps.filter((c) => !/^(?:cd|pushd)$/.test(canonical(c.argv)[0])).length > 1;
  return steps.some((c, i) => {
    const [name, sub, ...args] = canonical(c.argv);
    if (name === 'cd' || name === 'pushd') { here = path.resolve(here, sub || '.'); return false; }
    if (name === 'git') return !!sub && (!KEEPS.has(sub) || !!MOVES[sub]?.(args) || ((sub === 'tag' ? shared : i < steps.length - 1) && !!REFS[sub]?.(args)));
    if (name === 'gh') return sub === 'pr' && /^(?:checkout|merge)$/.test(args[0] || '');
    if (/^(?:bash|sh|zsh|eval)$/.test(name)) return c.argv.some((x) => /\bgit\b/.test(x)); // git inside a string
    if (name !== 'chmod') return false;
    const paths = c.argv.slice(1).filter((x) => !/^-[Rfvh]+$|^--|^(?:[0-7]{3,4}|[ugoa]*[-+=][rwxXstugo]*(?:,[ugoa]*[-+=][rwxXstugo]*)*)$/.test(x));
    return paths.some((p) => {
      if (/[$`*?[{]/.test(p)) return true;
      const r = toRel(root, here, p);
      return r !== null && !!hitsPath(r || '.', files, root);
    });
  });
}

// What a `git add` or `git commit` on a line names, read from its words. null: can't tell (-p picks by
// hand; a variable in a path; --amend; an add with -f, a glob, pathspec magic, an option not listed here,
// or nothing named).
/** @param {string[]} args @param {boolean} commit */
function namedBy(args, commit) {
  const out = { all: false, update: false, include: false, dry: false, paths: /** @type {string[]} */ ([]) };
  for (let i = 0; i < args.length; i++) {
    const x = args[i];
    if (x === '--') { out.paths.push(...args.slice(i + 1)); break; }
    if (x.startsWith('--')) {
      if (/^--(?:patch|interactive|edit|pathspec-from-file|amend)\b/.test(x)) return null;
      if (x === '--all') out.all = true;
      else if (x === '--update') out.update = true;
      else if (x === '--include') out.include = true;
      else if (x === '--dry-run') out.dry = true;
      else if (commit) { if (/^--(?:message|file|reuse-message|reedit-message|author|date|template|fixup|squash|trailer|cleanup)$/.test(x)) i++; }
      else if (!/^--(?:verbose|intent-to-add|ignore-errors|ignore-missing|sparse|chmod=.*)$/.test(x)) return null;
    } else if (x.startsWith('-') && x.length > 1) {
      for (let k = 1; k < x.length; k++) {
        const f = x[k];
        if (!commit) {
          if (f === 'A') out.all = true;
          else if (f === 'u') out.update = true;
          else if (f === 'n') out.dry = true;
          else if (f !== 'v' && f !== 'N') return null;
        } else if (f === 'p') return null;
        else if (f === 'a') out.all = true;
        else if (f === 'i') out.include = true;
        else if ('mFCct'.includes(f)) { if (k === x.length - 1) i++; break; } // the rest is its value
        else if ('Su'.includes(f)) break;
      }
    } else out.paths.push(x);
  }
  if (out.paths.some((p) => /[$`]/.test(p))) return null;
  if (!commit && (out.paths.some((p) => /[*?[\]{}~]|^:/.test(p)) || !(out.paths.length || out.all || out.update || out.dry))) return null;
  return out;
}

// The changed files under some paths, as git reads the paths from that folder (wildcards reach nested
// files, pathspec magic works). Each with its index and working tree state. null: git can't say.
/** @param {string} cwd @param {string[]} specs */
function statusRows(cwd, specs) {
  const status = git(cwd, ['status', '--porcelain', '-z', '--untracked-files=all', '--', ...specs]);
  if (status === null) return null;
  const rows = status.split('\0');
  /** @type {{ x: string, y: string, file: string }[]} */
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length < 4) continue;
    const x = rows[i][0], y = rows[i][1];
    out.push({ x, y, file: rows[i].slice(3) });
    if (x === 'R' || x === 'C') out.push({ x, y, file: rows[++i] || '' }); // where it came from
  }
  return out;
}

// A moment rule given --files, at a `git commit`: does the commit take a file under them? It takes what is
// staged, what a `git add` before it on the line will stage, tracked changes with -a, and the paths it
// names (those alone, without -i). A file the line itself writes counts. Not a commit: the working tree
// decides (touchesFiles). Can't tell: the rule applies.
/** @param {Partial<Meta>} meta @param {{ command: string, root: string, cwd?: string }} at */
export function commitTouches(meta, { command, root, cwd }) {
  const files = (meta.files || []).filter((g) => typeof g === 'string');
  if (!files.length) return true;
  /** @typedef {{ here: string, named: NonNullable<ReturnType<typeof namedBy>> }} Said */
  /** @type {{ adds: Said[], commit: Said }[]} */
  const commits = [];
  /** @type {Said[]} */
  const adds = [];
  let here = cwd || root;
  if (moves(command, files, root, cwd)) return true;
  for (const c of worded(command)) {
    if (c.argv[0] === 'cd' || c.argv[0] === 'pushd') { here = path.resolve(here, c.argv[1] || '.'); continue; }
    const [git0, sub, ...args] = canonical(c.argv);
    if (git0 !== 'git') continue;
    if (sub !== 'add' && sub !== 'commit') continue;
    if (toRel(root, here, '.') === null) return true;
    if (c.argv.some((x) => /^(?:-C|--git-dir|--work-tree)\b/.test(x))) return true; // another folder
    // The words as typed: canonical() drops the ./ git reads for itself.
    const named = namedBy(c.argv.slice(c.argv.indexOf(sub) + 1), sub === 'commit');
    if (!named) return true;
    if (named.dry) continue;
    if (sub === 'add') adds.push({ here, named }); else commits.push({ adds: [...adds], commit: { here, named } });
  }
  if (!commits.length) return touchesFiles(meta, root);
  // Written by this line, so not there to be seen yet.
  if (bashWrites(command, { root, cwd }).some((p) => hitsPath(p, files, root))) return true;
  const changed = statusRows(root, pathspecs(files));
  if (!changed) return true;
  // The changed files its paths reach. null: can't tell, also for a plain path that isn't there and that
  // git knows nothing of (the line itself may make it).
  /** @param {Said} said @returns {Set<string>|null} */
  const reached = ({ here: from, named }) => {
    const rows = named.paths.length ? statusRows(from, named.paths) : [];
    const unseen = (/** @type {string} */ p) => !/[*?[:]/.test(p) && !fs.existsSync(path.resolve(from, p)) && !statusRows(from, [p])?.length;
    return !rows || named.paths.some(unseen) ? null : new Set(rows.map((r) => r.file));
  };
  return commits.some(({ adds: before, commit: { here: from, named: commit } }) => {
    const picked = reached({ here: from, named: commit });
    const added = before.map((a) => ({ ...a.named, files: reached(a) }));
    if (!picked || added.some((a) => !a.files)) return true;
    return changed.some(({ x, y, file }) => {
      if (commit.paths.length && !commit.include) return picked.has(file);
      if (x !== ' ' && x !== '?') return true; // staged
      if ((commit.all && x !== '?' && y !== ' ') || picked.has(file)) return true;
      return added.some((a) => (!a.update || x !== '?') && (a.paths.length ? !!a.files?.has(file) : a.all || a.update));
    });
  });
}

// The options of `git push` that change neither what is sent nor where (a value in the same word).
const PUSH_FLAG = /^(?:-[ufvqn46]+|--(?:set-upstream|force|force-with-lease(?:=.*)?|force-if-includes|no-force-with-lease|no-force-if-includes|verify|no-verify|verbose|quiet|progress|no-progress|dry-run|atomic|no-atomic|porcelain|follow-tags|no-follow-tags|thin|no-thin|signed(?:=.*)?|no-signed|push-option=.*|ipv4|ipv6))$/;

// What a `git push` is compared with: the remote's branch each refspec names (origin HEAD:main →
// origin/main), else where a bare push goes (@{push}), else, with no upstream, where the change began.
// null: can't tell.
/** @param {string} root @param {string[]} args @param {string|null} on */
function pushBases(root, args, on) {
  const said = [];
  for (const x of args) {
    if (!x.startsWith('-')) said.push(x);
    else if (!PUSH_FLAG.test(x)) return null;
  }
  // Settings that send more than the line says.
  if (/^remote\.|^push\.default matching$/m.test(git(root, ['config', '--get-regexp', '^(push\\.default|remote\\..*\\.(push|mirror))$']) || '')) return null;
  const [remote, ...refs] = said;
  const at = (/** @type {string} */ ref) => git(root, ['rev-parse', '--verify', '-q', ref]);
  if (refs.length) {
    const bases = refs.map((r) => {
      const [from, to] = r.replace(/^\+/, '').split(':');
      const src = from.replace(/^refs\/heads\//, '');
      const dst = (to ?? (src === 'HEAD' ? on || '' : src)).replace(/^refs\/heads\//, '');
      return (src === 'HEAD' || src === on) && dst ? at(`refs/remotes/${remote}/${dst}`) : null;
    });
    return bases.every(Boolean) ? bases : null;
  }
  const goes = git(root, ['rev-parse', '--symbolic-full-name', '@{push}']);
  if (goes) return !remote || goes.startsWith(`refs/remotes/${remote}/`) ? [goes] : null;
  if (remote || at('@{u}')) return null;
  const base = changeBase(root);
  return base ? [base] : null;
}

// A moment rule given --files, at a `git push`: does the push send a change under them? It sends the
// commits its destination doesn't have (pushBases) and what a commit before it on the line takes; what
// stays uncommitted isn't sent. Another ref, commits brought in on the line, or nothing to compare with:
// the rule applies.
/** @param {Partial<Meta>} meta @param {{ command: string, root: string, cwd?: string }} at */
export function pushTouches(meta, { command, root, cwd }) {
  const files = (meta.files || []).filter((g) => typeof g === 'string');
  if (!files.length) return true;
  const on = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  if (moves(command, files, root, cwd)) return true;
  let here = cwd || root, committed = false, commits = false;
  /** @type {(string|null)[]} */
  const bases = [];
  for (const c of worded(command)) {
    if (c.argv[0] === 'cd' || c.argv[0] === 'pushd') { here = path.resolve(here, c.argv[1] || '.'); continue; }
    const [git0, sub, ...args] = canonical(c.argv);
    if (git0 !== 'git') continue;
    if (sub === 'commit') committed = true;
    if (sub !== 'push') continue;
    if (toRel(root, here, '.') === null) return true;
    if (c.argv.some((x) => /^(?:-C|--git-dir|--work-tree)\b/.test(x))) return true; // another folder
    const to = pushBases(root, args, on);
    if (!to) return true;
    bases.push(...to);
    commits ||= committed;
  }
  if (commits && commitTouches(meta, { command, root, cwd })) return true;
  if (!bases.length) return true; // no push read on the line
  return bases.some((base) => {
    // -c: a merge commit counts for what it changed itself (a resolved conflict), not for what it brought in.
    const sent = git(root, ['log', '-c', '--name-only', '--format=', `${base}..HEAD`, '--', ...pathspecs(files)]);
    return sent === null || sent.length > 0;
  });
}

// Where the change a task is about begins: on the default branch itself, the last tag; on another branch,
// where it left the default branch (nothing of its own: HEAD, so only what is uncommitted counts). null:
// can't tell (no default branch, no tag, a detached HEAD that left nothing).
/** @param {string} root */
function changeBase(root) {
  const head = git(root, ['rev-parse', '--verify', '-q', 'HEAD']);
  const origin = git(root, ['symbolic-ref', '-q', 'refs/remotes/origin/HEAD']);
  const main = [origin, 'refs/remotes/origin/main', 'refs/remotes/origin/master', 'refs/heads/main', 'refs/heads/master', 'refs/heads/trunk', 'refs/heads/develop']
    .find((r) => r && git(root, ['rev-parse', '--verify', '-q', r]) !== null);
  if (!main) return null;
  const on = git(root, ['symbolic-ref', '--short', '-q', 'HEAD']);
  if (on === main.replace(/^refs\/(?:heads|remotes\/origin)\//, '')) {
    const tag = git(root, ['describe', '--tags', '--abbrev=0']);
    return tag ? `refs/tags/${tag}` : null;
  }
  const fork = git(root, ['merge-base', 'HEAD', main]);
  return fork && (on || fork !== head) ? fork : null;
}

// A task rule given --files is about the whole change, not one commit: committed since it began
// (changeBase) or not committed yet. Nothing to compare with, or git can't say: it applies.
/** @param {Partial<Meta>} meta @param {{ root: string, command?: string, cwd?: string }} at */
export function changeTouches(meta, { root, command = '', cwd }) {
  const files = (meta.files || []).filter((g) => typeof g === 'string');
  if (!files.length || files.some((g) => dirty(root, g, false))) return true;
  if (command && (moves(command, files, root, cwd) || bashWrites(command, { root, cwd }).some((p) => hitsPath(p, files, root)))) return true;
  const base = changeBase(root);
  const out = base ? git(root, ['diff', '--name-only', base, 'HEAD', '--', ...pathspecs(files)]) : null;
  return out === null || out.length > 0;
}

/** @param {string} root @param {string} glob @param {boolean} ignored */
function dirty(root, glob, ignored) {
  const out = git(root, ['status', '--porcelain', '--untracked-files=all', ...(ignored ? ['--ignored'] : []), '--', ...pathspecs([glob])]);
  return out === null ? true : out.length > 0; // can't tell: assume it would
}
