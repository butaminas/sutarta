// What an update from 0.3.0 has to leave as it was, and the regressions the release review found
// around it, each from its own input. Data 0.3.0 wrote has no `rule_version`.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { project, session, ctxOf, git } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { workspace, roomFiles } from '../../lib/workspace.mjs';
import { serialize, parse } from '../../../core/frontmatter.js';

// These cases are about shared rules as delivered with the setting shared_delivery on.
process.env.SUTARTA_SHARED_DELIVERY = 'on';

const ID = '20261201-aaaaaaaa';
const KEY = (name) => `example.invalid/acme/${name}`;
const repo = (name) => { const root = project(); git(root, 'remote', 'add', 'origin', `https://${KEY(name)}.git`); return root; };
const spaceOf = (name, repos) => {
  const d = path.join(tmpdir(), name);
  fs.mkdirSync(path.join(d, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(d, 'repos.json'), JSON.stringify({ version: 1, name, repos }));
  return d;
};
const room = (name, ...repos) => spaceOf(name, Object.fromEntries(repos.map((r) => [r, { match: [KEY(r)] }])));
const fileIn = (dir, id) => path.join(dir, 'memories', `${id}.md`);
const writeAt = (dir, id, meta, body) => fs.writeFileSync(fileIn(dir, id), serialize({ format: 1, ...meta, id }, body));
const metaIn = (dir, id) => parse(fs.readFileSync(fileIn(dir, id), 'utf8')).meta;
const ok = (r) => { assert.equal(r.status, 0, r.stderr); return r.stdout; };
const legacy = (pending, more = {}) => ({ kind: 'convention', status: 'active', audience: 'team', recorded_at: '2026-12-01T10:00:00.000Z', recorded_by: 'Ana', decided_by: ['Ana'], said_at: '2026-12-01', repo: 'main', pending, ...more });
const heard = () => ({ SUTARTA_TRANSCRIPT: path.join(tmpdir(), 'said.jsonl') });

// --- conventions 0.3.0 left pending ----------------------------------------------------------------
test('a convention 0.3.0 left pending, declined in one checkout, is still given to a teammate', () => {
  const shared = room('team', 'web');
  writeAt(shared, ID, legacy(['web']), 'Say member, not user');
  const env = { SUTARTA_SHARED: shared };
  const mine = repo('web'), data = tmpdir();
  const s = session(mine, data, { ...env, ...heard() });
  assert.match(ctxOf(s.first), /not yet in this repo's instruction files[^\n]*\n- convention 20261201-aaaaaaaa from main \(Ana, 2026-12-01\): "Say member, not user"\nAlready decided: don't ask/);
  s.say('No, this checkout keeps its own wording, skip that convention.');
  ok(s.sutarta('place', '--from', ID, '--decline', 'this checkout keeps its own wording'));
  assert.doesNotMatch(ctxOf(session(mine, data, env).first), /Say member/, 'declined here');
  assert.match(ctxOf(session(repo('web'), tmpdir(), env).first), /Say member, not user/, 'the teammate');
});

test('a CLAUDE.md line that mentions an id does not stand for that rule', () => {
  const shared = room('team', 'web');
  writeAt(shared, ID, legacy(['web']), 'Say member, not user');
  writeAt(shared, '20261201-bbbbbbbb', { ...legacy(undefined, { repos: ['web'], rule_version: '0.3.1' }), pending: undefined }, 'Name files in lower case');
  const root = repo('web');
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), `\n- Prices are in cents, unlike ${ID} and 20261201-bbbbbbbb — Ana, 2026-12-01\n`);
  const start = ctxOf(session(root, tmpdir(), { SUTARTA_SHARED: shared }).first);
  assert.match(start, /Say member, not user/);
  assert.match(start, /Name files in lower case/);
});

for (const [how, meta] of [['0.3.0 left pending', legacy(['submodule-a', 'submodule-b'])], ['0.3.1 wrote', { ...legacy(undefined, { repos: ['submodule-a', 'submodule-b'], rule_version: '0.3.1' }), pending: undefined }]]) {
  test(`a convention ${how} for two repos, given at the start in one, is given again at the first edit in the other`, () => {
    const w = workspace();
    writeAt(w.shared, ID, JSON.parse(JSON.stringify(meta)), 'Money amounts are integers in cents');
    const s = session(w.a, tmpdir(), w.env);
    assert.match(ctxOf(s.first), /integers in cents/);
    s.prompt('Change the other repo too.');
    const call = () => ctxOf(s.pre('Edit', { file_path: path.join(w.b, 'src/config.js'), old_string: 'a', new_string: 'b' }));
    assert.match(call(), /submodule-b has .*[\s\S]*integers in cents/);
    assert.doesNotMatch(call(), /integers in cents/, 'once there');
  });
}

test('three long conventions 0.3.0 left pending are all given at the start', () => {
  const shared = room('team', 'web');
  const long = 'and it is the same in the API, in the database and in every test fixture, '.repeat(12);
  const ids = ['20261201-aaaaaaaa', '20261202-bbbbbbbb', '20261203-cccccccc'];
  ids.forEach((id, i) => writeAt(shared, id, legacy(['web'], { recorded_at: `2026-12-0${i + 1}T10:00:00.000Z` }), `Rule ${i}: ${long}`));
  const start = ctxOf(session(repo('web'), tmpdir(), { SUTARTA_SHARED: shared }).first);
  for (const id of ids) assert.ok(start.includes(`- convention ${id} from main`), `${id}: ${start}`);
});

