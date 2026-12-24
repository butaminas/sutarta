// What each hook costs in a large repo: p50 and p95 per hook, through run.sh as Claude Code calls it,
// with 0 rules, 50 rules, and 50 rules plus 3 shared spaces; and the hooks' share of a turn's wall time.
// No model is called (the judge is a stand-in that answers at once).
//   node tests/bench/large.mjs [--repo <a git checkout>] [--files N] [--runs K] [--json <file>] [--budget [--scale S] [--gate p50|p95]]
// Without --repo it makes a repo of N files (default 30,000) in a temp folder. --budget: exit 1 when a
// hook's p95 (--gate p50: its median) is over its budget (BUDGET below). CI gates on the median: on a
// shared runner the slowest calls of twenty are the runner's (another job, a scheduling pause), not the
// plugin's, and a gate on them fails at random. The p95 is printed either way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { session, git } from '../adapters/claude-code/flow.mjs';
import { tmpdir, PLUGIN } from '../helpers.mjs';
import { serialize } from '../../core/frontmatter.js';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const RUNS = Number(opt('runs', 20));
// --scale: budgets times this (a shared CI runner is slower than a laptop).
const SCALE = Number(opt('scale', 1));
const GATE = opt('gate', 'p95') === 'p50' ? 'p50' : 'p95';
const FILES = Number(opt('files', 30000));
// ms at p95. A turn here is 1 message, 3 reads, 2 edits, 2 shell commands and its end (the mix of the
// real sessions traced in tests/.runs); at ~10 s a turn, hooks within budget stay under 10% of it.
export const BUDGET = { SessionStart: 400, UserPromptSubmit: 150, 'PreToolUse:Edit': 150, 'PreToolUse:Bash': 150, 'PostToolUse:Edit': 150, 'PostToolUse:Bash': 150, 'PreToolUse:Read': 150, Stop: 150, SubagentStart: 150 };
const TURN = { UserPromptSubmit: 1, 'PreToolUse:Read': 3, 'PreToolUse:Edit': 2, 'PostToolUse:Edit': 2, 'PreToolUse:Bash': 2, 'PostToolUse:Bash': 2, Stop: 1 };
const TURN_MS = 10000;

const sh = (cwd, ...a) => execFileSync(a[0], a.slice(1), { cwd, stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 }).toString();

// A repo of n files in a few thousand folders, committed.
function makeRepo(n) {
  const d = tmpdir('sutarta-large-');
  for (let i = 0; i < n; i++) {
    const dir = path.join(d, `pkg${i % 40}`, `mod${Math.floor(i / 40) % 60}`, `part${Math.floor(i / 2400)}`);
    if (i < 2400 || !fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `file${i}.go`), `package p${i % 40}\n\nfunc F${i}() int { return ${i} }\n`);
  }
  fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# Project\n\nRun `make test` before a commit.\n');
  git(d, 'init', '-q', '-b', 'main'); git(d, 'config', 'gc.auto', '0'); git(d, 'config', 'maintenance.auto', 'false'); git(d, 'add', '-A'); git(d, 'commit', '-qm', 'files');
  return d;
}
// A checkout of its own to work in (a local clone shares the objects), with a short CLAUDE.md.
function workCopy(src) {
  const d = tmpdir('sutarta-large-');
  execFileSync('git', ['clone', '-q', '--local', '--no-hardlinks', src, d], { stdio: ['ignore', 'ignore', 'inherit'] });
  if (!fs.existsSync(path.join(d, 'CLAUDE.md'))) fs.writeFileSync(path.join(d, 'CLAUDE.md'), '# Project\n\nRun the tests before a commit.\n');
  git(d, 'remote', 'set-url', 'origin', 'https://example.invalid/acme/main.git');
  return d;
}

