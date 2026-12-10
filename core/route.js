// Which repos a file or a command reaches, and where a memory for other repos is kept.
//
// Rules apply in the repo a file belongs to (repos.js), whatever repo the session was opened in: an edit
// of ../submodule-b/src/x.js from submodule-a is checked against submodule-b's rules, with paths
// relative to submodule-b, and against the rules of every repo around it (a path rule of main on
// packages/submodule-b/** still covers it). A command is split into what runs where: `cd x &&`,
// `npm --prefix x`, `pnpm --filter <package>`, `git -C x`, `git submodule foreach '…'`, and a script
// path in another repo each move a part of it there.
//
// A memory for other repos (sutarta remember --repos) is kept in a shared memory (a room) that lists
// every repo it is for. When no one room lists them all, it is split per repo, one part per room, the
// parts linked by `group`. A repo that no room this machine can read lists is left out, and said.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { teamConfig, manifest, repoMatch, repoKey } from './team.js';
import { transportFor } from './transports/index.js';
import { repoChain, chainOf, identityOf, submodules, realish } from './repos.js';
import { splitCommands, simple } from './shell.js';

// --- rooms ------------------------------------------------------------------------------------------

// The shared memories this machine can read: [{ id, url, kind, name, dir, transport, repos }]. name:
// repos.json's "name", else the last part of its location.
export function rooms(data, env) {
  const cfg = teamConfig(env, { dataRoot: data });
  if (!cfg || cfg.error) return [];
  const out = [];
  for (const t of cfg.teams) {
    try {
      const transport = transportFor(t, data);
      if (!transport.ready()) continue;
      const m = manifest(transport.dir);
      const fallback = String(t.url || t.location || t.id).replace(/\/+$/, '').split(/[/:]/).pop().replace(/\.git$/, '').toLowerCase();
      out.push({ id: t.id, url: t.url, kind: t.kind, name: m.name || fallback, dir: transport.dir, transport, repos: m.repos });
    } catch { /* one unreadable room never hides the others */ }
  }
  return out;
}
// Whether the person has said yes to keeping memories in this room on this machine (a folder never
// leaves the machine: always).
export const roomAccepted = (data, room) => room.kind === 'folder' || fs.existsSync(path.join(data, 'shared', room.id, 'accepted'));

// --- what runs where --------------------------------------------------------------------------------

const q = (x) => (/^[\w@%+=:,./-]+$/.test(x) ? x : `'${String(x).replace(/'/g, "'\\''")}'`);
const PM = new Set(['npm', 'pnpm', 'yarn', 'bun']);

