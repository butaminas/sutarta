// @ts-check
// Which repos a file or a command reaches, and where a memory for other repos is kept.
//
// Rules apply in the repo a file belongs to (repos.js), whatever repo the session was opened in: an edit
// of ../submodule-b/src/x.js from submodule-a is checked against submodule-b's rules, with paths
// relative to submodule-b, and against the rules of every repo around it (a path rule of main on
// packages/submodule-b/** still covers it). A command is split into what runs where: `cd x &&`,
// `npm --prefix x`, `pnpm --filter <package>`, `git -C x`, `git submodule foreach '…'`, and a script
// path in another repo each move a part of it there.
//
// A memory for other repos (sutarta remember --repos) is kept in a shared space (a room) that lists
// every repo it is for. When no one room lists them all, it is split per repo, one part per room, the
// parts linked by `link`. A repo that no room this machine can read lists is left out, and said.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { teamConfig, manifest, repoMatch, repoKey } from './team.js';

/** @import { EnvEntry, EnvValue, Memory, Meta, Project, ReachedRepo, RepoFacts, ReposEntry } from './types.js' */
/** @import { Env } from './host.js' */
/** @import { SendResult, Transport } from './transports/index.js' */
/** A shared space this machine can read. @typedef {{ id: string, url: string, kind: 'git'|'folder', name: string, dir: string, transport: Transport, repos: Record<string, ReposEntry> }} ReadableRoom */
/** What --repos names. @typedef {{ names: string[], self?: boolean, all?: boolean, error?: undefined }} ReposSpec */
/** One room's part of a memory: the repos it is for there, and this repo's name (or key). @typedef {{ room: ReadableRoom, names: string[], home: string|null }} PlanPart */
/** left: the repos no readable room lists; shared: shared_delivery is on. @typedef {{ parts: PlanPart[], left: string[], shared?: boolean, error?: undefined }} Plan */
/** tie: the person has to say which room. @typedef {{ error: string, rooms: string[], tie?: boolean }} NoPlan */
/** A piece of a command line and the folder it runs in. every: in every package there. @typedef {{ dir: string, text: string, every?: boolean }} Part */
import { transportFor } from './transports/index.js';
import { repoChain, chainOf, identityOf, submodules, realish } from './repos.js';
import { splitCommands, simple, expand, matched, scriptName } from './shell.js';
import { canonical, covers, spellings } from './rules.js';
import { Store, roomYes, messageOf, readMemory, shortHash } from './store.js';
import { walkScope } from './walk.js';
import { sharedDelivery } from './delivery.js';
import { parse } from './frontmatter.js';

// --- rooms ------------------------------------------------------------------------------------------

// The shared spaces this machine can read: [{ id, url, kind, name, dir, transport, repos }]. name:
// repos.json's "name", else the last part of its location.
/** @param {string|null} data @param {Env} env @returns {ReadableRoom[]} */
export function rooms(data, env) {
  if (!data) return [];
  const cfg = teamConfig(env, { dataRoot: data });
  if (!cfg || cfg.error !== undefined) return [];
  /** @type {ReadableRoom[]} */
  const out = [];
  for (const t of cfg.teams) {
    try {
      const transport = transportFor(t, data);
      if (!transport.ready()) continue;
      const m = manifest(transport.dir);
      const fallback = (t.url.replace(/\/+$/, '').split(/[/:]/).pop() || '').replace(/\.git$/, '').toLowerCase();
      out.push({ id: t.id, url: t.url, kind: t.kind, name: m.name || fallback, dir: transport.dir, transport, repos: m.repos });
    } catch { /* one unreadable room never hides the others */ }
  }
  return out;
}
// Whether the person has said yes to keeping memories in this room on this machine (a folder never
// leaves the machine: always).
/** @param {string} data @param {ReadableRoom} room */
export const roomAccepted = (data, room) => !room.transport.leavesMachine || roomYes(data, room.id);

// --- what runs where --------------------------------------------------------------------------------

/** @param {string} x */
const q = (x) => (/^[\w@%+=:,./-]+$/.test(x) ? x : `'${String(x).replace(/'/g, "'\\''")}'`);
const PM = new Set(['npm', 'pnpm', 'yarn', 'bun']);