// A bare shared space with m rules for other repos, listing this one as `main`.
function space(k, m) {
  const bare = path.join(tmpdir(), `space${k}.git`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const w = tmpdir();
  execFileSync('git', ['clone', '-q', bare, w], { stdio: 'ignore' });
  const repos = { main: { match: ['example.invalid/acme/main'] }, ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`shared${k}x${i}`, { match: [`example.invalid/acme/shared${k}x${i}`] }])) };
  fs.writeFileSync(path.join(w, 'repos.json'), JSON.stringify({ version: 1, repos }));
  fs.mkdirSync(path.join(w, 'memories'));
  for (let i = 0; i < m; i++) {
    const d = new Date(Date.UTC(2025, 0, 1) + i * 3600e3).toISOString();
    const id = `${d.slice(0, 10).replace(/-/g, '')}-${(k * 100000 + i).toString(16).padStart(8, '0')}`;
    const kind = ['hold', 'block', 'note'][i % 3];
    const meta = { format: 1, id, status: i % 4 ? 'ended' : 'active', audience: 'team', recorded_at: d, kind, decided_by: ['Ana'], said_at: d.slice(0, 10), recorded_by: 'Ana', why: 'a reason', repo: `shared${k}x${i % 20}` };
    if (kind === 'hold') Object.assign(meta, { until: 'the review is done', paths: [`area${i % 50}/**`] });
    if (kind === 'block') Object.assign(meta, { run: [`make wipe${i}`], paths: [], state: 'active' });
    if (kind === 'note') meta.about = 'billing, invoices';
    if (meta.status === 'ended') Object.assign(meta, { ended_at: d, ended_by: 'Ana', ended_why: 'done' });
    fs.writeFileSync(path.join(w, 'memories', `${id}.md`), serialize(meta, `Rule ${i} of space ${k}.`));
  }
  execFileSync('git', ['add', '-A'], { cwd: w });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', 'rules'], { cwd: w });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: w, stdio: 'ignore' });
  return bare;
}

// 50 rules on real folders and files of the repo: holds, blocks, task and moment rules.
function fiftyRules(s, dirs, files) {
  // A path that looks like a secret (a fixture's random name) is refused: the next one is taken.
  // One about the same thing as another (the moments, all before a commit) is held back once: the same again saves it.
  const save = (a) => s.sutarta('remember', ...a, '--who', 'me', '--why', 'bench').status;
  const r = (...a) => { const status = save(a); return (status === 4 ? save(a) : status) === 0; };
  const n = (k, make) => { let made = 0; for (let i = 0; made < k && i < k * 5; i++) if (r(...make(i))) made++; if (made < k) throw new Error(`only ${made} of ${k}`); };
  n(20, (i) => ['--kind', 'hold', '--text', `Leave ${dirs[i % dirs.length]} alone ${i}`, '--until', '2099-01-01', '--paths', `${dirs[i % dirs.length]}/**`]);
  n(10, (i) => ['--kind', 'block', '--text', `Never run wipe ${i}`, '--run', `make wipe-${i}`, '--paths', files[(i * 7919) % files.length]]);
  n(10, (i) => ['--kind', 'task', '--text', `When changing area ${i}, update its docs`, '--task', `area ${i} docs`, '--trigger', `area${i}`]);
  n(10, (i) => ['--kind', 'moment', '--text', `Run check ${i} before a commit`, '--before', 'git commit', '--run', `make check-${i}`]);
}

const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]; };
// gap: ms between calls (a message starts the background judge: a person doesn't type ten a second).
function measure(fn, k = RUNS, gap = 0) {
  const t = [];
  fn(); // first call warms the session's caches
  for (let i = 0; i < k; i++) { if (gap) wait(gap); const a = process.hrtime.bigint(); fn(); t.push(Number(process.hrtime.bigint() - a) / 1e6); }
  if (process.env.BENCH_RAW) process.stderr.write(`${t.map(Math.round).join(' ')}\n`);
  return { p50: Math.round(pct(t, 0.5)), p95: Math.round(pct(t, 0.95)) };
}
const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

const src = opt('repo', null) ? path.resolve(opt('repo')) : makeRepo(FILES);
const nFiles = Number(sh(src, 'sh', '-c', 'git ls-files | wc -l').trim());
const tracked = sh(src, 'git', 'ls-files').split('\n').filter(Boolean);
const deep = tracked.filter((f) => f.split('/').length >= 3);
const dirs = [...new Set(deep.map((f) => f.split('/').slice(0, 2).join('/')))].slice(0, 40);
const sample = (i) => deep[(i * 7919) % deep.length];

