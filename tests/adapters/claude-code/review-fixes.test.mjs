// Cleanup, secrets across the repos a rule reaches, and delivery of shared rules: the cases a review
// of them found.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, ctxOf, nudgeOf, denied, write, git, later } from './flow.mjs';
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
  session(w.a, data, { ...w.env, CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '90' });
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
  session(ana, data, { ...env, CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '90' });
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

// --- the second review: known secrets on every path, ends by content, cleanup that fails safe -------
const everything = (dir) => fs.readdirSync(dir, { recursive: true }).map((f) => path.join(dir, String(f))).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'utf8')).join('\n');

test('secrets: two worktrees share one project record, and the .env of each is still known', () => {
  const w = workspace();
  envFile(w.backend);
  const other = path.join(w.base, 'backend-feature');
  git(w.backend, 'worktree', 'add', '-q', other, '-b', 'feature');
  const data = tmpdir();
  session(w.backend, data, w.env);
  session(other, data, w.env); // the record now names this one
  const r = place(session(w.b, data, w.env), `Use ${PASSWORD} for staging`, '--repos', 'backend');
  assert.equal(r.status, 3, r.stdout + r.stderr);
  assert.ok(!held(w.shared).includes(PASSWORD));
});

test('secrets: a worktree sutarta never opened is read too', () => {
  const w = workspace();
  const other = path.join(w.base, 'backend-feature');
  git(w.backend, 'worktree', 'add', '-q', other, '-b', 'feature');
  envFile(other);
  const data = tmpdir();
  session(w.backend, data, w.env);
  const r = place(session(w.b, data, w.env), `Use ${PASSWORD} for staging`, '--repos', 'backend');
  assert.equal(r.status, 3, r.stdout + r.stderr);
});

test('secrets: typed in a repo with no link to the one that holds it, a value is neither stored nor sent to the judge', () => {
  const w = workspace();
  envFile(w.backend);
  const data = tmpdir();
  session(w.backend, data, w.env);
  const ui = project();
  const log = path.join(tmpdir(), 'judge.log');
  const s = session(ui, data, { FAKE_JUDGE_LOG: log });
  s.prompt(`Always use ${PASSWORD} for staging`);
  s.stop();
  const sent = fs.existsSync(log) ? fs.readFileSync(log, 'utf8') : '';
  assert.ok(!sent.includes(PASSWORD), sent);
  assert.ok(!everything(data).includes(PASSWORD));
  assert.ok(denied(s.pre('Write', { file_path: path.join(ui, 'CLAUDE.md'), content: `Use ${PASSWORD} for staging\n` })));
});

test('secrets: a remark kept before the value was known is not sent to the judge afterwards', () => {
  const w = workspace();
  const data = tmpdir();
  const ui = project();
  const s = session(ui, data);
  s.prompt(`Always use ${PASSWORD} for the staging deploys`);
  s.stop();
  envFile(w.backend);
  session(w.backend, data);
  const log = path.join(tmpdir(), 'judge.log');
  const t = session(ui, data, { FAKE_JUDGE_LOG: log });
  t.prompt('Always deploy the staging build from main.');
  t.stop();
  assert.match(fs.readFileSync(log, 'utf8'), /staging/);
  assert.ok(!fs.readFileSync(log, 'utf8').includes(PASSWORD));
});

// A rule split over two spaces, its part in `shared` to be ended on a machine that reads only that one.
function splitEnded() {
  const w = workspace();
  const data = tmpdir();
  moment(session(w.main, data, w.env), 'Lint before a commit', '--repos', 'submodule-a,submodule-c');
  const [here] = roomFiles(w.shared);
  const [there] = roomFiles(w.restricted);
  const end = () => ok(session(w.a, tmpdir(), { SUTARTA_SHARED: w.shared }).sutarta('end', here.file.slice(0, -3), '--why', 'none needed'));
  return { w, data, here: here.file.slice(0, -3), end, partThere: path.join(w.restricted, 'memories', there.file) };
}
const statusOf = (file) => /^status: "(\w+)"$/m.exec(fs.readFileSync(file, 'utf8'))[1];
const retext = (file) => fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace('Lint before a commit', 'Sign the release before a commit'));