// A command line as parts: [{ dir, text }], each simple command with the folder it runs in and its
// text as typed there. `cd x` moves the rest of its subshell (or of the line); --prefix, -C, --filter
// move one command; `git submodule foreach '<cmd>'` runs <cmd> in each initialised submodule;
// `bash -c '<cmd>'` runs <cmd> here. A command that runs in every workspace package (pnpm -r, npm
// --workspaces, yarn workspaces foreach, turbo without a filter), or in a folder named by a variable,
// a command substitution or a glob, is a part in every repo the folder reaches.
/** A folder, or somewhere unknown under one. @typedef {{ at: string, unknown: boolean }} Place */
/** @param {string} x */
const unknownDir = (x) => /[$`*?[]/.test(String(x));
// opts.data: the data folder (its identity cache spares git a run per repo).
/** @param {string[]} argv */
export const shellC = (argv) => argv.findIndex((x, i) => i > 0 && /^-[A-Za-z]*c[A-Za-z]*$/.test(x));
/** @param {string} line @param {string} cwd @param {number} [depth] @param {{ data?: string|null }} [opts] @returns {Part[]} */
export function partsOf(line, cwd, depth = 0, opts = {}) {
  /** @type {Part[]} */
  const out = [];
  // A command substitution is not a subshell that moves anything: its command is a part where the
  // line starts, and the line keeps a placeholder (a folder named by one is unknown).
  let rest = String(line);
  /** @type {RegExpExecArray|null} */
  let m;
  const SUB = /\$\(([^()]*)\)|`([^`]*)`/;
  for (let n = 0; n < 8 && (m = SUB.exec(rest)); n++) {
    if (depth < 3) out.push(...partsOf(m[1] ?? m[2], cwd, depth + 1, opts));
    rest = rest.slice(0, m.index) + '$SUB' + rest.slice(m.index + m[0].length);
  }
  line = rest;
  // One frame per open subshell: its folder, the one before it (cd -) and pushd's pile. Two subshells
  // next to each other, (cd a && x) && (cd b && y), are two: the second starts where the line was.
  /** @type {{ id: number, dir: Place, prev: Place|null, pile: Place[] }[]} */
  const frames = [{ id: 0, dir: { at: cwd, unknown: false }, prev: null, pile: [] }];
  const everywhere = (/** @type {string} */ from, /** @type {string} */ text) => {
    const roots = new Set();
    for (const f of nearby(from, opts.data || null, 50)) if (!roots.has(f.root)) { roots.add(f.root); out.push({ dir: f.root, text, every: true }); }
  };
  for (const seg of segments(line)) {
    const open = [0, ...seg.open];
    while (frames.length > open.length || frames[frames.length - 1].id !== open[frames.length - 1]) frames.pop();
    while (frames.length < open.length) { const o = frames[frames.length - 1]; frames.push({ ...o, id: open[frames.length], pile: [...o.pile] }); }
    const at = frames[frames.length - 1];
    const go = (/** @type {Place|undefined} */ dir) => { if (dir) { at.prev = at.dir; at.dir = dir; } };
    const where = at.dir, here = where.at;
    const { argv, redirects } = simple(seg.text);
    if (!argv.length && !redirects.length) continue;
    if (!argv.length) argv.push(':');
    if (argv[0] === 'cd' || argv[0] === 'pushd') {
      // A folder that can't be read stays unknown until an absolute one: `cd $X && cd src` is anywhere.
      const to = argv.slice(1).find((x) => x === '-' || !x.startsWith('-'));
      if (to === '-') { if (at.prev) go(at.prev); continue; }
      if (argv[0] === 'pushd') { if (to) at.pile.push(where); else if (at.pile.length) { const d = at.pile.pop(); at.pile.push(where); go(d); } }
      if (to) {
        go(unknownDir(to) ? { at: here, unknown: true }
          : where.unknown && !path.isAbsolute(to) ? where : { at: path.resolve(here, to), unknown: false });
      }
      continue;
    }
    if (argv[0] === 'popd') { go(at.pile.pop()); continue; }
    // sh -c, bash -lc, zsh -ec …: the command string, routed like any other line.
    const ci = /^(ba|z|da|k)?sh$/.test(path.basename(argv[0])) ? shellC(argv) : -1;
    if (depth < 3 && ci > 0 && argv[ci + 1]) {
      if (where.unknown) { everywhere(here, argv[ci + 1]); continue; }
      out.push(...partsOf(argv[ci + 1], here, depth + 1, opts));
      continue;
    }
    let anywhere = where.unknown ? here : null;
    let dir = here, a = [...argv];
    const take = (/** @type {number} */ i, n = 2) => { const v = a[i + 1]; a.splice(i, n); return v; };
    const moveTo = (/** @type {string} */ x) => { if (unknownDir(x)) anywhere = here; else dir = path.resolve(here, x); };
    const before = a.length;
    if (PM.has(a[0])) {
      for (let i = 1; i < a.length; i++) {
        const m = /^--(?:prefix|dir|cwd)=(.*)$/.exec(a[i]);
        if (m) { moveTo(m[1]); a.splice(i, 1); i--; continue; }
        if (['--prefix', '--dir', '--cwd', '-C'].includes(a[i]) && a[i + 1]) { moveTo(take(i)); i--; continue; }
        if (a[i] === '-r' || a[i] === '--recursive' || a[i] === '-ws' || a[i] === '--workspaces' || (a[0] !== 'npm' && a[i] === '--parallel')) { anywhere = here; a.splice(i, 1); i--; continue; }
        const f = /^--(?:filter|workspace)=(.*)$/.exec(a[i]);
        const named = f ? f[1] : ((a[i] === '--filter' || a[i] === '-F' || (a[0] === 'npm' && (a[i] === '-w' || a[i] === '--workspace'))) && a[i + 1] ? take(i) : null);
        if (named != null) {
          if (f) a.splice(i, 1);
          i--;
          const p = unknownDir(named) || named.includes('...') ? null : packageDir(here, named);
          if (p) dir = p; else anywhere = here;
          continue;
        }
        if (a[0] === 'yarn' && a[i] === 'workspace' && a[i + 1]) { const p = packageDir(here, a[i + 1]); if (p) dir = p; a.splice(i, 2); i--; continue; }
        // yarn v1: yarn workspaces run <script>.
        if (a[0] === 'yarn' && a[i] === 'workspaces' && a[i + 1] === 'run') { a.splice(i, 1); anywhere = here; i--; continue; }
        if (a[0] === 'yarn' && a[i] === 'workspaces' && a[i + 1] === 'foreach') {
          a.splice(i, 2);
          while (a[i] && /^-/.test(a[i])) a.splice(i, 1);
          anywhere = here; i--; continue;
        }
      }
    } else if (a[0] === 'turbo' || a[0] === 'lerna' || a[0] === 'nx') {
      // turbo [run] <task…>, lerna run <script>, nx run-many -t <target…> / nx affected -t … /
      // nx run <project>:<target>: each task's script in each package (a --filter, --scope or
      // --projects naming one package moves it there).
      const valueOf = (/** @type {RegExp} */ re) => { const k = a.findIndex((x) => re.test(x)); return k < 0 ? null : (a[k].includes('=') ? a[k].split('=').slice(1).join('=') : a[k + 1]); };
      const named = valueOf(/^--(?:filter|scope|projects?)(=|$)/);
      /** @type {string[]} */
      let tasks = [];
      if (a[0] === 'nx') {
        const t = valueOf(/^(?:-t|--targets?)(=|$)/);
        if (t) tasks = t.split(',');
        else if (a[1] === 'run' && /:/.test(a[2] || '')) tasks = [a[2].split(':')[1]];
      } else {
        const skip = new Set();
        a.forEach((x, k) => { if (/^--(?:filter|scope)$/.test(x)) skip.add(k + 1); });
        tasks = a.slice(1).filter((x, k) => !/^-/.test(x) && x !== 'run' && !skip.has(k + 1));
        if (a[0] === 'lerna') tasks = tasks.slice(0, 1);
      }
      const nxProject = a[0] === 'nx' && a[1] === 'run' && /:/.test(a[2] || '') ? a[2].split(':')[0] : null;
      const one = named && !named.includes(',') ? named : nxProject;
      const p = one && !unknownDir(one) && !one.includes('...') ? packageDir(here, one) : null;
      if (p) dir = p; else anywhere = here;
      tasks = tasks.length ? tasks : ['build'];
      for (const t of tasks.slice(1)) { if (anywhere) everywhere(anywhere, `npm run ${q(t)}`); else out.push({ dir, text: `npm run ${q(t)}` }); }
      a = ['npm', 'run', tasks[0]];
    } else if (a[0] === 'git' || a[0] === 'make') {
      for (let i = 1; i < a.length && /^-/.test(a[i]); i++) {
        if (a[i] === '-C' && a[i + 1]) { const x = take(i); if (unknownDir(x)) anywhere = here; else dir = path.resolve(dir, x); i--; }
      }
      if (a[0] === 'git' && a[1] === 'submodule' && a[2] === 'foreach' && depth < 2) {
        const inner = a.slice(3).filter((x) => x !== '--recursive' && x !== '-q' && x !== '--quiet').join(' ');
        const top = chainOf(dir)[0] || dir;
        for (const s of submodules(top)) if (s.initialised) out.push(...partsOf(inner, path.join(top, s.path), depth + 1, opts));
        continue;
      }
    }
    // As typed, unless an option that moved it was taken out (its redirections stay with the line as a whole).
    const text = a.length === before && a[0] === argv[0] ? seg.text : a.map(q).join(' ');
    if (anywhere) { everywhere(anywhere, text); continue; }
    out.push({ dir, text });
    // An argument that is a path into another repo (a script, a file sed edits, a redirection glued
    // to its file, an --option=path) is also a part there, with that path as it is written from that
    // repo's root.
    const home = chainOf(dir)[0] || null;
    /** @type {Map<string, [string, string][]>} */
    const elsewhere = new Map();
    [...a, ...redirects.map((r) => r.target)].forEach((raw) => {
      const x = raw.replace(/^--?[\w-]+=/, '');
      if (!x.includes('/') || /^-|^[a-z]+:\/\//i.test(x)) return;
      const abs = path.resolve(dir, x);
      const r = chainOf(abs)[0];
      if (!r || r === home) return;
      const subs = elsewhere.get(r) || [];
      elsewhere.set(r, subs);
      subs.push([x, path.relative(r, realOr(abs)) || '.']);
    });
    for (const [r, subs] of elsewhere) {
      let t = text;
      for (const [x, rel] of subs) t = t.replace(x, rel);
      out.push({ dir: r, text: t });
    }
  }
  return out;
}
// A block's command, reached from another folder of its own repo: npm --prefix packages/x run reset,
// pnpm --filter @acme/x reset, cd packages && node x/scripts/reset.js. A block that names no package
// covers the command in every package, as `cd packages/x && …` always did; one that names a package
// (npm --prefix packages/x run reset) covers it there, however the call gets there. → the run it hits.
// Whether a block's command names a folder of its own repo (a package): then only partsBlocked can tell.
/** @param {string} run @param {string} root */
export function namesPackage(run, root) {
  const top = realish(root), parts = partsOf(run, top);
  return parts.length > 0 && parts.every((p) => { const d = realish(p.dir); return !p.every && d !== top && chainOf(d)[0] === top; });
}
/** @param {Part[]} parts @param {string[]} runs @param {string} root */
export function partsBlocked(parts, runs, root) {
  if (!parts.length) return null;
  const top = realish(root);
  // The same command as it is written from the repo's root.
  const fromRoot = (/** @type {string[]} */ argv, /** @type {string} */ dir) => argv.map((x, i) => {
    if (!i || /^-/.test(x)) return x;
    const abs = path.resolve(dir, x);
    return abs.startsWith(top + path.sep) && fs.existsSync(abs) ? path.relative(top, abs) : x;
  });
  const have = parts.map((p) => {
    const dir = realish(p.dir);
    const argvs = expand(p.text, dir).map((c) => canonical(matched(c)));
    return { dir, every: !!p.every, argvs, rooted: dir === top ? argvs : argvs.map((a) => canonical(fromRoot(a, dir))) };
  });
  for (const r of runs) {
    for (const w of partsOf(r, top)) {
      const dir = realish(w.dir), named = dir !== top && !w.every;
      for (const want of spellings(w.text, dir)) {
        if (!want.length) continue;
        const rooted = named ? canonical(fromRoot(want, dir)) : want;
        for (const h of have) {
          if ((!named || h.every || h.dir === dir) && h.argvs.some((a) => covers(a, want))) return r;
          if (!scriptName(want) && h.rooted.some((a) => covers(a, rooted))) return r;
        }
      }
    }
  }
  return null;
}
/** @param {string} p */
function realOr(p) { try { return fs.realpathSync(p); } catch { return realish(p); } }

// Simple commands with the subshells open around each, by number ("(cd x && y); (z)": y in [1], z in [2]).
/** @param {string} line */
function segments(line) {
  /** @type {{ text: string, open: number[] }[]} */
  const out = [];
  /** @type {number[]} */
  const open = [];
  let count = 0;
  for (const raw of String(line).split(/(?=\()|(?<=\))/)) {
    // Parentheses alone change the level; what is between them is split as usual.
    let s = raw;
    while (s.trimStart().startsWith('(')) { open.push(++count); s = s.trimStart().slice(1); }
    let close = 0;
    while (s.trimEnd().endsWith(')') && (s.match(/\(/g) || []).length < (s.match(/\)/g) || []).length) { close++; s = s.trimEnd().slice(0, -1); }
    for (const seg of splitCommands(s)) out.push({ text: seg.text, open: [...open] });
    open.length = Math.max(0, open.length - close);
  }
  return out;
}

// The folder of the workspace package with this name (pnpm --filter @acme/x), looked for in the
// packages of the workspace around `from`.
/** @param {string} from @param {string} name */
function packageDir(from, name) {
  name = String(name).replace(/^\.\//, '');
  if (name.startsWith('.') || name.startsWith('/')) return path.resolve(from, name);
  for (let d = from; ; d = path.dirname(d)) {
    for (const group of ['packages', 'apps', 'libs', 'services', '.']) {
      let entries = [];
      try { entries = fs.readdirSync(path.join(d, group), { withFileTypes: true }); } catch { continue; }
      for (const e of entries) {
        if (!e.isDirectory() && !e.isSymbolicLink()) continue;
        try { if (JSON.parse(fs.readFileSync(path.join(d, group, e.name, 'package.json'), 'utf8')).name === name) return path.join(d, group, e.name); } catch { /* not a package */ }
      }
    }
    if (path.dirname(d) === d) return null;
  }
}

// --- the repos a session reaches -------------------------------------------------------------------

// The repos a session reaches, for prompts and its start line: the repos around its folder, the
// initialised submodules of each, and the repos linked or checked out inside it (an orchestrator repo
// with links to the checkouts it runs; a folder of checkouts). At most `max`, nearest first.
// [{ root (real), key, via (the path the session reaches it by) }].
/** @param {string} root @param {string|null} [data] @param {number} [max] @returns {ReachedRepo[]} */
export function nearby(root, data = null, max = 12) {
  /** @type {ReachedRepo[]} */
  const out = [];
  const seen = new Set();
  const add = (/** @type {RepoFacts|undefined} */ f, /** @type {string|undefined} */ via = undefined) => {
    if (!f || !f.root || out.length >= max) return;
    const id = f.key || `path:${f.root}`;
    if (seen.has(id)) return;
    seen.add(id); out.push({ ...f, via: via || f.root });
  };
  const chain = repoChain(root, data);
  chain.forEach((f) => add(f));
  for (const f of chain) for (const s of submodules(f.root, data)) if (s.initialised) add(identityOf(path.join(f.root, s.path), data), path.join(f.root, s.path));
  for (const p of linkedRepos(root)) add(repoChain(p, data)[0], p);
  return out;
}
// Repos inside a folder, two levels down: links to a checkout, and checkouts that are no submodule.
// Never from the home folder or / (their children are Documents, cloud storage, network volumes); one
// level when the folder isn't in a git work tree (a folder of checkouts); never onto another device.
/** @param {string} root @param {number} [depth] @param {string} [home] */
export function linkedRepos(root, depth = 2, home = os.homedir()) {
  /** @type {string[]} */
  const out = [];
  if (!root) return out;
  let real = root;
  /** @type {number|null} */
  let dev = null;
  try { real = fs.realpathSync(root); dev = fs.statSync(real).dev; } catch { return out; }
  const h = (() => { try { return fs.realpathSync(home); } catch { return home; } })();
  if (real === h || path.dirname(real) === real) return out;
  if (walkScope(real, home) !== 'tree') depth = Math.min(depth, 1);
  const sameDev = (/** @type {string} */ p) => { try { return fs.statSync(p).dev === dev; } catch { return false; } };
  const walk = (/** @type {string} */ d, /** @type {number} */ left) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries.slice(0, 300)) {
      if (e.name === '.git' || e.name === 'node_modules' || (e.name.startsWith('.') && !e.isSymbolicLink())) continue;
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) { try { if (sameDev(p) && fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, '.git'))) out.push(p); } catch { /* a broken link */ } continue; }
      if (!e.isDirectory() || !sameDev(p)) continue;
      if (fs.existsSync(path.join(p, '.git'))) out.push(p);
      else if (left > 1) walk(p, left - 1);
    }
  };
  walk(root, depth);
  return out;
}