const results = [];
for (const conf of ['0 rules', '50 rules', '50 rules, 3 shared spaces']) {
  const root = workCopy(src);
  const data = tmpdir();
  const env = { SUTARTA_JUDGE: 'echo NONE', ...(conf.includes('shared') ? { SUTARTA_SHARED: [0, 1, 2].map((k) => `file://${space(k, 200)}`).join(' ') } : {}) };
  const s = session(root, data, env);
  if (conf.includes('shared')) s.sutarta('team', 'connect');
  if (conf !== '0 rules') fiftyRules(s, dirs, deep);
  const row = { config: conf };
  row.SessionStart = measure(() => s.start(), Math.min(RUNS, 8));
  let i = 0;
  row.UserPromptSubmit = measure(() => s.prompt(`Change ${sample(i++)} so the handler returns early.`), RUNS, 500);
  wait(1500); // the judge's verdict is in
  row['PreToolUse:Read'] = measure(() => s.pre('Read', { file_path: path.join(root, sample(i++)) }));
  row['PreToolUse:Edit'] = measure(() => s.pre('Edit', { file_path: path.join(root, sample(i++)), old_string: 'a', new_string: 'b' }));
  row['PostToolUse:Edit'] = measure(() => s.post('Edit', { file_path: path.join(root, sample(i++)), old_string: 'a', new_string: 'b' }));
  row['PreToolUse:Bash'] = measure(() => s.pre('Bash', { command: `go test ./${path.dirname(sample(i++))}/...` }));
  row['PostToolUse:Bash'] = measure(() => s.post('Bash', { command: `go test ./${path.dirname(sample(i++))}/...` }, { stdout: 'ok' }));
  row.Stop = measure(() => s.stop(true));
  row.SubagentStart = measure(() => execFileSync('sh', [path.join(PLUGIN, 'adapters/claude-code/run.sh'), 'SubagentStart'], { input: JSON.stringify({ ...s.base, agent_id: 'a', agent_type: 'general-purpose' }), env: { ...process.env, ...s.env } }));
  const turn = Object.entries(TURN).reduce((a, [k, n]) => a + n * row[k].p50, 0);
  row.turnMs = turn;
  row.share = +(100 * turn / TURN_MS).toFixed(1);
  results.push(row);
  process.stderr.write(`done: ${conf}\n`);
}

const hooks = Object.keys(BUDGET);
console.log(`Repo: ${opt('repo', null) ? path.basename(src) : 'generated'}, ${nFiles.toLocaleString('en')} files; ${RUNS} calls a hook; ${os.platform()} ${os.arch()}, Node ${process.versions.node}`);
console.log(`| Hook | budget p95 | ${results.map((r) => r.config).join(' | ')} |`);
console.log(`|---|---|${results.map(() => '---').join('|')}|`);
for (const h of hooks) console.log(`| ${h} | ${BUDGET[h]} ms | ${results.map((r) => `${r[h].p50} / ${r[h].p95} ms`).join(' | ')} |`);
console.log(`| A turn's hooks (p50 sum) | ${(TURN_MS * 0.1) | 0} ms | ${results.map((r) => `${r.turnMs} ms, ${r.share}% of ${TURN_MS / 1000} s`).join(' | ')} |`);
const over = [
  ...results.flatMap((r) => hooks.filter((h) => r[h][GATE] > BUDGET[h] * SCALE).map((h) => `${r.config}: ${h} ${GATE} ${r[h][GATE]} ms > ${BUDGET[h] * SCALE} ms`)),
  ...results.filter((r) => r.turnMs > TURN_MS * 0.1 * SCALE).map((r) => `${r.config}: a turn's hooks ${r.turnMs} ms > ${TURN_MS * 0.1 * SCALE} ms`),
];
if (opt('json', null)) fs.writeFileSync(opt('json'), JSON.stringify({ files: nFiles, runs: RUNS, results }, null, 2));
if (over.length) console.log(`Over budget:\n${over.join('\n')}`);
if (args.includes('--budget') && over.length) process.exit(1);
