// What a value in .env may change (what is shown) and may not (what a rule does), how commands are told
// apart, and which file a move takes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { project, session, write, denied } from './flow.mjs';
import { tmpdir } from '../../helpers.mjs';
import { openStore } from '../../../core/store.js';
import { identify } from '../../../core/project.js';
import { reasonOf } from '../../../core/heard.js';
import { chainedBefore, runsCommand, runsBlocked, triggerIndex } from '../../../core/rules.js';

const ENV = 'DB_PASSWORD=billing\n';
const open = (root, data = tmpdir()) => openStore(identify(root), { data, env: {}, push: 'none', hostName: 'claude-code' });
// plain: a file in the checkout; linked: a link to one outside it.
const envs = {
  none: () => {},
  plain: (root) => write(root, '.env', ENV),
  linked: (root) => { const f = path.join(tmpdir(), 'the-env'); fs.writeFileSync(f, ENV); fs.symlinkSync(f, path.join(root, '.env')); },
};

test('a session record holds no .env value, and what it compares is the same with and without one', () => {
  const state = {
    moments: { '20261201-aaaaaaaa': ['make billing'] }, refused: ['task:20261201-aaaaaaaa'], scoped: ['billing/RULES.md'], wrote: ['/x/billing'],
    near: { key: 'billing', list: [{ root: '/x/billing', via: 'billing' }] },
    turn: { p: 'abc', placed: 'billing/CLAUDE.md', said: 'run make billing', failed: 'make billing', failedFor: ['billing'] },
  };
  const branches = { '20261201-aaaaaaaa': { k: 'abc', r: 'the branch billing was merged', t: 'def' } };
  for (const [name, put] of Object.entries(envs)) {
    const root = project(), data = tmpdir();
    put(root);
    const store = open(root, data);
    store.setSession('s1', state);
    store.setState('branches', branches);
    store.setState('hot-extra', ['/x/billing', '/x/other']);
    const got = store.getSession('s1');
    // Read again by a store over the same data, then written once more: nothing drifts.
    open(root, data).setSession('s1', got);
    assert.deepEqual(store.getSession('s1'), got, name);
    const onDisk = fs.readFileSync(store.sessionFile('s1'), 'utf8') + JSON.stringify([store.getState('branches', {}), store.getState('hot-extra', [])]);
    assert.equal(onDisk.includes('billing'), name === 'none', `${name}: ${onDisk}`);
    for (const [kept, live] of [[got.moments['20261201-aaaaaaaa'][0], 'make billing'], [got.scoped[0], 'billing/RULES.md'], [got.turn.failed, 'make billing'], [got.turn.failedFor[0], 'billing']]) {
      assert.ok(store.same(kept, live), `${name}: ${live}`);
      assert.ok(!store.same(kept, live + 'x'), name);
    }
    assert.deepEqual(got.refused, state.refused, name);
    assert.deepEqual(store.getState('hot-extra', []), name === 'none' ? ['/x/billing', '/x/other'] : ['*', '/x/other'], name);
    // A record made before .env had the value, or after it lost it, still answers.
    fs.rmSync(path.join(root, '.env'), { force: true });
    assert.ok(open(root, data).same(got.moments['20261201-aaaaaaaa'][0], 'make billing'), name);
  }
});

for (const [name, put] of Object.entries(envs)) {
  test(`a command named like a .env value counts as run (.env: ${name})`, () => {
    const root = project();
    const s = session(root);
    s.prompt('Always build billing before a commit.');
    const r = s.sutarta('remember', '--kind', 'moment', '--text', 'Billing builds before a commit', '--who', 'me', '--why', 'none', '--before', 'git commit', '--run', 'make billing');
    assert.equal(r.status, 0, r.stderr);
    put(root);
    s.prompt('commit the work');
    s.pre('Bash', { command: 'make billing' });
    s.post('Bash', { command: 'make billing' });
    assert.ok(!denied(s.pre('Bash', { command: 'git commit -am work' })));
  });
}

test('redirections tell commands apart, and writing the output elsewhere does not', () => {
  const root = project();
  assert.ok(!runsCommand('node < format.js', 'node < lint.js', root));
  assert.ok(runsCommand('node<lint.js', 'node < lint.js', root));
  assert.ok(runsCommand('node < lint.js > out.txt 2>&1', 'node < lint.js', root));
  assert.ok(runsCommand('make lint > log.txt', 'make lint', root));
  assert.ok(!runsCommand('node gen.js', 'node gen.js > schema.json', root));
  assert.ok(!runsCommand('node <<EOF\nformat()\nEOF', 'node <<EOF\nlint()\nEOF', root));
  // What a rule discards is part of what it names; what a command that ran discards changes nothing.
  assert.ok(runsCommand('make lint 2>/dev/null', 'make lint', root));
  assert.ok(!runsCommand('make lint', 'make lint 2>/dev/null', root));
  assert.equal(runsBlocked('make', ['make > /dev/null'], root), null);
  assert.equal(runsBlocked('make -j4 >/dev/null', ['make > /dev/null'], root), 'make > /dev/null');
  assert.ok(chainedBefore('node < "lint checks.js" && git commit', 'node < "lint checks.js"', 'git commit', root));
  assert.ok(!chainedBefore('node checks.js < lint && git commit', 'node < "lint checks.js"', 'git commit', root));
  assert.equal(runsBlocked('psql < keep.sql', ['psql < drop.sql'], root), null);
  assert.equal(runsBlocked('psql -U admin < drop.sql', ['psql < drop.sql'], root), 'psql < drop.sql');
  assert.equal(triggerIndex('node < seed.js', 'node < deploy.js'), -1);
  assert.equal(triggerIndex('git commit -am x > log.txt', 'git commit'), 0);
});

test('only what is wholly a complaint is no reason', () => {
  for (const why of [
    'Repeated request IDs cause duplicate payments',
    'Repeated asks to the API get the account throttled',
    'how many times the webhook fires decides the bill',
    'the person is frustrated users who get two invoices',
    'you keep doing it by hand and the totals drift',
    'frustration with slow builds made people skip the tests',
    'We tried that, again, and it corrupted data',
  ]) assert.equal(reasonOf(why), why, why);
  for (const why of ["I've asked for this already", 'again!', 'how many times', "I've asked for this already. Again!"]) assert.equal(reasonOf(why), 'none', why);
});

test('a rule shown after its value became secret is cleaned, and stored as written', () => {
  const root = project(), data = tmpdir();
  const first = open(root, data);
  const { meta } = first.write({ kind: 'block', run: ['psql -U admin'], paths: ['db/admin/**'], state: 'watch' }, 'Seed rows belong to admin');
  write(root, '.env', 'DB_PASSWORD=admin\n');
  const store = open(root, data);
  store.update(meta.id, { state: 'active', breaches: 2 });
  assert.equal(store.read(meta.id).body, 'Seed rows belong to [removed]');
  assert.deepEqual(store.read(meta.id).meta.run, ['psql -U admin'], 'what it stops is unchanged');
  assert.match(fs.readFileSync(store.memoryFile(meta.id), 'utf8'), /\nSeed rows belong to admin\n$/);
  assert.deepEqual(store.read(meta.id).printed.run, ['psql -U [removed]'], 'and it is printed cleaned');
  // Nothing cleaned is saved: with the value gone from .env, the rule reads as written again.
  assert.doesNotMatch(fs.readFileSync(store.memoryFile(meta.id), 'utf8'), /removed|masked/);
  fs.rmSync(path.join(root, '.env'));
  assert.equal(open(root, data).read(meta.id).body, 'Seed rows belong to admin');
});
