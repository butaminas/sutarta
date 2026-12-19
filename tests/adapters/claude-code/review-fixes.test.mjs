// Cleanup, secrets across the repos a rule reaches, and delivery of shared rules: the cases a review
// of them found.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, ctxOf, nudgeOf, git, later } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace, roomFiles } from '../../lib/workspace.mjs';

const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const idOf = (out) => out.match(/\b\d{8}-[0-9a-f]{8}\b/)[0];
const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const endedOn = (file, days) => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^ended_at: .*$/m, `ended_at: ${JSON.stringify(ago(days))}`));
const moment = (s, text, ...more) => idOf(ok(s.sutarta('remember', '--kind', 'moment', '--text', text, '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make lint', ...more)));
const place = (s, text, ...more) => s.sutarta('place', '--kind', 'convention', '--text', text, '--who', 'me', '--why', 'none', ...more);
const inBackend = (s) => ctxOf(s.pre('Bash', { command: 'cd backend && npm test' }));
const held = (...dirs) => dirs.flatMap((d) => roomFiles(d)).map((f) => f.text).join('\n');

test('cleanup removes by file name: an old ended file that carries an active rule\'s id takes only itself', () => {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  const memories = path.join(w.shared, 'memories');
  const old = moment(a, 'Lint the old way before a commit');
  ok(a.sutarta('end', old, '--why', 'none needed'));
  const active = moment(a, 'Lint always before a commit');
  const file = path.join(memories, `${old}.md`);
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(old, active));
  endedOn(file, 200);
  session(w.a, data, w.env);
  assert.ok(fs.existsSync(path.join(memories, `${active}.md`)), 'the active rule stays');
  assert.ok(!fs.existsSync(file) && fs.existsSync(path.join(w.shared, 'removed', `${old}.md`)));
});

