// What the release review found against 0.3.0, each from its own input.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, ctxOf, denied, git } from './flow.mjs';
import { REPO, tmpdir } from '../../helpers.mjs';
import { serialize, parse } from '../../../core/frontmatter.js';

// These cases are about shared rules as delivered with the setting shared_delivery on.
process.env.SUTARTA_SHARED_DELIVERY = 'on';

const ID = '20261201-aaaaaaaa';
const OTHER = '20261201-bbbbbbbb';
const KEY = (name) => `example.invalid/acme/${name}`;
const repo = (name) => { const root = project(); git(root, 'remote', 'add', 'origin', `https://${KEY(name)}.git`); return root; };
const room = (name, ...repos) => {
  const d = path.join(tmpdir(), name);
  fs.mkdirSync(path.join(d, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(d, 'repos.json'), JSON.stringify({ version: 1, name, repos: Object.fromEntries(repos.map((r) => [r, { match: [KEY(r)] }])) }));
  return d;
};
const fileIn = (dir, id) => path.join(dir, 'memories', `${id}.md`);
const writeAt = (dir, id, meta, body) => { fs.mkdirSync(path.join(dir, 'memories'), { recursive: true }); fs.writeFileSync(fileIn(dir, id), serialize({ format: 1, ...meta, id }, body)); };
const statusOf = (file) => parse(fs.readFileSync(file, 'utf8')).meta.status;
const found = (data, name) => fs.readdirSync(data, { recursive: true }).map(String).filter((f) => f.endsWith(name)).map((f) => path.join(data, f))[0];
const hold = { kind: 'hold', status: 'active', said_at: '2026-12-01', decided_by: ['Ana'], paths: ['src/billing/**'], until: 'the launch' };

// --- ended rules stay where they are (cleanup is not in this release) --------------------------------
test('nothing takes an ended rule out of a shared space, whatever the old setting says', () => {
  const root = repo('shop');
  const shared = room('team', 'shop');
  writeAt(shared, ID, { ...hold, status: 'ended', ended_at: '2024-01-01T00:00:00.000Z', audience: 'team', repos: ['shop'] }, 'Keep the old banner');
  session(root, tmpdir(), { SUTARTA_SHARED: shared, SUTARTA_ENDED_DAYS: '90', CLAUDE_PLUGIN_OPTION_ENDED_DAYS: '90' });
  assert.ok(fs.existsSync(fileIn(shared, ID)));
  assert.ok(!fs.existsSync(path.join(shared, 'removed')));
  assert.ok(!fs.existsSync(path.join(REPO, 'core/ended.js')));
  assert.ok(!('ended_days' in JSON.parse(fs.readFileSync(path.join(REPO, '.claude-plugin/plugin.json'), 'utf8')).userConfig));
});

// --- one file name, two rules ----------------------------------------------------------------------
test('end on a name that two rules have ends neither and lists both; --in ends exactly one', () => {
  const root = repo('shop');
  const data = tmpdir();
  const made = session(root, data).sutarta('remember', '--kind', 'hold', '--text', 'Leave my billing folder alone', '--paths', 'src/billing/**', '--until', 'the launch', '--who', 'me', '--why', 'none');
  assert.equal(made.status, 0, made.stderr);
  const was = found(data, `${made.stdout.match(/\b\d{8}-[0-9a-f]{8}\b/)[0]}.md`);
  const own = path.join(path.dirname(was), `${ID}.md`);
  const { meta, body } = parse(fs.readFileSync(was, 'utf8'));
  fs.writeFileSync(own, serialize({ ...meta, id: ID }, body));
  fs.rmSync(was);
  const shared = room('team', 'shop');
  writeAt(shared, ID, { ...hold, audience: 'team', repos: ['shop'] }, 'Keep the old banner');
  const s = session(root, data, { SUTARTA_SHARED: shared });
  const both = () => [statusOf(own), statusOf(fileIn(shared, ID))];
  for (let i = 0; i < 2; i++) {
    const r = s.sutarta('end', ID, '--why', 'launched');
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /--in me\b.*Leave my billing folder alone/);
    assert.match(r.stderr, /--in team\b.*Keep the old banner/);
    assert.deepEqual(both(), ['active', 'active']);
  }
  const moved = s.sutarta('move', ID, '--to', 'me');
  assert.equal(moved.status, 2, moved.stdout);
  assert.deepEqual(both(), ['active', 'active']);
  const mine = s.sutarta('end', ID, '--in', 'me', '--why', 'launched');
  assert.equal(mine.status, 0, mine.stderr);
  assert.deepEqual(both(), ['ended', 'active']);
  assert.equal(s.sutarta('end', ID, '--why', 'launched').status, 2, 'the name still means two rules');
  const theirs = s.sutarta('end', ID, '--in', 'team', '--why', 'launched');
  assert.equal(theirs.status, 0, theirs.stderr);
  assert.deepEqual(both(), ['ended', 'ended']);
  assert.match(s.sutarta('end', ID, '--why', 'launched').stdout, /Already ended/);
});

