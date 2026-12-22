// Run one scenario twice on the same data — once with the last release's code, once with this
// checkout's — and compare what can be seen from outside: what the agent is told, what is stopped,
// what sutarta prints and what gets written.
//
// The data is made by the released code itself (and a few hand-written files in its format), then the
// whole folder is copied, the first run made, and the folder put back before the second. So both runs
// see the same paths, ids and times.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { serialize } from '../../core/frontmatter.js';
import { REPO, tmpdir } from '../helpers.mjs';

// The release this branch is compared with. A tag, not origin/main: after the merge, main is this code.
export const BASELINE = 'v0.3.2';

const DATE = '2026-12-01T10:00:00Z';
// No housekeeping in the background: it repacks a repo while the folder is being copied.
const QUIET_GIT = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'gc.auto', GIT_CONFIG_VALUE_0: '0', GIT_CONFIG_KEY_1: 'maintenance.auto', GIT_CONFIG_VALUE_1: 'false' };
const GIT = { GIT_AUTHOR_NAME: 'Dev One', GIT_AUTHOR_EMAIL: 'd@x.invalid', GIT_COMMITTER_NAME: 'Dev One', GIT_COMMITTER_EMAIL: 'd@x.invalid', GIT_AUTHOR_DATE: DATE, GIT_COMMITTER_DATE: DATE, ...QUIET_GIT };
const git = (cwd, ...a) => execFileSync('git', a, { cwd, env: { ...process.env, ...GIT }, stdio: ['ignore', 'pipe', 'pipe'] }).toString().trim();

/** Check the release out into a folder of its own; call remove() when done. */
export function checkoutBaseline() {
  const dir = path.join(tmpdir('sutarta-baseline-'), 'tree');
  try { git(REPO, 'rev-parse', '--verify', `${BASELINE}^{commit}`); }
  catch { throw new Error(`the differential test needs the ${BASELINE} tag: git fetch --tags (in CI: fetch-depth: 0)`); }
  try {
    git(REPO, 'worktree', 'add', '--detach', '--force', dir, BASELINE);
    return { dir, remove: () => git(REPO, 'worktree', 'remove', '--force', dir) };
  } catch {
    // A repo that can't be written to (tests/node-matrix.sh mounts it read-only): unpacked instead.
    fs.mkdirSync(dir, { recursive: true });
    git(REPO, 'archive', '--output', `${dir}.tar`, BASELINE);
    execFileSync('tar', ['-xf', `${dir}.tar`, '-C', dir]);
    return { dir, remove: () => fs.rmSync(path.dirname(dir), { recursive: true, force: true }) };
  }
}

const KEY = (name) => `example.invalid/acme/${name}`;