// --- where a memory for other repos goes ----------------------------------------------------------

// What `--repos` names: 'this' (the repo the session is in), 'all' (every repo of the rooms that list
// it), or names as the rooms list them. → { names, all } | { error }.
/** @param {string} spec @returns {ReposSpec|{ error: string }} */
export function parseRepos(spec) {
  const s = String(spec || '').trim();
  if (!s) return { error: "--repos needs this, all, or repo names as the shared space lists them (comma-separated)" };
  if (s === 'this') return { names: [], self: true };
  if (s === 'all') return { names: [], all: true };
  const names = s.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  const bad = names.find((n) => !/^[a-z0-9._-]{1,40}$/.test(n) && n !== 'this');
  if (bad) return { error: `--repos '${bad}' is not a repo name (letters, digits, . _ -)` };
  return { names: [...new Set(names)], self: names.includes('this') };
}

// The plan for keeping one memory: { parts: [{ room, names, home }], left: [names], said } | { error, rooms }.
// home: this repo as the room knows it (its name, or its key when the room doesn't list it).
// pick: the person's earlier choice of room for this set of repos ({ "<names>": roomName }).
/**
 * @param {{ data: string|null, env: Env, project: Project, spec: ReposSpec, room?: string|string[]|null, pick?: Record<string, string> }} input
 * @returns {Plan|NoPlan}
 */