test('the id written in a file is only a label: the part is ended by its file, and the rule whose id it carries stays', () => {
  const { w, data, end, partThere } = splitEnded();
  const other = moment(session(w.main, data, w.env), 'Tag the release before a commit', '--repos', 'submodule-c');
  const unrelated = path.join(w.restricted, 'memories', `${other}.md`);
  fs.writeFileSync(partThere, fs.readFileSync(partThere, 'utf8').replace(/^id: .*$/m, `id: "${other}"`));
  end();
  const start = ctxOf(session(w.a, data, w.env).first);
  assert.equal(statusOf(unrelated), 'active', 'the unrelated rule stays in force');
  assert.equal(statusOf(partThere), 'ended', 'linked to the ended part and says the same');
  assert.doesNotMatch(start, /doesn't match/);
});

test('an end does not reach a part whose text is not the ended rule\'s, and says so once', () => {
  const { w, data, end, partThere } = splitEnded();
  retext(partThere);
  end();
  assert.match(ctxOf(session(w.a, data, w.env).first), /doesn't match/);
  assert.equal(statusOf(partThere), 'active');
  assert.doesNotMatch(ctxOf(session(w.a, data, w.env).first), /doesn't match/, 'said once');
});

test('end on this machine leaves a part with other text, and says so', () => {
  const { w, data, here, partThere } = splitEnded();
  retext(partThere);
  const out = ok(session(w.a, data, w.env).sutarta('end', here, '--why', 'none needed'));
  assert.match(out, /doesn't match/);
  assert.equal(statusOf(partThere), 'active');
});

const endedRule = () => {
  const w = workspace();
  const data = tmpdir();
  const a = session(w.a, data, w.env);
  const id = moment(a, 'Lint before a commit');
  ok(a.sutarta('end', id, '--why', 'none needed'));
  const file = path.join(w.shared, 'memories', `${id}.md`);
  endedOn(file, 100);
  return { w, data, file };
};

test('cleanup never takes out a memory written in a newer format', () => {
  const { w, data, file } = endedRule();
  fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replace(/^format: 1$/m, 'format: 2'));
  session(w.a, data, w.env);
  assert.ok(fs.existsSync(file));
});

test('a tag changed on the same line means a --files task rule applies', () => {
  const root = project();
  git(root, 'tag', 'v1');
  write(root, 'ui/src/extra.js', 'export const x = 1;\n');
  git(root, 'add', '-A'); git(root, 'commit', '-qm', 'ui');
  git(root, 'tag', 'v2');
  const s = session(root);
  s.prompt('Before a PR is marked ready, after a UI change, check the notes.');
  ok(s.sutarta('remember', '--kind', 'task', '--text', 'A PR with a UI change carries the notes', '--who', 'me', '--why', 'none', '--task', 'mark a PR ready', '--trigger', 'gh pr ready', '--files', 'ui/**'));
  assert.equal(s.pre('Bash', { command: 'gh pr ready 42' }), null, 'nothing in ui/ since v2');
  assert.equal(s.pre('Bash', { command: 'git tag -l && gh pr ready 42' }), null, 'listing changes nothing');
  for (const command of ['git tag -d v2 && gh pr ready 42', 'git branch -f main HEAD~1; gh pr ready 42', 'git fetch origin && gh pr ready 42', 'gh pr ready 42 && git tag -d v2']) {
    const t = session(root, s.data);
    t.prompt('Mark it ready.');
    assert.ok(denied(t.pre('Bash', { command })), command);
  }
});

test('a muted remark does not quiet a rule added inside its sentence, after what is kept of it', () => {
  const root = project();
  const s = session(root);
  const base = `From now on the export screen has to list the archived invoices as well${', sorted by the day each of them was issued and then by number'.repeat(6)}`;
  const skip = () => s.stop(true, 'Not saved: just for this task.');
  s.prompt(`${base}.`);
  assert.match(nudgeOf(s.stop()), /save or skip/);
  skip();
  s.prompt(`${base}.`);
  assert.match(nudgeOf(s.stop()), /said this before/);
  skip();
  s.prompt(`${base}.`);
  assert.equal(s.stop(), null, 'muted');
  s.prompt(`${base}, but not on Fridays.`);
  assert.match(nudgeOf(s.stop()), /save or skip/);
});

// Saved as 0 (never remove), in a settings file that can't be read: nothing is taken out.
const SAVED_NEVER = JSON.stringify({ pluginConfigs: { 'sutarta@sutarta': { options: { ended_days: 0 } } } });
for (const [name, broken] of [['is not JSON', (f) => fs.writeFileSync(f, SAVED_NEVER.slice(0, -1))], ['cannot be opened', (f) => fs.chmodSync(f, 0)], ['holds something else where the options belong', (f) => fs.writeFileSync(f, JSON.stringify({ pluginConfigs: 'never' }))]]) {
  test(`cleanup removes nothing when the settings file ${name} and no option is exported`, () => {
    const { w, data, file } = endedRule();
    const cfg = tmpdir();
    const settings = path.join(cfg, 'settings.json');
    fs.writeFileSync(settings, SAVED_NEVER);
    broken(settings);
    session(w.a, data, { ...w.env, CLAUDE_CONFIG_DIR: cfg });
    assert.ok(fs.existsSync(file));
  });
}

test('a muted long message said again stays muted when the judge answers late', async () => {
  const root = project();
  const data = tmpdir();
  const LONG = `Never deploy the worker on Fridays. ${'worker ready, queue empty. '.repeat(400)}`;
  const s = session(root, data);
  for (let i = 0; i < 2; i++) {
    s.prompt(LONG);
    assert.ok(nudgeOf(s.stop()), `asked the ${i + 1}. time`);
    s.stop(true, 'Not saved: it was about this change only.');
  }
  const remarks = () => {
    const dir = path.join(data, 'projects');
    return fs.readdirSync(dir).flatMap((k) => { try { return JSON.parse(fs.readFileSync(path.join(dir, k, 'state', 'remarks.json'), 'utf8')); } catch { return []; } });
  };
  assert.deepEqual(remarks().map((r) => !!r.muted), [true]);
  const slow = session(root, data, { SUTARTA_JUDGE: 'sleep 7; echo LESSON' });
  slow.prompt(LONG);
  assert.equal(slow.stop(), null);
  await new Promise((done) => setTimeout(done, 4000));
  assert.deepEqual(remarks().map((r) => !!r.muted), [true], 'nothing new is kept');
});

test('a hold is not ended by a copy of its file whose own end date has passed', () => {
  const root = project();
  const s = session(root);
  const id = idOf(ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave the server alone', '--who', 'me', '--why', 'none', '--until', 'the review is done', '--paths', 'server/**')));
  const file = path.join(s.data, 'projects', fs.readdirSync(path.join(s.data, 'projects'))[0], 'memories', `${id}.md`);
  // Copied as the start of another note, the id left as it was.
  fs.writeFileSync(path.join(path.dirname(file), `${id.slice(0, -8)}00000000.md`), fs.readFileSync(file, 'utf8').replace(/^status: .*$/m, (line) => `${line}\nlast_day: "2020-01-01"`));
  const t = session(root, s.data);
  t.prompt('Edit the server.');
  assert.ok(denied(t.pre('Edit', { file_path: path.join(root, 'server/app.js'), old_string: 'a', new_string: 'b' })), 'the hold still holds');
  assert.match(fs.readFileSync(file, 'utf8'), /^status: "active"$/m);
});

test('secrets: the background sync does not commit a known value written by hand in a space\'s clone', async () => {
  const bare = path.join(tmpdir(), 'sync.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  const ana = project();
  git(ana, 'remote', 'add', 'origin', 'https://example.invalid/acme/shop.git');
  write(ana, '.env', 'STAGING_PASSWORD=bluefish43\n');
  const data = tmpdir();
  const a = session(ana, data, { SUTARTA_SHARED: `file://${bare}` });
  ok(a.sutarta('team', 'connect'));
  moment(a, 'Lint before a commit');
  const clone = fs.readdirSync(data, { recursive: true }).map(String).filter((p) => path.basename(p) === '.git').map((p) => path.join(data, path.dirname(p)))[0];
  fs.writeFileSync(path.join(clone, 'memories', 'notes.md'), 'staging takes bluefish43\n');
  execFileSync(process.execPath, [path.resolve(import.meta.dirname, '../../../core/entry.cjs'), 'sync', clone]);
  assert.doesNotMatch(execFileSync('git', ['log', '-p', '--all'], { cwd: clone }).toString(), /bluefish43/);
  assert.doesNotMatch(execFileSync('git', ['log', '-p', 'main'], { cwd: bare }).toString(), /bluefish43/);
});
