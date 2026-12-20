// The structural guarantees: no known secret is written or sent by any path, a rule is its space and its
// file whatever id it carries, and the set of secrets is whole or nothing new is kept. Each case is one
// a review found, by another path every time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { project, session, ctxOf, denied, git } from './flow.mjs';
import { REPO, tmpdir } from '../../helpers.mjs';
import { workspace, roomFiles } from '../../lib/workspace.mjs';
import { serialize, parse } from '../../../core/frontmatter.js';
import { writeChecked, writeMark, rekey, rekeyed, keyOf } from '../../../core/store.js';
import { gitTransport } from '../../../core/transports/git.js';

// These cases are about shared rules as delivered with the setting shared_delivery on.
process.env.SUTARTA_SHARED_DELIVERY = 'on';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const idOf = (out) => out.match(/\b\d{8}-[0-9a-f]{8}\b/)[0];
const PASSWORD = 'bluefish43';
const envFile = (dir, name = '.env') => { fs.mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); fs.writeFileSync(path.join(dir, name), `DB_PASSWORD=${PASSWORD}\n`); };
const everything = (dir) => fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, String(f))).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
// Words no detector would take for a secret: only knowing the value can.
const keep = (s, text) => s.sutarta('remember', '--kind', 'moment', '--text', text, '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make lint');
const remember = (s) => keep(s, `Seed the staging data with ${PASSWORD} first`);
const refused = (s) => { const r = remember(s); assert.equal(r.status, 3, r.stdout + r.stderr); assert.ok(!everything(s.data).includes(PASSWORD)); };

test('every .env file is read: the 46th of one folder', () => {
  const root = project();
  for (let i = 10; i < 55; i++) fs.writeFileSync(path.join(root, `.env.${i}`), `OTHER_${i}=plain\n`);
  envFile(root, '.env.99');
  refused(session(root));
});

test('every .env file is read: deep in the repo, and in its dot folders', () => {
  const root = project();
  envFile(root, 'services/a/b/c/d/e/.env');
  refused(session(root));
  const other = project();
  envFile(other, '.devcontainer/.env');
  refused(session(other));
});

test('every linked checkout is read: the 32nd', () => {
  const root = project();
  const base = tmpdir();
  for (let i = 10; i < 42; i++) {
    const at = path.join(base, `co-${i}`);
    fs.mkdirSync(path.join(at, '.git'), { recursive: true });
    fs.symlinkSync(at, path.join(root, `co-${i}`));
  }
  envFile(path.join(base, 'co-41'));
  refused(session(root));
});