export function planRooms({ data, env, project, spec, room = null, pick = {} }) {
  const all = rooms(data, env);
  // --room, once or more (or comma-separated): the rooms the person chose, one per tie.
  const want = room ? [room].flat().flatMap((x) => x.split(',')).map((x) => x.trim()).filter(Boolean) : [];
  room = want.length ? want.join(', ') : null;
  const key = repoKey(project);
  const homeName = (/** @type {ReadableRoom} */ r) => (key ? repoMatch(r.dir, key)?.name || null : null);
  const mine = all.flatMap((r) => { const name = homeName(r); return name ? [{ r, name }] : []; });
  let names = [...spec.names.filter((n) => n !== 'this')];
  if (spec.self) {
    if (!mine.length) return { error: "this repo isn't listed in a shared space this machine reads, so a memory for it stays here: leave out --repos", rooms: all.map((r) => r.name) };
    names.push(mine[0].name);
  }
  const shared = sharedDelivery(env);
  if (spec.all && !shared) {
    if (!mine.length) return { error: "--repos all means every repo of the shared space this repo is in, and no shared space this machine reads lists it", rooms: all.map((r) => r.name) };
    const one = want.length ? mine.find((x) => want.includes(x.r.name)) : mine.length === 1 ? mine[0] : null;
    if (!one) return { error: `--repos all: this repo is in ${mine.map((x) => x.r.name).join(' and ')}; say which with --room <name>, or name the repos`, rooms: mine.map((x) => x.r.name) };
    return { parts: [{ room: one.r, names: ['*'], home: one.name }], left: [] };
  }
  if (spec.all) {
    // The shared space this repo is in. A folder none lists (an orchestrator's) means the one this
    // machine has said yes to, when there is only one.
    const yes = data ? all.filter((r) => roomAccepted(data, r)) : [];
    const cands = mine.length ? mine : (yes.length ? yes : all).map((r) => ({ r, name: key }));
    if (!cands.length) return { error: '--repos all means every repo of a shared space, and this machine reads none (the person names one: sutarta shared use <folder or git URL>)', rooms: [] };
    const one = want.length ? cands.find((x) => want.includes(x.r.name)) : cands.length === 1 ? cands[0] : null;
    if (!one) return { error: `--repos all: ${mine.length ? 'this repo is in' : 'no shared space lists this folder, and there are'} ${cands.map((x) => x.r.name).join(' and ')}; say which with --room <name>, or name the repos`, rooms: cands.map((x) => x.r.name), tie: true };
    return { parts: [{ room: one.r, names: ['*'], home: one.name }], left: [], shared };
  }
  names = [...new Set(names)];
  const listing = (/** @type {string} */ n) => all.filter((r) => Object.hasOwn(r.repos, n));
  const left = names.filter((n) => !listing(n).length);
  names = names.filter((n) => listing(n).length);
  if (!names.length) return { error: `no shared space this machine reads lists ${left.join(', ')}. The repos they list: ${[...new Set(all.flatMap((r) => Object.keys(r.repos)))].slice(0, 30).join(', ') || 'none'}. Map the person's words to these names, or ask them which repos they meant; don't drop repos to get past this`, rooms: all.map((r) => r.name) };
  const home = (/** @type {ReadableRoom} */ r) => homeName(r) || key;
  // One room for all of them: the one asked for, the one picked before, the only one, or the one
  // whose repos are a strict subset of every other candidate's. In a split, the same per repo: --room
  // settles only the repos it lists, and a pick is remembered per repo (and per set).
  const covering = all.filter((r) => names.every((n) => Object.hasOwn(r.repos, n)));
  // The narrowest room comes before an earlier pick: a pick only settles a real tie.
  /** @type {(cands: ReadableRoom[], label: string, k: string) => { r: ReadableRoom, error?: undefined } | NoPlan} */
  const choose = (cands, label, k) => {
    if (want.length) { const r = cands.find((x) => want.includes(x.name)); if (r) return { r }; }
    if (cands.length === 1) return { r: cands[0] };
    const sub = cands.filter((c) => cands.every((o) => o === c || (Object.keys(c.repos).every((n) => Object.hasOwn(o.repos, n)) && Object.keys(c.repos).length < Object.keys(o.repos).length)));
    if (sub.length === 1) return { r: sub[0] };
    const prev = pick[k];
    const picked = prev ? cands.find((x) => x.name === prev) : null;
    if (picked) return { r: picked };
    if (room) return { error: `--room ${room} doesn't list ${label}; the rooms that do: ${cands.map((x) => x.name).join(', ')} (give --room once for each tie)`, rooms: cands.map((x) => x.name), tie: true };
    return { error: `more than one shared space lists ${label}: ${cands.map((x) => x.name).join(', ')}. Ask the person which; then run this again with --room <name>`, rooms: cands.map((x) => x.name), tie: true };
  };
  if (covering.length && (!want.length || covering.some((r) => want.includes(r.name)))) {
    const c = choose(covering, names.join(', '), names.slice().sort().join(','));
    if (c.error !== undefined) return c;
    return { parts: [{ room: c.r, names, home: home(c.r) }], left };
  }
  // Split: each repo in the room that lists it (the same tie rules, per repo).
  /** @type {Map<string, PlanPart>} */
  const by = new Map();
  for (const n of names) {
    const c = choose(listing(n), n, n);
    if (c.error !== undefined) return c;
    const part = by.get(c.r.id) || { room: c.r, names: [], home: home(c.r) };
    by.set(c.r.id, part);
    part.names.push(n);
  }
  const unused = want.filter((w) => ![...by.values()].some((p) => p.room.name === w));
  if (unused.length) {
    room = unused.join(', ');
    return { error: `--room ${room} doesn't list ${names.join(', ')}; the rooms that do: ${[...new Set(names.flatMap((n) => listing(n).map((x) => x.name)))].join(', ')}`, rooms: all.map((x) => x.name) };
  }
  return { parts: [...by.values()], left, shared };
}

