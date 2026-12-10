// How the hooks scale with years of memories and several shared memories (rooms): room 1 holds N
// memories across 40 projects (most of them ended, as they would be after years), the other rooms
// up to 1,000 each for other projects. Prints the time per hook call (through run.sh, as Claude
// Code calls it) and how many characters the hooks put into Claude's context.
//   node tests/bench/scale.mjs [--rooms 1,3,5] [N ...]     (default: rooms 1; N 0 1000 5000 20000)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, git } from '../adapters/claude-code/flow.mjs';
import { tmpdir } from '../helpers.mjs';
import { serialize } from '../../core/frontmatter.js';
import { identify } from '../../core/project.js';
import { identityOf } from '../../core/repos.js';

const TOPICS = ['login, logout, user session', 'horizon, queue workers', 'checkout, payment', 'invoices, billing', 'search index', 'image uploads', 'email templates', 'feature flags', 'rate limits', 'webhooks'];
const args = process.argv.slice(2);
let roomCounts = [1];
const ri = args.indexOf('--rooms');
if (ri >= 0) { roomCounts = args[ri + 1].split(',').map(Number); args.splice(ri, 2); }
const sizes = args.map(Number); if (!sizes.length) sizes.push(0, 1000, 5000, 20000);
const ENV_VALUE = 'bench-db-password-4f9c2a';

function memory(i, repo, salt = 0) {
  const kinds = ['hold', 'task', 'moment', 'block', 'note'];
  const kind = kinds[i % kinds.length];
  const ended = Math.floor(i / 5) % 10 < 8; // after years, most have ended
  const d = new Date(Date.UTC(2023, 0, 1) + i * 3600e3).toISOString();
  const id = `${d.slice(0, 10).replace(/-/g, '')}-${((i * 16 + salt) >>> 0).toString(16).padStart(8, '0')}`;
  const meta = { format: 1, id, status: ended ? 'ended' : 'active', audience: 'team', recorded_at: d, kind, decided_by: ['Ana'], said_at: d.slice(0, 10), recorded_by: 'Ana', why: 'a reason someone gave', repo };
  if (kind === 'hold') Object.assign(meta, { until: 'the review is done', paths: [`area${i % 50}/**`] });
  if (kind === 'task') meta.task = `task ${i % 30}`;
  if (kind === 'moment') Object.assign(meta, { before: 'git commit', run: `make check${i % 7}` });
  if (kind === 'block') Object.assign(meta, { run: [`make wipe${i}`], paths: [], state: 'active' });
  if (kind === 'note') meta.about = TOPICS[Math.floor(i / 50) % TOPICS.length];
  if (ended) Object.assign(meta, { ended_at: d, ended_by: 'Ana', ended_why: 'done' });
  return { id, text: serialize(meta, `Rule number ${i}: something the team agreed, in one sentence of about this length.`) };
}

const commitAll = (w, msg) => {
  execFileSync('git', ['add', '-A'], { cwd: w });
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', 'commit', '-qm', msg], { cwd: w });
  execFileSync('git', ['push', '-q', 'origin', 'HEAD:main'], { cwd: w });
};