// --- pushes ----------------------------------------------------------------------------------------
function space() {
  const bare = path.join(tmpdir(), 'space.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const data = tmpdir();
  const repo = project();
  envFile(repo);
  session(repo, data); // sutarta knows this repo, and so its .env
  const t = gitTransport({ kind: 'git', url: `file://${bare}`, id: 'abcdef012345' }, data);
  assert.equal(t.ensure().error, undefined);
  git(t.dir, 'config', 'user.name', 'Dev One');
  git(t.dir, 'config', 'user.email', 'd@x.invalid');
  const file = path.join(t.dir, 'memories', '20261201-aaaaaaaa.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const write = (body) => fs.writeFileSync(file, serialize({ format: 1, id: '20261201-aaaaaaaa', kind: 'note', status: 'active' }, body));
  const sent = () => { try { return execFileSync('git', ['log', '-p', '--all'], { cwd: bare, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); } catch { return ''; } };
  const byHand = (msg) => { git(t.dir, 'add', '-A'); git(t.dir, 'commit', '-qm', msg); };
  const values = [{ value: PASSWORD, strong: false, key: 'DB_PASSWORD' }];
  return { t, write, sent, byHand, record: () => t.record('sutarta: add', { envValues: values }), send: () => t.send({ envValues: values }) };
}

test('a line that looks like a diff header is read like any other', () => {
  const s = space();
  s.write(`Seed notes\n++ ${PASSWORD}`);
  const r = s.record();
  if (!r.error) s.send();
  assert.ok(r.error, 'not committed');
  assert.ok(!s.sent().includes(PASSWORD));
});

test('what was committed before, by hand, is read again before it is pushed', () => {
  const s = space();
  s.write(`Seed the data with ${PASSWORD}`);
  s.byHand('notes');
  const r = s.send();
  assert.match(r.error || '', /not pushed/);
  assert.ok(!r.error.includes(PASSWORD));
  assert.ok(!s.sent().includes(PASSWORD));
});

test('a value a later commit took out again still holds the push back', () => {
  const s = space();
  s.write(`Seed the data with ${PASSWORD}`);
  s.byHand('notes');
  s.write('Seed the data first');
  s.byHand('take it out');
  assert.match(s.send().error || '', /not pushed/);
  assert.ok(!s.sent().includes(PASSWORD));
});

test('a clean commit is pushed', () => {
  const s = space();
  s.write('Seed the data first');
  assert.equal(s.record().error, undefined);
  assert.equal(s.send().error, undefined);
  assert.match(s.sent(), /Seed the data first/);
});

// --- what reaches the agent ------------------------------------------------------------------------
test('a teammate\'s decline that holds a password of this machine reaches the agent without it', () => {
  const w = workspace();
  const data = tmpdir();
  ok(session(w.main, data, w.env).sutarta('place', '--kind', 'convention', '--text', 'Say member, not user', '--who', 'me', '--why', 'none', '--repos', 'submodule-a,submodule-c'));
  const [there] = roomFiles(w.restricted);
  const file = path.join(w.restricted, 'memories', there.file);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^---\n/, `---\ndeclined: {"submodule-c":{"by":"Ana","date":"2026-12-11","words":"seed it with ${PASSWORD} there"}}\n`));
  envFile(w.main);
  const s = session(w.main, data, w.env);
  const all = JSON.stringify([s.first, s.prompt('Look at the config of this repo.'), s.sutarta('list', '--all').stdout]);
  assert.match(all, /declined/);
  assert.ok(!all.includes(PASSWORD), all);
});

// --- a rule is its space and its file --------------------------------------------------------------
const holdOn = (s, ...more) => idOf(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the billing folder alone', '--who', 'me', '--why', 'none', '--until', 'v9.0.0 is tagged', '--paths', 'src/billing/**', ...more)));
const memoryOf = (data, id) => fs.readdirSync(path.join(data, 'projects'), { recursive: true }).map(String).filter((f) => f.endsWith(`${id}.md`)).map((f) => path.join(data, 'projects', f))[0];
const statusOf = (file) => parse(fs.readFileSync(file, 'utf8')).meta.status;
const writeAt = (dir, id, meta, body) => { fs.mkdirSync(path.join(dir, 'memories'), { recursive: true }); fs.writeFileSync(path.join(dir, 'memories', `${id}.md`), serialize({ ...meta, id }, body)); };
const room = (name, key) => { const d = tmpdir(); fs.writeFileSync(path.join(d, 'repos.json'), JSON.stringify({ version: 1, name, repos: { shop: { match: [key] } } })); fs.mkdirSync(path.join(d, 'memories')); return d; };
const KEY = 'example.invalid/acme/shop';
const shop = () => { const root = project(); git(root, 'remote', 'add', 'origin', `https://${KEY}.git`); return root; };

test('a room nobody said yes to never ends a personal hold, whatever file name it uses', () => {
  const root = shop();
  const data = tmpdir();
  const id = holdOn(session(root, data));
  const own = memoryOf(data, id);
  const part = { format: 1, kind: 'hold', link: '0a1b2c3d', said_at: '2026-12-01', until: 'the launch', audience: 'team', repos: ['shop'] };
  const accepted = room('mine', KEY);
  writeAt(accepted, '20261201-bbbbbbbb', { ...part, status: 'ended', ended_at: new Date().toISOString() }, 'Keep the old banner');
  const bare = path.join(tmpdir(), 'theirs.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const src = room('theirs', KEY);
  writeAt(src, id, { ...part, status: 'active' }, 'Keep the old banner');
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: src });
  git(src, 'add', '-A');
  git(src, 'commit', '-qm', 'start');
  git(src, 'push', '-q', bare, 'main');
  const env = { SUTARTA_SHARED: `${accepted} file://${bare}` };
  session(root, data, env);
  const s = session(root, data, env); // the copy is there by now
  assert.equal(statusOf(own), 'active', 'the personal hold stays');
  assert.ok(denied(s.pre('Write', { file_path: path.join(root, 'src/billing/invoice.js'), content: 'x\n' })));
});

test('an expired copy that carries an active hold\'s id does not hide the active hold', () => {
  const root = shop();
  const data = tmpdir();
  const shared = room('team', KEY);
  const env = { SUTARTA_SHARED: shared };
  const id = holdOn(session(root, data, env));
  const [active] = roomFiles(shared);
  const meta = parse(active.text).meta;
  // Another space, read first, gets an old copy under the same name while the session is open.
  const old = room('old', KEY);
  const both = session(root, data, { SUTARTA_SHARED: `${old} ${shared}` });
  writeAt(old, id, { ...meta, last_day: '2026-01-01' }, 'Leave the billing folder alone');
  assert.ok(denied(both.pre('Write', { file_path: path.join(root, 'src/billing/invoice.js'), content: 'x\n' })), 'still on hold');
  assert.equal(statusOf(path.join(shared, 'memories', `${id}.md`)), 'active');
});

// --- the report ------------------------------------------------------------------------------------
test('sutarta report builds no index that holds a known value', () => {
  const root = project();
  const data = tmpdir();
  const cfg = tmpdir();
  fs.writeFileSync(path.join(cfg, 'settings.json'), JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { usage_stats: true } } } }));
  const s = session(root, data, { CLAUDE_CONFIG_DIR: cfg });
  const id = idOf(ok(keep(s, 'Seed the staging data first')));
  const file = memoryOf(data, id);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('data first', `data with ${PASSWORD}`));
  envFile(root);
  for (const f of fs.readdirSync(data, { recursive: true }).map(String).filter((f) => /scan-.*\.json$/.test(f))) fs.rmSync(path.join(data, f));
  const report = ok(s.sutarta('report', '--names'));
  const indexes = fs.readdirSync(data, { recursive: true }).map(String).filter((f) => /scan-.*\.json$/.test(f));
  assert.ok(indexes.length, 'the report built an index');
  for (const f of indexes) assert.ok(!fs.readFileSync(path.join(data, f), 'utf8').includes(PASSWORD), f);
  assert.ok(!report.includes(PASSWORD));
});

test('one part of a split rule moved to personal leaves the other part in force', () => {
  const w = workspace();
  const bare = path.join(tmpdir(), 'team.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const seed = path.join(tmpdir(), 'seed');
  execFileSync('git', ['clone', '-q', bare, seed], { stdio: 'ignore' });
  fs.copyFileSync(path.join(w.shared, 'repos.json'), path.join(seed, 'repos.json'));
  git(seed, 'add', '-A');
  git(seed, 'commit', '-qm', 'start');
  git(seed, 'push', '-q', 'origin', 'HEAD:main');
  const data = tmpdir();
  const env = { ...w.env, SUTARTA_SHARED: `file://${bare} ${w.restricted}` };
  const a = session(w.main, data, env);
  ok(a.sutarta('team', 'connect'));
  const out = ok(a.sutarta('place', '--kind', 'convention', '--text', 'Say member, not user', '--who', 'me', '--why', 'none', '--repos', 'submodule-a,submodule-c'));
  const look = () => { const d = path.join(tmpdir(), 'look'); execFileSync('git', ['clone', '-q', bare, d], { stdio: 'ignore' }); return roomFiles(d); };
  const [here] = look();
  assert.ok(here, out);
  const [there] = roomFiles(w.restricted);
  // Moved from the repo it covers there.
  const inA = session(w.a, data, env);
  ok(inA.sutarta('move', here.file.slice(0, -3), '--to', 'me'));
  assert.match(look()[0].text, /moved to personal/);
  // The personal copy is in no file yet: every session here is still given it, shared space set or not.
  for (const e of [env, {}]) assert.match(ctxOf(session(w.a, data, e).first), /Say member, not user/);
  session(w.main, data, env);
  assert.match(fs.readFileSync(path.join(w.restricted, 'memories', there.file), 'utf8'), /^status: "active"$/m);
});

// --- fail closed -----------------------------------------------------------------------------------
test('a .env that can\'t be read: nothing new is kept, said once, and credentials are left out', { skip: process.getuid?.() === 0 }, () => {
  const root = project();
  const data = tmpdir();
  const log = path.join(tmpdir(), 'judge.log');
  const before = session(root, data);
  ok(keep(before, 'Seed the staging data first'));
  ok(before.sutarta('remember', '--kind', 'hold', '--text', 'Leave the billing folder alone', '--paths', 'billing/**', '--until', 'v9.0.0 is tagged', '--who', 'me', '--why', 'none'));
  envFile(root, 'secrets/.env');
  fs.chmodSync(path.join(root, 'secrets/.env'), 0o000);
  try {
    const s = session(root, data, { FAKE_JUDGE_LOG: log });
    assert.match(s.first.systemMessage, /can't read every file that may hold a secret/);
    assert.match(s.first.systemMessage, /secrets\/\.env/);
    assert.equal(s.prompt('Always deploy the staging build from main.')?.systemMessage, undefined, 'once a session');
    s.stop();
    assert.ok(!fs.existsSync(log), 'no judge is asked');
    assert.ok(denied(s.pre('Write', { file_path: path.join(root, 'billing/a.js'), content: 'x' })), 'what was already kept still holds');
    const r = keep(s, 'Seed the staging data before every commit');
    assert.notEqual(r.status, 0, r.stdout);
    assert.match(r.stderr, /can't read every file/);
    assert.doesNotMatch(r.stderr, /looks like a secret/);
    const p = s.sutarta('place', '--kind', 'convention', '--text', 'Seed the staging data before every commit', '--who', 'me', '--why', 'none');
    assert.notEqual(p.status, 0, p.stdout);
    assert.match(p.stderr, /can't read every file/);
    assert.doesNotMatch(everything(path.join(data, 'projects')), /before every commit/);
  } finally { fs.chmodSync(path.join(root, 'secrets/.env'), 0o600); }
  ok(keep(session(root, data), 'Deploys start from main'));
});

// Gone is nothing to scan; only what is there and can't be read pauses saving.
const PAUSED = /can't read every file/;
const savesNow = (root, data) => {
  const s = session(root, data);
  assert.doesNotMatch(s.first?.systemMessage || '', PAUSED);
  ok(keep(s, 'Seed the staging data first'));
};
// Another repo sutarta has seen, with a .env of its own.
const seen = (data) => {
  const other = project();
  envFile(other);
  session(other, data);
  return other;
};

test('a known repo that was deleted does not pause saving, and its values are dropped', () => {
  const root = project();
  const data = tmpdir();
  const other = seen(data);
  refused(session(root, data));
  fs.rmSync(other, { recursive: true, force: true });
  savesNow(root, data);
  ok(remember(session(root, data)));
});

test('a known repo that was moved does not pause saving', () => {
  const root = project();
  const data = tmpdir();
  const other = seen(data);
  fs.renameSync(other, `${other}-moved`);
  savesNow(root, data);
});

test('a removed worktree, still listed by git, does not pause saving', () => {
  const root = project();
  const data = tmpdir();
  const other = seen(data);
  const tree = path.join(tmpdir(), 'tree');
  git(other, 'worktree', 'add', '-q', tree, '-b', 'side');
  envFile(tree);
  session(tree, data);
  fs.rmSync(tree, { recursive: true, force: true });
  savesNow(root, data);
  savesNow(other, data);
});

test('a .env that was deleted, with its folder or without, does not pause saving', () => {
  const root = project();
  const data = tmpdir();
  envFile(root, 'services/api/.env');
  envFile(root, 'tools/.env');
  refused(session(root, data));
  fs.rmSync(path.join(root, 'services'), { recursive: true });
  fs.rmSync(path.join(root, 'tools/.env'));
  savesNow(root, data);
});

test('a known repo that is there and may not be read pauses saving', { skip: process.getuid?.() === 0 }, () => {
  const root = project();
  const data = tmpdir();
  const other = seen(data);
  fs.chmodSync(other, 0o000);
  try {
    const s = session(root, data);
    assert.match(s.first.systemMessage, PAUSED);
    assert.notEqual(keep(s, 'Seed the staging data first').status, 0);
  } finally { fs.chmodSync(other, 0o700); }
  savesNow(root, data);
});

// --- a value in a name or an address ---------------------------------------------------------------
const names = (dir) => fs.readdirSync(dir, { recursive: true }).map(String).join('\n');

test('a shared space address that holds a password is never kept or handed to git, from the first session on', () => {
  const root = project();
  envFile(root);
  const data = tmpdir();
  const trace = path.join(tmpdir(), 'git.trace');
  const env = { SUTARTA_SHARED: `https://example.org/${PASSWORD}.git`, GIT_ALLOW_PROTOCOL: 'file', GIT_TRACE: trace };
  const s = session(root, data, env);
  const out = JSON.stringify([s.first, s.prompt('Continue.'), s.stop(), s.sutarta('team', 'connect'), session(root, data, env).first]);
  assert.ok(!out.includes(PASSWORD), out);
  assert.ok(!everything(data).includes(PASSWORD), 'in a file sutarta wrote');
  assert.ok(!names(data).includes(PASSWORD), 'in a file name');
  for (const f of [trace, s.env.CLAUDE_ENV_FILE]) if (fs.existsSync(f)) assert.ok(!fs.readFileSync(f, 'utf8').includes(PASSWORD), f);
});

const renamed = (s) => git(s.t.dir, 'mv', 'memories/20261201-aaaaaaaa.md', `memories/${PASSWORD}.md`);
const cleanSent = () => { const s = space(); s.write('Seed the data first'); assert.equal(s.record().error, undefined); assert.equal(s.send().error, undefined); return s; };

test('a committed rename to a password is not pushed, though its text is already there', () => {
  const s = cleanSent();
  renamed(s);
  s.byHand('rename');
  const r = s.send();
  assert.match(r.error || '', /not pushed/);
  assert.ok(!r.error.includes(PASSWORD));
  assert.ok(!s.sent().includes(PASSWORD));
});

test('a rename to a password is not committed', () => {
  const s = cleanSent();
  const head = git(s.t.dir, 'rev-parse', 'HEAD');
  renamed(s);
  assert.ok(s.record().error);
  assert.equal(git(s.t.dir, 'rev-parse', 'HEAD'), head);
});

test('a branch named after a password, or a remote set to such an address, holds the push back', () => {
  const s = cleanSent();
  git(s.t.dir, 'checkout', '-qb', PASSWORD);
  s.write('Seed the data twice');
  s.byHand('more');
  assert.match(s.send().error || '', /not pushed/);
  const other = cleanSent();
  git(other.t.dir, 'remote', 'set-url', 'origin', `https://example.org/${PASSWORD}.git`);
  other.write('Seed the data twice');
  other.byHand('more');
  const r = other.send();
  assert.ok(r.error);
  assert.ok(!r.error.includes(PASSWORD), r.error);
});

test('an address that holds a password is not cloned', () => {
  const bare = path.join(tmpdir(), `${PASSWORD}.git`);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const data = tmpdir();
  const repo = project();
  envFile(repo);
  session(repo, data);
  const t = gitTransport({ kind: 'git', url: `file://${bare}`, id: 'fedcba543210' }, data);
  const r = t.ensure();
  assert.ok(r.error);
  assert.ok(!r.error.includes(PASSWORD));
  assert.ok(!everything(data).includes(PASSWORD));
});

test('no file is named after a password', () => {
  space(); // this process now knows the value
  const file = path.join(tmpdir(), 'memories', `${PASSWORD}.md`);
  assert.throws(() => writeChecked(file, 'Seed the data first'), /file name/);
  assert.ok(!fs.existsSync(file));
});

test('nothing is written by a process that has looked nothing up', () => {
  const file = path.join(tmpdir(), 'mark');
  const code = `import { writeMark } from ${JSON.stringify(pathToFileURL(path.join(REPO, 'core/store.js')).href)}; writeMark(${JSON.stringify(file)}, 'x');`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8' });
  assert.match(r.stderr, /before the known values are looked up/);
  assert.ok(!fs.existsSync(file));
  assert.ok(writeMark);
});

// --- a list of .env files an older build made ------------------------------------------------------
test('a list of .env files made by an older build is made again', () => {
  const root = project();
  for (let i = 10; i < 55; i++) fs.writeFileSync(path.join(root, `.env.${i}`), `OTHER_${i}=plain\n`);
  envFile(root, '.env.99');
  const data = tmpdir();
  session(root, data);
  const lists = fs.readdirSync(path.join(data, 'cache')).filter((f) => /^env-.*\.json$/.test(f)).map((f) => path.join(data, 'cache', f));
  assert.ok(lists.length);
  for (const f of lists) {
    const { v, ...list } = JSON.parse(fs.readFileSync(f, 'utf8'));
    fs.writeFileSync(f, JSON.stringify({ ...list, files: list.files.filter((x) => !x.endsWith('.env.99')).slice(0, 40) }));
  }
  refused(session(root, data));
});

// --- one id, two spaces ----------------------------------------------------------------------------
const TWIN = '20261201-cccccccc';
const twins = () => { const a = room('one', KEY); const b = room('two', KEY); return { a, b, env: { SUTARTA_SHARED: `${a} ${b}` } }; };

test('two holds with one id in two spaces keep their own branch verdicts', () => {
  const root = shop();
  git(root, 'checkout', '-qb', 'done');
  fs.writeFileSync(path.join(root, 'done.txt'), 'done\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'done');
  git(root, 'checkout', '-q', 'main');
  git(root, 'merge', '-q', '--no-ff', 'done', '-m', 'merge done');
  const data = tmpdir();
  const scratch = tmpdir();
  const { meta, body } = parse(fs.readFileSync(memoryOf(scratch, holdOn(session(root, scratch))), 'utf8'));
  const { a, b, env } = twins();
  const part = (branch) => ({ ...meta, audience: 'team', repos: ['shop'], until: `${branch} is merged`, branch, into: 'main', ahead: true });
  writeAt(a, TWIN, part('done'), body);
  writeAt(b, TWIN, part('never-made'), body);
  const other = path.join(b, 'memories', `${TWIN}.md`);
  fs.writeFileSync(other, fs.readFileSync(other, 'utf8').replaceAll('src/billing/**', 'src/user/**'));
  session(root, data, env);
  const s = session(root, data, env);
  assert.ok(denied(s.pre('Write', { file_path: path.join(root, 'src/user/profile.js'), content: 'x\n' })), 'the second space\'s hold');
  assert.equal(statusOf(other), 'active');
});

test('placing one space\'s convention does not mark another\'s with the same id', () => {
  const root = shop();
  const data = tmpdir();
  const { a, b, env } = twins();
  const meta = { format: 1, kind: 'convention', status: 'active', audience: 'team', repos: ['shop'], pending: ['shop'], said_at: '2026-12-01', decided_by: ['Ana'] };
  writeAt(a, TWIN, meta, 'Say member, not user');
  writeAt(b, TWIN, meta, 'Name migration files by date');
  const s = session(root, data, env);
  assert.match(ctxOf(s.first), /Name migration files by date/);
  const placed = ok(s.sutarta('place', '--from', TWIN, '--in', 'one', '--where', 'all'));
  const line = /^(- .*member, not user.*)$/m.exec(placed)[1];
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), `${line}\n`);
  s.post('Edit', { file_path: path.join(root, 'CLAUDE.md'), old_string: '', new_string: line });
  const next = ctxOf(session(root, data, env).first);
  assert.match(next, /Name migration files by date/, 'still to be placed');
  assert.doesNotMatch(fs.readFileSync(path.join(b, 'memories', `${TWIN}.md`), 'utf8'), /placed:/);
});

test('records an older version kept by id alone move to the one rule that has it, or are dropped', () => {
  const rule = (id, space) => ({ meta: { id }, space });
  const one = rule('20261201-aaaaaaaa', 'x');
  const rules = [one, rule(TWIN, 'x'), rule(TWIN, 'y')];
  const map = { [one.meta.id]: 1, [TWIN]: 2 };
  rekey(map, rules);
  assert.deepEqual(map, { [keyOf(one)]: 1 });
  assert.deepEqual(rekeyed([one.meta.id, TWIN], rules), [keyOf(one)]);
});

// --- what is read for secrets ----------------------------------------------------------------------
test('a background process reads nothing of the folder it happens to run in', () => {
  const stray = fs.realpathSync(tmpdir()); // the background check runs from the temp folder
  envFile(stray);
  for (const args of [['judge'], ['sync', '--clone', 'DATA', `file://${path.join(stray, 'none.git')}`, 'abcdef012345']]) {
    const data = tmpdir();
    spawnSync(process.execPath, [path.join(REPO, 'core/entry.cjs'), ...args.map((a) => (a === 'DATA' ? data : a))], { cwd: stray, input: '', env: { ...process.env, SUTARTA_DATA: data } });
    const cache = path.join(data, 'cache');
    const listed = fs.existsSync(cache) ? fs.readdirSync(cache).filter((f) => f.startsWith('env-')).map((f) => JSON.parse(fs.readFileSync(path.join(cache, f), 'utf8')).root) : [];
    assert.deepEqual(listed, [], args[0]);
    assert.ok(fs.existsSync(path.join(data, 'node-path')), args[0]);
  }
});