// A command line as parts: [{ dir, text }], each simple command with the folder it runs in and its
// text as typed there. `cd x` moves the rest of its subshell (or of the line); --prefix, -C, --filter
// move one command; `git submodule foreach '<cmd>'` runs <cmd> in each initialised submodule.
export function partsOf(line, cwd, depth = 0) {
  const out = [];
  const dirs = [cwd];
  let level = 0;
  for (const seg of segments(line)) {
    while (level > seg.level) { dirs.pop(); level--; }
    while (level < seg.level) { dirs.push(dirs[dirs.length - 1]); level++; }
    const here = dirs[dirs.length - 1];
    const { argv } = simple(seg.text);
    if (!argv.length) continue;
    if (argv[0] === 'cd' || argv[0] === 'pushd') { if (argv[1] && argv[1] !== '-') dirs[dirs.length - 1] = path.resolve(here, argv[1]); continue; }
    if (argv[0] === 'popd') continue;
    let dir = here, a = [...argv];
    const take = (i, n = 2) => { const v = a[i + 1]; a.splice(i, n); return v; };
    const before = a.length;
    if (PM.has(a[0])) {
      for (let i = 1; i < a.length; i++) {
        const m = /^--(?:prefix|dir|cwd)=(.*)$/.exec(a[i]);
        if (m) { dir = path.resolve(here, m[1]); a.splice(i, 1); i--; continue; }
        if (['--prefix', '--dir', '--cwd', '-C'].includes(a[i]) && a[i + 1]) { dir = path.resolve(here, take(i)); i--; continue; }
        const f = /^--filter=(.*)$/.exec(a[i]);
        if ((a[i] === '--filter' || a[i] === '-F') && a[i + 1]) { const p = packageDir(here, take(i)); if (p) dir = p; i--; continue; }
        if (f) { const p = packageDir(here, f[1]); if (p) dir = p; a.splice(i, 1); i--; continue; }
        if (a[0] === 'yarn' && a[i] === 'workspace' && a[i + 1]) { const p = packageDir(here, a[i + 1]); if (p) dir = p; a.splice(i, 2); i--; continue; }
      }
    } else if (a[0] === 'git' || a[0] === 'make') {
      for (let i = 1; i < a.length && /^-/.test(a[i]); i++) {
        if (a[i] === '-C' && a[i + 1]) { dir = path.resolve(dir, take(i)); i--; }
      }
      if (a[0] === 'git' && a[1] === 'submodule' && a[2] === 'foreach' && depth < 2) {
        const inner = a.slice(3).filter((x) => x !== '--recursive' && x !== '-q' && x !== '--quiet').join(' ');
        const top = chainOf(dir)[0] || dir;
        for (const s of submodules(top)) if (s.initialised) out.push(...partsOf(inner, path.join(top, s.path), depth + 1));
        continue;
      }
    }
    // As typed, unless an option that moved it was taken out (its redirections stay with the line as a whole).
    const text = a.length === before ? seg.text : a.map(q).join(' ');
    out.push({ dir, text });
    // An argument that is a path into another repo (a script, a file sed edits) is also a part there,
    // with that path as it is written from that repo's root.
    const home = chainOf(dir)[0] || null;
    const elsewhere = new Map();
    a.forEach((x, i) => {
      if (!x.includes('/') || /^-|^[a-z]+:\/\//i.test(x)) return;
      const abs = path.resolve(dir, x);
      const r = chainOf(abs)[0];
      if (!r || r === home) return;
      if (!elsewhere.has(r)) elsewhere.set(r, []);
      elsewhere.get(r).push([x, path.relative(r, realOr(abs)) || '.']);
    });
    for (const [r, subs] of elsewhere) {
      let t = text;
      for (const [x, rel] of subs) t = t.replace(x, rel);
      out.push({ dir: r, text: t });
    }
  }
  return out;
}
function realOr(p) { try { return fs.realpathSync(p); } catch { return realish(p); } }

// Simple commands with the subshell level each starts at ("(cd x && y); z": y at 1, z at 0).
function segments(line) {
  const out = [];
  let level = 0;
  for (const raw of String(line).split(/(?=\()|(?<=\))/)) {
    // Parentheses alone change the level; what is between them is split as usual.
    let s = raw;
    while (s.trimStart().startsWith('(')) { level++; s = s.trimStart().slice(1); }
    let close = 0;
    while (s.trimEnd().endsWith(')') && (s.match(/\(/g) || []).length < (s.match(/\)/g) || []).length) { close++; s = s.trimEnd().slice(0, -1); }
    for (const seg of splitCommands(s)) out.push({ text: seg.text, level });
    level = Math.max(0, level - close);
  }
  return out;
}

// The folder of the workspace package with this name (pnpm --filter @acme/x), looked for in the
// packages of the workspace around `from`.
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
export function nearby(root, data = null, max = 12) {
  const out = [], seen = new Set();
  const add = (f, via) => {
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
export function linkedRepos(root, depth = 2) {
  const out = [];
  const walk = (d, left) => {
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries.slice(0, 300)) {
      if (e.name === '.git' || e.name === 'node_modules' || (e.name.startsWith('.') && !e.isSymbolicLink())) continue;
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) { try { if (fs.statSync(p).isDirectory() && fs.existsSync(path.join(p, '.git'))) out.push(p); } catch { /* a broken link */ } continue; }
      if (!e.isDirectory()) continue;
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
export function parseRepos(spec) {
  const s = String(spec || '').trim();
  if (!s) return { error: "--repos needs this, all, or repo names as the shared memory lists them (comma-separated)" };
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
export function planRooms({ data, env, project, spec, room = null, pick = {} }) {
  const all = rooms(data, env);
  const key = repoKey(project);
  const homeName = (r) => (key ? repoMatch(r.dir, key)?.name || null : null);
  const mine = all.filter((r) => homeName(r));
  let names = [...spec.names.filter((n) => n !== 'this')];
  if (spec.self) {
    const n = mine.map(homeName);
    if (!n.length) return { error: "this repo isn't listed in a shared memory this machine reads, so a memory for it stays here: leave out --repos", rooms: all.map((r) => r.name) };
    names.push(n[0]);
  }
  if (spec.all) {
    if (!mine.length) return { error: "--repos all means every repo of the shared memory this repo is in, and no shared memory this machine reads lists it", rooms: all.map((r) => r.name) };
    const r = room ? mine.find((x) => x.name === room) : mine.length === 1 ? mine[0] : null;
    if (!r) return { error: `--repos all: this repo is in ${mine.map((x) => x.name).join(' and ')}; say which with --room <name>, or name the repos`, rooms: mine.map((x) => x.name) };
    return { parts: [{ room: r, names: ['*'], home: homeName(r) }], left: [] };
  }
  names = [...new Set(names)];
  const listing = (n) => all.filter((r) => Object.hasOwn(r.repos, n));
  const left = names.filter((n) => !listing(n).length);
  names = names.filter((n) => listing(n).length);
  if (!names.length) return { error: `no shared memory this machine reads lists ${left.join(', ')}. The repos they list: ${[...new Set(all.flatMap((r) => Object.keys(r.repos)))].slice(0, 30).join(', ') || 'none'}`, rooms: all.map((r) => r.name) };
  const home = (r) => homeName(r) || key;
  // One room for all of them: the one asked for, the one picked before, the only one, or the one
  // whose repos are a strict subset of every other candidate's.
  const covering = all.filter((r) => names.every((n) => Object.hasOwn(r.repos, n)));
  const choose = (cands, label) => {
    if (room) { const r = cands.find((x) => x.name === room); return r ? { r } : { error: `--room ${room} doesn't list ${label}; the rooms that do: ${cands.map((x) => x.name).join(', ')}`, rooms: cands.map((x) => x.name) }; }
    if (cands.length === 1) return { r: cands[0] };
    const prev = pick[names.slice().sort().join(',')];
    if (prev && cands.some((x) => x.name === prev)) return { r: cands.find((x) => x.name === prev) };
    const sub = cands.filter((c) => cands.every((o) => o === c || (Object.keys(c.repos).every((n) => Object.hasOwn(o.repos, n)) && Object.keys(c.repos).length < Object.keys(o.repos).length)));
    if (sub.length === 1) return { r: sub[0] };
    return { error: `more than one shared memory lists ${label}: ${cands.map((x) => x.name).join(', ')}. Ask the person which; then run this again with --room <name>`, rooms: cands.map((x) => x.name), tie: true };
  };
  if (covering.length) {
    const c = choose(covering, names.join(', '));
    if (c.error) return c;
    return { parts: [{ room: c.r, names, home: home(c.r) }], left };
  }
  // Split: each repo in the room that lists it (the same tie rules, per repo).
  const by = new Map();
  for (const n of names) {
    const c = choose(listing(n), n);
    if (c.error) return c;
    if (!by.has(c.r.id)) by.set(c.r.id, { room: c.r, names: [], home: home(c.r) });
    by.get(c.r.id).names.push(n);
  }
  return { parts: [...by.values()], left };
}

// A group id for the parts of one split memory.
export const newGroup = () => crypto.randomBytes(4).toString('hex');

// "Applies in: …" for the person: where a memory applies and where it is kept.
export function appliesLine(plan) {
  const where = plan.parts.map((p) => `${p.names.includes('*') ? `every repo ${p.room.name} lists` : p.names.join(', ')}${plan.parts.length > 1 || p.room ? ` (kept in ${p.room.name})` : ''}`);
  const left = plan.left.length ? ` Left out: ${plan.left.join(', ')} (no shared memory you can read lists ${plan.left.length > 1 ? 'them' : 'it'}).` : '';
  return `Applies in: ${where.join('; ')}.${left}`;
}