// A bare room repo and a working copy of it: `prefix` names its projects, n memories among them.
function room(prefix, n, salt) {
  const bare = path.join(tmpdir(), `${prefix}.git`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const w = tmpdir();
  execFileSync('git', ['clone', '-q', bare, w], { stdio: 'ignore' });
  const repos = Object.fromEntries(Array.from({ length: 40 }, (_, k) => [`${prefix}${k}`, { match: [`example.invalid/acme/${prefix}${k}`] }]));
  fs.writeFileSync(path.join(w, 'repos.json'), JSON.stringify({ version: 1, repos }));
  fs.mkdirSync(path.join(w, 'memories'));
  for (let i = 0; i < n; i++) { const m = memory(i, `${prefix}${i % 40}`, salt); fs.writeFileSync(path.join(w, 'memories', `${m.id}.md`), m.text); }
  commitAll(w, 'years');
  return { bare, w };
}

const kb = (dirs) => dirs.filter((d) => fs.existsSync(d)).reduce((a, d) => a + Number(execFileSync('du', ['-sk', d]).toString().split('\t')[0]), 0);
const time = (f, k = 5) => { const a = process.hrtime.bigint(); let out; for (let i = 0; i < k; i++) out = f(); return [Number(process.hrtime.bigint() - a) / 1e6 / k, out]; };
const size = (o) => (o?.hookSpecificOutput?.additionalContext || '').length;

const rows = [];
for (const n of sizes) for (const R of roomCounts) {
  const rooms = [room('p', n, 0), ...Array.from({ length: R - 1 }, (_, k) => room(`r${k}q`, Math.min(n, 1000), k + 1))];
  const root = project(); git(root, 'remote', 'add', 'origin', 'https://example.invalid/acme/p0.git');
  fs.writeFileSync(path.join(root, '.env'), `DB_PASSWORD=${ENV_VALUE}\n`);
  const env = { SUTARTA_SHARED: rooms.map((r) => `file://${r.bare}`).join(' ') };
  const data = tmpdir();
  const [start] = time(() => session(root, data, env), 1);
  const s = session(root, data, env);
  s.sutarta('team', 'connect');
  const [first] = time(() => s.prompt('Change the login page so it remembers the email.'), 1); // after connect wrote: the index is rebuilt once
  const [tp, op] = time(() => s.prompt('Change the login page so it remembers the email.'));
  const [warm] = time(() => s.start(), 3);
  const [te] = time(() => s.pre('Edit', { file_path: path.join(root, 'server/api/checks.js'), old_string: 'a', new_string: 'b' }));
  // A repo no room lists and no rule reaches, on the same machine: a Read there should not start Node.
  const other = project(); git(other, 'remote', 'add', 'origin', 'https://example.invalid/else/other.git');
  const so = session(other, data, env);
  const [tro] = time(() => so.pre('Read', { file_path: path.join(other, 'README.md') }), 10);
  const [tl, ol] = time(() => s.prompt('Is there anything on hold?'), 1);
  const s2 = session(root, tmpdir(), env);
  const [, on] = time(() => s2.prompt('Fix the logout button on the login page.'), 1);
  const [ic] = time(() => identify(root), 5);
  identityOf(root, data);
  const [iw] = time(() => identityOf(root, data), 5);
  // A hold that reaches the file read.
  s.prompt('Leave the server code alone until the review is done.');
  s.sutarta('remember', '--kind', 'hold', '--text', 'Leave server code alone', '--who', 'me', '--why', 'review', '--until', 'the review is done', '--paths', 'server/**');
  const [trh] = time(() => s.pre('Read', { file_path: path.join(root, 'server/api/checks.js') }));
  // A teammate's memory that holds a value of this project's .env: the index must not keep it, and
  // must not be rebuilt at every hook because of it.
  execFileSync('git', ['pull', '-q', '--no-rebase', 'origin', 'main'], { cwd: rooms[0].w, stdio: 'ignore' });
  const m = memory(4, 'p1', 9);
  fs.writeFileSync(path.join(rooms[0].w, 'memories', `${m.id}.md`), m.text.replace('Rule number', `The staging password is ${ENV_VALUE}. Rule number`));
  commitAll(rooms[0].w, 'env value');
  s.start();
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 2100); // past the two seconds a changed folder is read in full
  s.prompt('Change the login page.');
  const [tpe] = time(() => s.prompt('Change the login page so it remembers the email.'));
  const idx = kb([path.join(data, 'cache'), ...fs.readdirSync(path.join(data, 'projects')).map((k) => path.join(data, 'projects', k, 'cache'))]);
  rows.push({
    memories: n, rooms: R, 'first start ms': Math.round(start), 'later start ms': Math.round(warm), 'identity cold/warm ms': `${ic.toFixed(1)}/${iw.toFixed(2)}`,
    'after a write ms': Math.round(first), 'prompt ms': Math.round(tp), 'prompt ms, .env value in room': Math.round(tpe), 'edit ms': Math.round(te),
    'read ms, unrelated repo': Math.round(tro), 'read ms, a hold reaches': Math.round(trh),
    'prompt ctx chars': size(op), 'topic prompt ctx chars': size(on), '"on hold?" ctx chars': size(ol),
    'index KB': idx, 'clones MB': +(kb([path.join(data, 'shared')]) / 1024).toFixed(1),
  });
  process.stderr.write(`done ${n} x ${R}\n`);
}
console.table(rows);