// What links the parts of one split memory.
export const newLink = () => crypto.randomBytes(4).toString('hex');

// "Applies in: …" for the person: where a memory applies and where it is kept.
/** @param {Plan} plan */
export function appliesLine(plan) {
  // A room that doesn't list the repo it was said in gets that repo's key with the memory: said.
  const said = (/** @type {PlanPart} */ p) => (p.home && !Object.hasOwn(p.room.repos || {}, p.home) ? `, which will show it was said in ${String(p.home).split('/').pop()}` : '');
  const where = plan.parts.map((p) => `${p.names.includes('*') ? `every repo ${p.room.name} lists` : p.names.join(', ')}${plan.parts.length > 1 || p.room ? ` (kept in ${p.room.name}${said(p)})` : ''}`);
  const left = plan.left.length ? ` Left out: ${plan.left.join(', ')} (no shared space you can read lists ${plan.left.length > 1 ? 'them' : 'it'}).` : '';
  // Where it was said, when that isn't simply where it applies (and not said above already).
  const home = plan.parts.find((p) => p.home)?.home;
  const from = home ? String(home).split('/').pop() || '' : '';
  const plain = from && !plan.parts.some((p) => said(p)) && !(plan.parts.length === 1 && plan.parts[0].names.join() === from);
  return `Applies in: ${where.join('; ')}.${plan.shared && plain ? ` Said in: ${from}.` : ''}${left}`;
}