// --- only links this version wrote carry an end ----------------------------------------------------
for (const [how, link, why] of [
  ['moved to personal on 0.3.0', { group: '0a1b2c3d', pending: ['shop'] }, 'moved to personal'],
  ['ended on 0.3.0', { group: '0a1b2c3d', pending: ['shop'] }, 'no longer true'],
  ['moved to personal by an older version that kept the new link', { link: '0a1b2c3d', repos: ['shop'], rule_version: '0.3.1' }, 'moved to personal'],
]) {
  test(`a split convention ${how} leaves the shared sibling in force`, () => {
    const root = repo('shop');
    const data = tmpdir();
    const a = room('one', 'shop');
    const b = room('two', 'shop');
    const part = { ...link, kind: 'convention', said_at: '2026-12-01', decided_by: ['Ana'], audience: 'team' };
    writeAt(a, ID, { ...part, status: 'ended', ended_at: '2026-12-10T00:00:00.000Z', ended_by: 'Ana', ended_why: why }, 'Say member, not user');
    writeAt(b, OTHER, { ...part, status: 'active' }, 'Say member, not user');
    const env = { SUTARTA_SHARED: `${a} ${b}` };
    session(root, data, env);
    const s = session(root, data, env);
    assert.equal(statusOf(fileIn(b, OTHER)), 'active');
    assert.match(ctxOf(s.first), /Say member, not user/);
  });
}

// --- a rule's words are words ----------------------------------------------------------------------
test('a line about foobar does not stand for a rule about foo*bar', () => {
  const root = repo('shop');
  fs.appendFileSync(path.join(root, 'CLAUDE.md'), '\n- Use foobar — Ana, 2026-12-01\n');
  const shared = room('team', 'shop');
  writeAt(shared, ID, { kind: 'convention', status: 'active', said_at: '2026-12-01', decided_by: ['Ana'], audience: 'team', repos: ['shop'], pending: ['shop'] }, 'Use foo*bar');
  assert.match(ctxOf(session(root, tmpdir(), { SUTARTA_SHARED: shared }).first), /Use foo\*bar/);
});

// --- only an end somebody can see is promised ------------------------------------------------------
const fromApi = (repos) => {
  const root = repo('api');
  const shared = room('team', 'api', 'web');
  const data = tmpdir();
  const s = session(root, data, { SUTARTA_SHARED: shared });
  const r = s.sutarta('remember', '--kind', 'task', '--task', 'cut a release', '--text', 'Bump the changelog', '--repos', repos, '--until', 'v2.0.0 is tagged', '--who', 'me', '--why', 'none');
  assert.equal(r.status, 0, r.stderr);
  // As the repo it applies in lists it.
  return { out: r.stdout, list: session(repo('web'), data, { SUTARTA_SHARED: shared }).sutarta('list').stdout };
};

test('a tag no repo the rule applies in can see: the rule stays until ended by hand, and says so', () => {
  const { out, list } = fromApi('web');
  assert.doesNotMatch(out, /ends by itself/);
  assert.match(out, /it stays until: sutarta end \S+ --why/);
  assert.doesNotMatch(list, /ends when the tag/);
  assert.match(list, /ends only with sutarta end/);
});

test('a tag a repo the rule applies in can see still ends it by itself', () => {
  const { out } = fromApi('api,web');
  assert.match(out, /It ends by itself once the tag v2\.0\.0 exists/);
});
