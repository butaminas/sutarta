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
import { leaves, runsCommand, runsBlocked, triggerIndex } from '../../../core/rules.js';

const ENV = 'DB_PASSWORD=billing\n';
const open = (root, data = tmpdir()) => openStore(identify(root), { data, env: {}, push: 'none', hostName: 'claude-code' });
// plain: a file in the checkout; linked: a link to one outside it.
const envs = {
  none: () => {},
  plain: (root) => write(root, '.env', ENV),
  linked: (root) => { const f = path.join(tmpdir(), 'the-env'); fs.writeFileSync(f, ENV); fs.symlinkSync(f, path.join(root, '.env')); },
};

test('what enforcement reads is stored the same with and without any .env', () => {
  const state = {
    moments: { '20261201-aaaaaaaa': ['make billing'] }, refused: ['task:billing'], told: ['billing'], scoped: ['billing/RULES.md'],
    pending: ['billing'], notes: ['billing'], endedTold: ['billing'], crons: ['billing'], wrote: ['/x/billing'], lines: { billing: ['billing'] },
    near: { key: 'billing', list: [{ root: '/x/billing', via: 'billing' }] }, turn: { p: 'abc', placed: 'billing/CLAUDE.md', said: 'run make billing' },
  };
  const branches = { 'refs/heads/billing': { tip: 'billing' } };
  for (const [name, put] of Object.entries(envs)) {
    const root = project();
    put(root);
    const store = open(root);
    store.setSession('s1', state);
    store.setState('branches', branches);
    store.setState('hot-extra', ['/x/billing']);
    const got = store.getSession('s1');
    assert.deepEqual({ ...got, turn: { ...got.turn, said: 0 } }, { ...state, turn: { ...state.turn, said: 0 } }, name);
    assert.deepEqual(store.getState('branches', {}), branches, name);
    assert.deepEqual(store.getState('hot-extra', []), ['/x/billing'], name);
    // The person's words are not something enforcement reads: they are cleaned.
    assert.equal(got.turn.said, name === 'none' ? 'run make billing' : 'run make [removed]', name);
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
  assert.deepEqual(leaves('make lint 2>/dev/null', root), ['make lint']);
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
  store.update(meta.id, { state: 'active' });
  assert.equal(store.read(meta.id).body, 'Seed rows belong to [removed]');
  assert.deepEqual(store.read(meta.id).meta.run, ['psql -U admin'], 'what it stops is unchanged');
  assert.match(fs.readFileSync(store.memoryFile(meta.id), 'utf8'), /\nSeed rows belong to admin\n$/);
  // Once cleaned it stays so, also when the value has left .env.
  fs.rmSync(path.join(root, '.env'));
  assert.equal(open(root, data).read(meta.id).body, 'Seed rows belong to [removed]');
});