// --- writing to a room --------------------------------------------------------------------------------

// A store over a room's memories (for writing a memory for other repos there, or ending one).
/** @param {{ id: string, dir: string, transport: Transport }} room @param {{ data: string, project: Project, envValues?: EnvEntry[], hostName?: string|null }} opts */
export function roomStore(room, { data, project, envValues = [], hostName = null }) {
  const s = new Store({ data, project, envValues, guardValues: envValues, hostName, memDir: path.join(room.dir, 'memories'), lockDir: room.transport.lockPath, lockStaleMs: room.transport.lockStaleMs || 10000, indexDir: path.join(data, 'cache'), indexName: room.id });
  s.shared = true;
  return s;
}
// After a write to a room: committed, and (git) pushed now. → '' or why it isn't shared yet.
/** @param {{ transport: Transport }} room @param {string} what @param {EnvValue[]} [envValues] */
export function sendRoom(room, what, envValues = []) {
  /** @type {SendResult} */
  let r;
  try { r = room.transport.record(`sutarta: ${what}`, { envValues, wait: true }); } catch (e) { r = { error: messageOf(e) }; }
  if (r.error) { try { room.transport.sendLater(); } catch { /* next session */ } return ` (not sent yet: ${r.error}; sent at the next session start)`; }
  if (!room.transport.leavesMachine) return '';
  const p = room.transport.send({ envValues });
  return p.error ? ` (the push failed: ${p.error}; it is retried at the next session start)` : '';
}