// --- move acts on the one rule picked ---------------------------------------------------------------
test('move --in a second folder --to shared touches neither a copy nor the personal rule with that id', () => {
  const root = repo('shop');
  const bare = path.join(tmpdir(), 'team.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  // The second space covers the repo by pattern only, so the git one, which lists it, is its own.
  const second = spaceOf('secondary', { acme: { match: ['example.invalid/acme/*'] } });
  const data = tmpdir();
  const first = session(root, data, { SUTARTA_SHARED: `file://${bare}` });
  ok(first.sutarta('shared', 'connect'));
  const id = /Recorded hold (\S+)/.exec(ok(first.sutarta('remember', '--kind', 'hold', '--audience', 'me', '--text', 'My own hold', '--paths', 'src/user/**', '--until', 'someone lifts it', '--who', 'me', '--why', 'none')))[1];
  const s = session(root, data, { SUTARTA_SHARED: `file://${bare} ${second}` });
  const all = () => fs.readdirSync(data, { recursive: true }).map(String).filter((f) => f.endsWith(`${id}.md`)).sort();
  const mine = all();
  assert.equal(mine.length, 1, 'kept on this machine');
  const before = fs.readFileSync(path.join(data, mine[0]), 'utf8');
  writeAt(second, id, { kind: 'hold', status: 'active', repos: ['*'], said_at: '2026-12-01', decided_by: ['Ana'], paths: ['src/billing/**'], until: 'the launch' }, 'The folder rule');
  ok(s.sutarta('move', id, '--in', 'secondary', '--to', 'shared'));
  assert.deepEqual(all(), mine, 'nothing copied, nothing deleted');
  assert.equal(fs.readFileSync(path.join(data, mine[0]), 'utf8'), before);
  assert.equal(metaIn(second, id).status, 'active');
});

// --- the branch condition under a covered owner -------------------------------------------------------
test('--repos all --until "feature is merged" keeps its branch where a pattern covers this repo', () => {
  const root = repo('api');
  git(root, 'checkout', '-qb', 'feature');
  fs.writeFileSync(path.join(root, 'new.txt'), 'x\n');
  git(root, 'add', '-A');
  git(root, 'commit', '-qm', 'feature');
  git(root, 'checkout', '-q', 'main');
  const shared = spaceOf('team', { acme: { match: ['example.invalid/acme/*'] } });
  const s = session(root, tmpdir(), { SUTARTA_SHARED: shared });
  const out = ok(s.sutarta('remember', '--kind', 'hold', '--text', 'Leave billing alone', '--paths', 'src/billing/**', '--repos', 'all', '--until', 'feature is merged', '--who', 'me', '--why', 'none'));
  assert.match(out, /ends by itself once feature is merged/);
  assert.doesNotMatch(out, /can't see/);
  assert.equal(metaIn(shared, roomFiles(shared)[0].file.replace(/\.md$/, '')).branch, 'feature');
});

// --- a file condition that names nothing here -------------------------------------------------------
const staged = (root, file) => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), 'x\n'); git(root, 'add', file); };
for (const [how, spaces] of [['one space', () => [room('team', 'api', 'web')]], ['a space each', () => [room('one', 'api'), room('two', 'web')]]]) {
  test(`--files api:db/** is false in web (${how})`, () => {
    const env = { SUTARTA_SHARED: spaces().join(' ') };
    const api = repo('api'), web = repo('web');
    const data = tmpdir();
    const said = ok(session(api, data, env).sutarta('remember', '--kind', 'moment', '--before', 'git commit', '--run', 'npm test', '--text', 'Migrations are checked first', '--repos', 'api,web', '--files', 'api:db/**', '--who', 'me', '--why', 'none'));
    const commit = (root, file) => {
      staged(root, file);
      const s = session(root, tmpdir(), env);
      s.prompt('Commit it.');
      return { start: ctxOf(s.first), call: JSON.stringify(s.pre('Bash', { command: 'git commit -m x' })) };
    };
    assert.match(commit(api, 'db/1.sql').call, /Migrations are checked first/);
    const there = commit(web, 'src/page.js');
    assert.doesNotMatch(there.call, /Migrations are checked first/);
    assert.doesNotMatch(there.start, /Migrations are checked first/);
    // Skipped there, not gone: it can still be ended from there.
    ok(session(web, data, env).sutarta('end', /(\d{8}-[0-9a-f]{8})/.exec(said)[1], '--why', 'no more migrations'));
  });
}

// --- place --from with an id two spaces hold ---------------------------------------------------------
test('place --decline on an id two spaces hold changes nothing until --in says which', () => {
  const root = repo('shop');
  const a = room('one', 'shop'), b = room('two', 'shop');
  writeAt(a, ID, legacy(['shop']), 'Say member, not user');
  writeAt(b, ID, legacy(['shop']), 'Name migration files by date');
  const s = session(root, tmpdir(), { SUTARTA_SHARED: `${a} ${b}`, ...heard() });
  s.say('No, we name migration files our own way here, skip that one.');
  const decline = (...more) => s.sutarta('place', '--from', ID, '--decline', 'we name migration files our own way here', ...more);
  const r = decline();
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /--in one.*--in two/);
  assert.equal(metaIn(a, ID).declined, undefined);
  assert.equal(metaIn(b, ID).declined, undefined);
  ok(decline('--in', 'two'));
  assert.equal(metaIn(a, ID).declined, undefined);
  assert.ok(metaIn(b, ID).declined.shop);
});