test('cleanup of a git space commits only what it removed: a staged README stays staged', async () => {
  const bare = path.join(tmpdir(), 'clean.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const ana = project();
  git(ana, 'remote', 'add', 'origin', 'https://example.invalid/acme/shop.git');
  const data = tmpdir();
  const env = { SUTARTA_SHARED: `file://${bare}` };
  const a = session(ana, data, env);
  ok(a.sutarta('team', 'connect'));
  const id = moment(a, 'Lint before a commit');
  ok(a.sutarta('end', id, '--why', 'none needed'));
  const clone = fs.readdirSync(data, { recursive: true }).map(String).filter((p) => path.basename(p) === '.git').map((p) => path.join(data, path.dirname(p)))[0];
  assert.ok(clone, 'the clone of the space');
  endedOn(path.join(clone, 'memories', `${id}.md`), 200);
  git(clone, 'commit', '-qam', 'ages');
  git(clone, 'push', '-q', 'origin', 'HEAD:main');
  fs.writeFileSync(path.join(clone, 'README.md'), 'a draft of my own\n');
  git(clone, 'add', 'README.md');

  later(data);
  session(ana, data, env);
  const log = () => execFileSync('git', ['log', '--format=%s', '--name-status', 'main'], { cwd: bare }).toString();
  for (let i = 0; i < 100 && !/remove 1 rule/.test(log()); i++) await new Promise((r) => setTimeout(r, 100));
  assert.match(log(), /remove 1 rule that ended/);
  assert.doesNotMatch(log(), /README\.md/);
  assert.equal(git(clone, 'diff', '--cached', '--name-only').trim(), 'README.md');
});

const PASSWORD = 'bluefish43';
const envFile = (dir) => fs.writeFileSync(path.join(dir, '.env'), `DB_PASSWORD=${PASSWORD}\n`);

test('secrets: --repos all from an orchestrator reads the .env of a linked checkout', () => {
  const w = workspace();
  envFile(w.backend);
  const o = session(w.orchestrator, tmpdir(), w.env);
  const r = place(o, `Use ${PASSWORD} for staging`, '--repos', 'all', '--room', 'shared');
  assert.equal(r.status, 3, r.stdout + r.stderr);
  const n = o.sutarta('remember', '--kind', 'note', '--text', `Use ${PASSWORD} for staging`, '--who', 'me', '--why', 'none', '--about', 'staging deploys', '--repos', 'all', '--room', 'shared');
  assert.equal(n.status, 3, n.stdout + n.stderr);
  const local = o.sutarta('remember', '--kind', 'moment', '--text', `Use ${PASSWORD} for staging`, '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make lint');
  assert.equal(local.status, 3, local.stdout + local.stderr);
  assert.ok(!held(w.shared, w.restricted).includes(PASSWORD));
});

test('secrets: a .env that is itself a link is read', () => {
  const w = workspace();
  const elsewhere = path.join(tmpdir(), 'backend.env');
  fs.writeFileSync(elsewhere, `DB_PASSWORD=${PASSWORD}\n`);
  fs.symlinkSync(elsewhere, path.join(w.backend, '.env'));
  for (const dir of [w.orchestrator, w.backend]) {
    const r = place(session(dir, tmpdir(), w.env), `Use ${PASSWORD} for staging`, '--repos', 'all', '--room', 'shared');
    assert.equal(r.status, 3, r.stdout + r.stderr);
  }
  assert.ok(!held(w.shared).includes(PASSWORD));
});

test('secrets: a repo the rule reaches that this session does not link to is read too', () => {
  const w = workspace();
  envFile(w.backend);
  const data = tmpdir();
  session(w.backend, data, w.env); // this machine has seen the checkout
  const b = session(w.b, data, w.env);
  for (const repos of ['backend', 'all']) {
    const r = place(b, `Use ${PASSWORD} for staging`, '--repos', repos);
    assert.equal(r.status, 3, r.stdout + r.stderr);
  }
  const kept = idOf(ok(place(b, 'Use the staging database', '--repos', 'backend')));
  const end = b.sutarta('end', kept, '--why', `it was ${PASSWORD}`);
  assert.equal(end.status, 3, end.stdout + end.stderr);
  assert.ok(!held(w.shared).includes(PASSWORD));
});

test('a rule for every repo of a space is given for the repos that space lists, not for all the session reaches', () => {
  const w = workspace();
  fs.symlinkSync(w.c, path.join(w.orchestrator, 'submodule-c'));
  const data = tmpdir();
  const s = session(w.orchestrator, data, w.env);
  ok(place(s, 'Use UTC in logs', '--repos', 'all', '--room', 'shared'));
  ok(place(s, 'Sign every release', '--repos', 'all', '--room', 'restricted'));
  const start = ctxOf(session(w.orchestrator, data, w.env).first);
  const headOf = (rule) => { const lines = start.split('\n'); let i = lines.findIndex((l) => l.includes(rule)); assert.ok(i >= 0, start); while (lines[i].startsWith('- ')) i--; return lines[i]; };
  assert.match(headOf('Use UTC'), /backend/);
  assert.doesNotMatch(headOf('Use UTC'), /submodule-c|every repo/);
  assert.match(headOf('Sign every release'), /submodule-c/);
  assert.doesNotMatch(headOf('Sign every release'), /backend|every repo/);
});

test('a shared rule ended here, in a space nobody said yes to, is not given again', () => {
  const bare = path.join(tmpdir(), 'team.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const ana = project();
  git(ana, 'remote', 'add', 'origin', 'https://example.invalid/acme/shop.git');
  const ben = tmpdir();
  execFileSync('git', ['clone', '-q', ana, ben]);
  git(ben, 'remote', 'set-url', 'origin', 'https://example.invalid/acme/shop.git');
  const env = { SUTARTA_SHARED: `file://${bare}` };
  const a = session(ana, tmpdir(), env);
  ok(a.sutarta('team', 'connect'));
  const id = idOf(ok(place(a, 'Say member, not user', '--repos', 'all')));
  const benData = tmpdir();
  const b = session(ben, benData, env);
  b.start();
  assert.match(ctxOf(session(ben, benData, env).first), /Say member/);
  ok(b.sutarta('end', id, '--why', 'none needed'));
  assert.doesNotMatch(ctxOf(session(ben, benData, env).first), /Say member/);
});

test('a convention split over two spaces and ended where only one is read ends in the other too', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  ok(place(m, 'Say member, not user', '--repos', 'submodule-a,submodule-c'));
  const [here] = roomFiles(w.shared);
  const [there] = roomFiles(w.restricted);
  const one = session(w.a, tmpdir(), { SUTARTA_SHARED: w.shared });
  ok(one.sutarta('end', here.file.slice(0, -3), '--why', 'none needed'));
  assert.match(held(w.restricted), /status: "active"/);
  session(w.a, data, w.env); // reads both; this repo is listed in the first only
  assert.match(held(w.restricted), /status: "ended"/);
  assert.doesNotMatch(ctxOf(session(w.c, data, w.env).first), /Say member/);
  assert.ok(there);
});

test('an end also reaches a part this repo\'s own space holds for other repos', () => {
  const w = workspace();
  const data = tmpdir();
  ok(place(session(w.main, data, w.env), 'Say member, not user', '--repos', 'submodule-a,submodule-c'));
  const [there] = roomFiles(w.restricted);
  const one = session(w.c, tmpdir(), { SUTARTA_SHARED: w.restricted });
  ok(one.sutarta('end', there.file.slice(0, -3), '--why', 'none needed'));
  assert.match(held(w.shared), /status: "active"/);
  session(w.backend, data, w.env); // listed in shared, where the part is for submodule-a only
  assert.match(held(w.shared), /status: "ended"/);
});

test('cleanup keeps an ended part of a split rule where the other part cannot be seen, so its end can still travel', () => {
  const w = workspace();
  const data = tmpdir();
  ok(place(session(w.main, data, w.env), 'Say member, not user', '--repos', 'submodule-a,submodule-c'));
  const [here] = roomFiles(w.shared);
  const onlyShared = { SUTARTA_SHARED: w.shared };
  const one = session(w.a, tmpdir(), onlyShared);
  ok(one.sutarta('end', here.file.slice(0, -3), '--why', 'none needed'));
  endedOn(path.join(w.shared, 'memories', here.file), 200);
  session(w.a, one.data, onlyShared);
  assert.equal(roomFiles(w.shared).length, 1);
});

test('a line in the instruction file drops a shared rule only when it says the same, not when it contains it', () => {
  const w = workspace();
  const data = tmpdir();
  ok(place(session(w.main, data, w.env), 'Use npm', '--repos', 'backend'));
  fs.appendFileSync(path.join(w.backend, 'CLAUDE.md'), '- Never use npm — Ana, 2026-12-01\n');
  assert.match(ctxOf(session(w.backend, data, w.env).first), /- Use npm — /);
  fs.appendFileSync(path.join(w.backend, 'CLAUDE.md'), '- Use npm. — Ana, 2026-12-01\n');
  assert.doesNotMatch(ctxOf(session(w.backend, data, w.env).first), /- Use npm — /);
});

test('a muted remark does not quiet a new rule written after it', () => {
  const root = project();
  const s = session(root);
  const long = `From now on the export screen has to list the archived invoices as well${', sorted by the day each of them was issued and then by number'.repeat(6)}.`;
  const more = `${long} Every PR must wait for review-bot comments before it's marked ready.`;
  const skip = () => s.stop(true, 'Not saved: just for this task.');
  s.prompt(long);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  skip();
  s.prompt(long);
  assert.match(nudgeOf(s.stop()), /said this before/);
  skip();
  s.prompt(long);
  assert.equal(s.stop(), null, 'muted');
  s.prompt(more);
  assert.match(nudgeOf(s.stop()), /save or skip/, 'the new rule is asked about');
});

test('shared rules that do not fit are not counted as given: the next call for that repo gives the rest', () => {
  const w = workspace();
  const data = tmpdir();
  const m = session(w.main, data, w.env);
  for (let i = 0; i < 12; i++) ok(place(m, `Rule number ${i}: ${'keep the wording of the public API stable, '.repeat(6)}end${i}`, '--repos', 'backend'));
  const s = session(w.orchestrator, data, w.env);
  s.prompt('Look at the config.');
  const rules = (text) => text.split('\n').filter((l) => l.startsWith('- Rule number')).map((l) => Number(l.split(' ')[3].replace(':', '')));
  const first = inBackend(s);
  assert.match(first, /more not shown: sutarta list/);
  const got = new Set(rules(first));
  assert.ok(got.size < 12);
  for (let i = 0; i < 12 && got.size < 12; i++) for (const n of rules(inBackend(s))) { assert.ok(!got.has(n), `rule ${n} twice`); got.add(n); }
  assert.equal(got.size, 12);
});