// --paths and --files written from this repo, made per repo: a glob that leads into another repo
// (../submodule-b/src/**, packages/submodule-b/src/**, a link) becomes `<name>:<glob from its root>`;
// one that stays in this repo is kept as written and applies in every repo in scope. → { globs } or
// { error }. names: the repos in scope (or ['*']); nameOf(key): that repo's name in the rooms.
/** @param {string[]} globs @param {{ root: string, names: string[], nameOf: (key: string|null) => string|null, data?: string|null }} opts @returns {{ globs: string[], error?: undefined } | { error: string }} */
export function rebaseGlobs(globs, { root, names, nameOf, data = null }) {
  /** @type {string[]} */
  const out = [];
  const here = realish(root);
  for (const g of globs) {
    if (/^[a-z0-9._-]{1,40}:/.test(g)) {
      const n = g.split(':')[0];
      if (!names.includes('*') && !names.includes(n)) return { error: `'${g}' is for ${n}, which isn't in --repos (${names.join(', ')})` };
      out.push(g); continue;
    }
    const abs = realish(path.resolve(root, g));
    const r = chainOf(abs)[0];
    if (!r || r === here || !(abs === r || abs.startsWith(r + '/'))) { out.push(g); continue; }
    const name = nameOf(identityOf(r, data).key);
    if (!name) return { error: `'${g}' is in ${path.relative(root, r) || r}, which no shared space you can read lists` };
    if (!names.includes('*') && !names.includes(name)) return { error: `'${g}' is in ${name}, which isn't in --repos (${names.join(', ')}); add it, or give the path in the repos you meant` };
    out.push(`${name}:${path.relative(r, abs).split(path.sep).join('/') || '**'}`);
  }
  return { globs: out };
}
// The globs one part of a split keeps: plain ones, and those for its own repos (a name in another
// room never reaches this one).
/** @param {string[]} globs @param {string[]} names */
export const globsFor = (globs, names) => globs.filter((g) => { const m = /^([a-z0-9._-]{1,40}):/.exec(g); return !m || names.includes('*') || names.includes(m[1]); });

// A block's command as typed from here, as the repo it runs in spells it (npm --prefix
// packages/submodule-c run reset → npm run reset): a command for another repo is matched there.
/** @param {string} cmd @param {string} root */
export function runIn(cmd, root) {
  /** @type {Part[]} */
  let parts = [];
  try { parts = partsOf(cmd, root); } catch { return cmd; }
  const here = realish(root);
  const away = parts.filter((p) => chainOf(realish(p.dir))[0] !== here);
  return parts.length === 1 && away.length === 1 ? away[0].text : cmd;
}

// A memory by id in any room this machine reads: { room, m } or null.
/** @param {string|null} data @param {Env} env @param {string} id @param {string} hostName @param {string} [room] only there @returns {{ room: ReadableRoom, m: Memory }|null} */
export function findInRooms(data, env, id, hostName, room) {
  /** @type {{ room: ReadableRoom, m: Memory }[]} */
  const found = [];
  for (const r of rooms(data, env)) {
    if (room && r.id !== room) continue;
    const m = readMemory(path.join(r.dir, 'memories'), id, hostName);
    if (m) found.push({ room: r, m: { ...m, space: `room-${r.id}` } });
  }
  return found.find((f) => f.m.meta.status === 'active') || found[0] || null;
}
// A split rule can pass its end (including who and why) only to the same audience.
/** @param {Meta} meta */
export const linkKey = (meta) => JSON.stringify([meta.link, meta.kind, meta.for && [...new Set(meta.for)].sort()]);

// The folders, files and repos one part of a split rule was written with.
/** @param {Meta} meta */
export const scopePrint = (meta) => shortHash(JSON.stringify([meta.paths || null, meta.files || null, meta.repos || null]));
const foldersOf = (/** @type {Meta} */ meta) => shortHash(JSON.stringify([meta.paths || null, meta.files || null]));
// What a rule says, apart from where: the parts of a split rule were written with the same. Each part
// has its own folders, marked when written (part_scope); a copy with others is another rule, and so
// is one without the mark whose folders differ.
/** @param {{ meta: Meta, body: string }} m */
export const partPrint = ({ meta, body }) => JSON.stringify([meta.kind, String(body).replace(/\s+/g, ' ').trim(), meta.said_at, meta.decided_by, meta.why, meta.before, meta.run, meta.trigger, meta.task, meta.until, meta.part_scope === scopePrint(meta) ? 'as split' : meta.part_scope ? `changed ${scopePrint(meta)}` : foldersOf(meta)]);