// One folder holding everything a scenario reads and writes: repos, shared spaces, the plugin's data.
export class World {
  constructor() {
    this.dir = tmpdir('sutarta-diff-');
    this.data = path.join(this.dir, 'data');
    /** @type {string[]} */
    this.shared = [];
    fs.mkdirSync(path.join(this.dir, 'tmp'), { recursive: true });
  }
  path(...p) { return path.join(this.dir, ...p); }
  // Each world's own git config: one world's remotes never answer for another's space.
  gitconfig() { return this.path('tmp', 'gitconfig'); }
  repoDir(name) { return this.path('repos', name); }
  write(rel, text) { fs.mkdirSync(path.dirname(this.path(rel)), { recursive: true }); fs.writeFileSync(this.path(rel), text); }
  // A git repo with an origin that says which repo it is, and package.json scripts to run.
  repo(name, files = {}) {
    const d = this.repoDir(name);
    const all = {
      'package.json': JSON.stringify({ name, private: true, scripts: { test: 'node --test', reset: 'node reset.mjs' } }) + '\n',
      'CLAUDE.md': `# ${name}\n`,
      'src/billing/invoice.js': 'export const total = 1;\n',
      'db/schema.sql': 'create table a(id int);\n',
      '.gitignore': '.env\n',
      ...files,
    };
    for (const [rel, text] of Object.entries(all)) this.write(path.join('repos', name, rel), text);
    git(d, 'init', '-q', '-b', 'main');
    git(d, 'config', 'user.name', 'Dev One'); git(d, 'config', 'user.email', 'd@x.invalid');
    git(d, 'remote', 'add', 'origin', `https://${KEY(name)}.git`);
    git(d, 'add', '-A'); git(d, 'commit', '-qm', 'init');
    return d;
  }
  // A folder shared space listing these repos. It is accepted by itself: it stays on the machine.
  space(dirName, repos, name = dirName, match = KEY) {
    this.write(`spaces/${dirName}/repos.json`, JSON.stringify({ version: 1, name, repos: Object.fromEntries(repos.map((r) => [r, { match: [match(r)] }])) }) + '\n');
    fs.mkdirSync(this.path('spaces', dirName, 'memories'), { recursive: true });
    this.shared.push(this.path('spaces', dirName));
    return this.path('spaces', dirName);
  }
  // A git shared space the person hasn't said yes to on this machine: changes to it stay local.
  gitSpace(name, repos, memories, match = KEY) {
    const src = this.path('src', name);
    this.write(`src/${name}/repos.json`, JSON.stringify({ version: 1, name, repos: Object.fromEntries(repos.map((r) => [r, { match: [match(r)] }])) }) + '\n');
    fs.mkdirSync(path.join(src, 'memories'), { recursive: true });
    for (const [id, meta, body] of memories) this.memory(`src/${name}`, id, meta, body);
    git(src, 'init', '-q', '-b', 'main'); git(src, 'add', '-A'); git(src, 'commit', '-qm', 'start');
    fs.mkdirSync(this.path('remotes'), { recursive: true });
    git(this.dir, 'clone', '-q', '--bare', src, this.path('remotes', `${name}.git`));
    git(this.dir, 'config', '--file', this.gitconfig(), '--replace-all', `url.file://${this.path('remotes')}/.insteadOf`, 'https://example.invalid/spaces/');
    this.shared.push(`https://example.invalid/spaces/${name}.git`);
  }
  // A memory file as the release writes one, under a fixed id.
  memory(spaceRel, id, meta, body) {
    const clean = Object.fromEntries(Object.entries(meta).filter(([, v]) => v !== undefined));
    this.write(`${spaceRel}/memories/${id}.md`, serialize({ format: 1, id, status: 'active', recorded_at: '2026-12-01T10:00:00.000Z', recorded_by: 'Ana', decided_by: ['Ana'], said_at: '2026-12-01', ...clean }, body));
  }
  // The plugin's own store for a repo (there once the release has run in it).
  ownStore() {
    const root = path.join(this.data, 'projects');
    const [only, ...more] = fs.readdirSync(root);
    if (!only || more.length) throw new Error(`ownStore: ${more.length + 1} project stores`);
    return path.relative(this.dir, path.join(root, only));
  }
  snapshot() { const to = `${this.dir}.snap`; fs.cpSync(this.dir, to, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true }); return to; }
  restore(snap) { fs.rmSync(this.dir, { recursive: true, force: true }); fs.cpSync(snap, this.dir, { recursive: true, preserveTimestamps: true, verbatimSymlinks: true }); }
  remove() { for (const d of [this.dir, `${this.dir}.snap`]) fs.rmSync(d, { recursive: true, force: true, maxRetries: 20 }); }
}

// The files whose content is something the person or a teammate will read: memory files (own and
// shared) and everything in a repo. State, indexes and session records are the plugin's own business.
function written(world) {
  /** @type {Map<string, string>} */
  const out = new Map();
  const walk = (d) => {
    let entries = [];
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) { if (e.name !== '.git' && e.name !== 'node_modules') walk(p); continue; }
      const rel = path.relative(world.dir, p);
      if (/(^|\/)memories\/[^/]+\.md$/.test(rel) || /^(repos|spaces)\//.test(rel)) out.set(rel, fs.readFileSync(p, 'utf8'));
    }
  };
  for (const top of ['data', 'spaces', 'repos']) walk(world.path(top));
  return out;
}