// The split memories with an ended part, in every room this machine reads, from each room's index
// (one pass, not a parse of every file per rule): Map linkKey → [{ room, m, print }]. A part counts
// only from the file its id names. opened: stores already open for some rooms ([{ id, store }]), reused.
/** @param {string} data @param {Env} env @param {{ project: Project, envValues?: EnvEntry[], hostName?: string|null, opened?: { id: string, store: Store }[] }} opts */
export function endedGroups(data, env, { project, envValues = [], hostName = null, opened = [] }) {
  /** @type {Map<string, { room: ReadableRoom, m: Memory, print: string }[]>} */
  const out = new Map();
  for (const r of rooms(data, env)) {
    const st = opened.find((o) => o.id === r.id && o.store.hostName === hostName)?.store || roomStore(r, { data, project, envValues, hostName });
    /** @type {Memory[]} */
    let list = [];
    try { list = st.listOwn({ status: 'ended' }); } catch { continue; }
    for (const m of list) {
      if (!m.meta.link) continue;
      const file = readMemory(path.join(r.dir, 'memories'), m.meta.id, hostName);
      // A part that moved to someone's own rules ended nothing else (an older version keeps the link).
      if (!file || file.meta.status !== 'ended' || file.meta.link !== m.meta.link || file.meta.ended_why === 'moved to personal') continue;
      const key = linkKey(m.meta);
      out.set(key, [...(out.get(key) || []), { room: r, m, print: partPrint(file) }]);
    }
  }
  return out;
}
// The other active parts of a split memory that this host can end.
/** @param {string|null} data @param {Env} env @param {string|undefined} link @param {string} id @param {string} hostName @param {string} [room] */
export function siblings(data, env, link, id, hostName, room) {
  return link ? otherParts(data, env, link, id, hostName, room).filter((p) => p.m.meta.status === 'active') : [];
}
// Every other part of a split memory this machine can see, whatever its status. A part is its space and
// its file: room says which space `id` is in (a file of the same name elsewhere is another part).
/** @param {string|null} data @param {Env} env @param {string} link @param {string} id @param {string} hostName @param {string} [room] */
export function otherParts(data, env, link, id, hostName, room) {
  /** @type {{ room: ReadableRoom, m: Memory }[]} */
  const out = [];
  for (const r of rooms(data, env)) {
    const d = path.join(r.dir, 'memories');
    /** @type {string[]} */
    let names = [];
    try { names = fs.readdirSync(d).filter((f) => /^\d{8}-[0-9a-f]{8}\.md$/.test(f) && !(f === `${id}.md` && (!room || r.id === room))); } catch { continue; }
    for (const f of names) {
      const mid = f.slice(0, -3);
      const m = readMemory(d, mid, hostName);
      if (m && m.meta.link === link) out.push({ room: r, m });
    }
  }
  return out;
}

// --- split rules as 0.3.0 tied them (shared_delivery off), by `group` --------------------------------
/** A memory by id in any room this machine reads, the first that has the file.
 * @param {string|null} data @param {Env} env @param {string} id @param {string} hostName @returns {{ room: ReadableRoom, m: Memory }|null} */
export function firstInRooms(data, env, id, hostName) {
  for (const r of rooms(data, env)) {
    const m = readMemory(path.join(r.dir, 'memories'), id, hostName);
    if (m) return { room: r, m: { ...m, space: `room-${r.id}` } };
  }
  return null;
}
/** The split memories with an ended part, in every room this machine reads: Map group → { room, m }.
 * @param {string} data @param {Env} env @param {{ project: Project, envValues?: EnvEntry[], hostName?: string|null, opened?: { id: string, store: Store }[] }} opts */
export function groupsEnded(data, env, { project, envValues = [], hostName = null, opened = [] }) {
  /** @type {Map<string, { room: ReadableRoom, m: Memory }>} */
  const out = new Map();
  for (const r of rooms(data, env)) {
    const st = opened.find((o) => o.id === r.id)?.store || roomStore(r, { data, project, envValues, hostName });
    /** @type {Memory[]} */
    let list = [];
    try { list = st.listOwn({ status: 'ended' }); } catch { continue; }
    for (const m of list) if (m.meta.group && !out.has(m.meta.group)) out.set(m.meta.group, { room: r, m });
  }
  return out;
}
/** The other active parts of a split memory (the same group), in every room this machine reads.
 * @param {string|null} data @param {Env} env @param {string|undefined} group @param {string} id @returns {{ room: ReadableRoom, m: Memory }[]} */
export function groupSiblings(data, env, group, id) {
  if (!group) return [];
  /** @type {{ room: ReadableRoom, m: Memory }[]} */
  const out = [];
  for (const r of rooms(data, env)) {
    const d = path.join(r.dir, 'memories');
    /** @type {string[]} */
    let names = [];
    try { names = fs.readdirSync(d).filter((f) => /^\d{8}-[0-9a-f]{8}\.md$/.test(f) && f !== `${id}.md`); } catch { continue; }
    for (const f of names) {
      try { const m = parse(fs.readFileSync(path.join(d, f), 'utf8')); if (m.meta.group === group && m.meta.status === 'active') out.push({ room: r, m: { ...m, meta: { ...m.meta, id: f.slice(0, -3) } } }); } catch { /* unreadable */ }
    }
  }
  return out;
}