/** The lines of a that b doesn't have (as many times). */
export function without(a, b) {
  const left = new Map();
  for (const x of b) left.set(x, (left.get(x) || 0) + 1);
  return a.filter((x) => { const n = left.get(x) || 0; if (n) left.set(x, n - 1); return !n; });
}

function changes(before, after) {
  const out = [];
  for (const rel of [...new Set([...before.keys(), ...after.keys()])].sort()) {
    const a = before.get(rel), b = after.get(rel);
    if (a === b) continue;
    if (a === undefined) { for (const l of b.split('\n')) if (l) out.push(`created ${rel}: ${l}`); continue; }
    if (b === undefined) { out.push(`deleted ${rel}`); continue; }
    for (const l of without(a.split('\n'), b.split('\n'))) out.push(`changed ${rel}: -${l}`);
    for (const l of without(b.split('\n'), a.split('\n'))) out.push(`changed ${rel}: +${l}`);
  }
  return out;
}

const uuid = (seed) => { const h = crypto.createHash('sha256').update(seed).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`; };
const needsPersonOf = new Map();
async function guardOf(plugin) {
  if (!needsPersonOf.has(plugin)) {
    const file = path.join(plugin, 'core/args.js');
    needsPersonOf.set(plugin, fs.existsSync(file) ? await import(pathToFileURL(file).href) : null);
  }
  return needsPersonOf.get(plugin);
}

// One run of the steps: the sessions it opens, and which version of the plugin each call goes to.
export class Run {
  constructor(world, plugin, name, { env = {}, nudge = false } = {}) {
    this.extra = env;
    this.nudge = nudge;
    this.world = world;
    this.plugin = plugin;
    this.name = name;
    /** @type {Map<string, any>} */
    this.sessions = new Map();
  }

  env(session) {
    return { ...process.env, ...GIT, GIT_CONFIG_GLOBAL: this.world.gitconfig(), CLAUDE_PLUGIN_DATA: session.data, CLAUDE_PROJECT_DIR: session.root, CLAUDE_ENV_FILE: this.world.path('tmp', `${session.sid}.env`), SUTARTA_SHARED: this.world.shared.join(' '), SUTARTA_STOP_NUDGE: this.nudge ? '' : 'off', ...this.extra };
  }

  hook(session, event, input) {
    const base = { session_id: session.sid, cwd: session.root, transcript_path: session.transcript };
    const r = spawnSync('sh', [path.join(this.plugin, 'adapters/claude-code/run.sh'), event], { input: JSON.stringify({ ...base, ...input }), encoding: 'utf8', env: this.env(session) });
    if (r.status !== 0) throw new Error(`${this.name}: ${event} failed (${r.status}): ${r.stderr}`);
    return r.stdout ? JSON.parse(r.stdout) : null;
  }

  // A session in a repo, opened on first use. `who` sets one apart: a second session in the same repo,
  // or (with its own data folder) a teammate on another machine.
  session(repo, { who = '', teammate = false, source = null } = {}) {
    const key = `${repo}/${who}/${teammate}`;
    let s = this.sessions.get(key);
    if (s) return s;
    const sid = uuid(key);
    s = { sid, root: this.world.repoDir(repo), data: teammate ? this.world.path(`data-${who || 'mate'}`) : this.world.data, transcript: this.world.path('tmp', 'projects', `${sid}.jsonl`), turn: 0, calls: 0, pid: undefined };
    this.sessions.set(key, s);
    if (source !== false) s.first = this.hook(s, 'SessionStart', { source: source || 'startup' });
    return s;
  }

  say(s, text) {
    fs.mkdirSync(path.dirname(s.transcript), { recursive: true });
    fs.appendFileSync(s.transcript, JSON.stringify({ type: 'user', sessionId: s.sid, promptId: s.pid, message: { role: 'user', content: text } }) + '\n');
  }

  prompt(s, text) {
    s.pid = uuid(`${s.sid}:turn:${++s.turn}`);
    this.say(s, text);
    return this.hook(s, 'UserPromptSubmit', { prompt: text, prompt_id: s.pid });
  }

  // The background check answers in its own time. An answer that arrives while the Stop hook waits for it
  // adds the same message as an earlier one too, in the release and here alike (docs/roadmap.md), so
  // which run shows that sentence is chance. The turn ends once the answer is in.
  judged(s) {
    const projects = path.join(s.data, 'projects');
    const file = () => (fs.existsSync(projects) ? fs.readdirSync(projects) : [])
      .map((k) => path.join(projects, k, 'sessions', `${s.sid}.json`)).find((f) => fs.existsSync(f));
    for (const until = Date.now() + 30000; Date.now() < until;) {
      const f = file();
      const turn = f ? JSON.parse(fs.readFileSync(f, 'utf8')).turn : null;
      if (!turn?.judged || turn.verdict) return;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
    throw new Error(`${this.name}: the background check never answered`);
  }

  // The agent ends its turn; with reply, after it was sent back once.
  stop(s, reply) {
    this.judged(s);
    return this.hook(s, 'Stop', { prompt_id: s.pid, stop_hook_active: reply !== undefined, ...(reply !== undefined ? { last_assistant_message: reply } : {}) });
  }
  fail(s, command, error) { return this.hook(s, 'PostToolUseFailure', { prompt_id: s.pid, tool_name: 'Bash', tool_input: { command }, error }); }

  pre(s, tool, input) { return this.hook(s, 'PreToolUse', { prompt_id: s.pid, tool_use_id: uuid(`${s.sid}:call:${++s.calls}`), tool_name: tool, tool_input: input }); }
  post(s, tool, input) { return this.hook(s, 'PostToolUse', { prompt_id: s.pid, tool_name: tool, tool_input: input, tool_response: {} }); }

  // `sutarta …` as the agent runs it: through the guard on the call, then the command itself.
  async sutarta(s, args) {
    const guard = await guardOf(this.plugin);
    const quote = (a) => "'" + a.replaceAll("'", "'\\''") + "'";
    const command = ['sutarta', args[0], ...args.slice(1).map(quote)].join(' ');
    const before = this.pre(s, 'Bash', { command });
    const lines = observe(before);
    if (before?.hookSpecificOutput?.permissionDecision === 'deny') return lines;
    const token = /^SUTARTA_TOKEN=(\S+) /.exec(before?.hookSpecificOutput?.updatedInput?.command)?.[1];
    const person = guard ? guard.needsPerson(args[0], args[1]) : false;
    const r = spawnSync(path.join(this.plugin, 'scripts/sutarta'), args, {
      cwd: s.root,
      encoding: 'utf8',
      env: { ...this.env(s), SUTARTA_DATA: s.data, SUTARTA_PROJECT_ROOT: s.root, SUTARTA_SESSION: s.sid, SUTARTA_TRANSCRIPT: s.transcript, ...(person ? { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: s.sid, SUTARTA_TOKEN: token || '' } : {}) },
    });
    lines.push(`status: ${r.status}`);
    for (const [name, text] of [['out', r.stdout], ['err', r.stderr]]) for (const l of String(text).split('\n')) if (l.trim()) lines.push(`${name}: ${l}`);
    return lines;
  }
}

/** A hook's answer as lines, `<field>: <text>`. */
export function observe(out) {
  const lines = [];
  const walk = (v, key) => {
    if (v === null || v === undefined || key === 'hookEventName') return;
    if (typeof v === 'string') { for (const l of v.split('\n')) if (l.trim()) lines.push(`${key}: ${l}`); return; }
    if (Array.isArray(v)) { for (const x of v) walk(x, key); return; }
    if (typeof v === 'object') { for (const [k, x] of Object.entries(v)) walk(x, k); return; }
    lines.push(`${key}: ${v}`);
  };
  walk(out, 'out');
  return lines;
}

// What differs between two runs for reasons that are no difference: where the code is, one-time
// tokens, the clock, and ids made during the run (numbered in the order they first show up).
// Rules the setup recorded today, oldest first: named by that order, which is the same on both sides.
const recorded = (world) => [...written(world)]
  .filter(([rel, text]) => /(^|\/)memories\/[^/]+\.md$/.test(rel) && !/recorded_at: "?2026-12-01T/.test(text))
  .map(([rel, text]) => [/recorded_at: "?([^"\n]+)/.exec(text)?.[1] || '', path.basename(rel, '.md')])
  .sort().map(([, id]) => id);

function normalizer(world, plugins, known, setup) {
  const made = new Map();
  // Today, as a record writes it (UTC) and as it is printed (local), and the day before, for a run that
  // crosses midnight. The corpus's own dates are fixed and far from all three.
  const local = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const days = [...new Set([new Date(), new Date(Date.now() - 864e5)].flatMap((d) => [local(d), d.toISOString().slice(0, 10)]))];
  // A time of day first: its date is part of it.
  const timed = (l) => l.replace(/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z/g, '<time>');
  const named = (line) => setup.reduce((l, id, i) => l.replaceAll(id, `<kept${i + 1}>`), line);
  return (line) => days.reduce((l, d) => l.replaceAll(d, '<today>').replaceAll(d.replaceAll('-', ''), '<today8>'), plugins.reduce((l, p) => l.replaceAll(p, '<plugin>'), timed(named(line))))
    .replaceAll(world.dir, '<world>')
    // A store's folder is a hash of where it is, which is this run's own.
    .replace(/\b(projects|shared)\/[0-9a-f]{12,16}\b/g, '$1/<store>')
    .replace(/SUTARTA_TOKEN=[^\s'"]+/g, 'SUTARTA_TOKEN=<token>')
    // Each side prints its own version.
    .replace(/(sutarta report \()\d+\.\d+\.\d+(?=\))/g, '$1<version>')
    // Hook times are this machine's, different in every run.
    .replace(/median \d+ ms, p95 \d+ ms/g, 'median <n> ms, p95 <n> ms')
    .replace(/(\d{8}|<today8>)-[0-9a-f]{8}/g, (id) => {
      if (known.has(id)) return id;
      if (!made.has(id)) made.set(id, `<new${made.size + 1}>`);
      return made.get(id);
    })
    .replace(/\b((?:group|link)"?: "?)[0-9a-z-]{6,}/g, '$1<tie>');
}

const idsIn = (world) => {
  const ids = new Set();
  for (const [rel, text] of written(world)) for (const m of `${rel}\n${text}`.matchAll(/\d{8}-[0-9a-f]{8}/g)) ids.add(m[0]);
  return ids;
};

/**
 * @param {{ name: string, nudge?: boolean, env?: (w: World) => Record<string, string>, setup: (w: World, run: Run) => any, steps: (w: World) => Step[] }} scenario
 * @typedef {{ label: string, run?: (run: Run) => any, upgrade?: boolean }} Step
 * @returns {Promise<{ label: string, base: string[], branch: string[] }[]>}
 */
export async function compare(scenario, baseline) {
  const world = new World();
  try {
    const opts = { env: scenario.env?.(world) || {}, nudge: !!scenario.nudge };
    await scenario.setup(world, new Run(world, baseline, 'setup', opts));
    const steps = scenario.steps(world);
    const known = idsIn(world);
    const setup = recorded(world);
    const snap = world.snapshot();
    const upgradeAt = steps.findIndex((s) => s.upgrade);
    const once = async (side) => {
      // Upgrading mid-session: both runs use the release up to that step.
      const run = new Run(world, side === 'base' || upgradeAt >= 0 ? baseline : REPO, side, opts);
      const clean = normalizer(world, [baseline, REPO], known, setup);
      let files = written(world);
      const results = [];
      for (const step of steps) {
        if (step.upgrade) { if (side === 'branch') run.plugin = REPO; continue; }
        const said = (await step.run(run)) || [];
        const now = written(world);
        results.push({ label: step.label, expect: step.expect?.[side], lines: [...said, ...changes(files, now)].map(clean) });
        files = now;
      }
      return results;
    };
    const base = await once('base');
    world.restore(snap);
    const branch = await once('branch');
    return base.map((b, i) => ({ label: b.label, expect: { base: b.expect, branch: branch[i].expect }, base: b.lines, branch: branch[i].lines }));
  } finally {
    world.remove();
  }
}
