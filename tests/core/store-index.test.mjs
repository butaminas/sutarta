// The scan index: one per shared memory, never holding a secret, and still used when one memory
// would put a secret in it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Store } from '../../core/store.js';
import { serialize } from '../../core/frontmatter.js';
import { tmpdir } from '../helpers.mjs';

const VALUE = 'staging-pass-7c1e9b2d';
const mem = (id, body) => serialize({ format: 1, id, status: 'active', kind: 'note', about: 'login', decided_by: ['Ana'], repo: 'web' }, body);

test('a memory that holds a .env value is kept in the index by name only, and read from its file', () => {
  const data = tmpdir(), memDir = path.join(tmpdir(), 'memories');
  fs.mkdirSync(memDir);
  fs.writeFileSync(path.join(memDir, '20261210-0000000a.md'), mem('20261210-0000000a', 'Sessions last 15 minutes.'));
  fs.writeFileSync(path.join(memDir, '20261210-0000000b.md'), mem('20261210-0000000b', `The staging password is ${VALUE}.`));
  const old = new Date(Date.now() - 60e3);
  fs.utimesSync(memDir, old, old);
  const open = (key) => new Store({ data, project: { key, root: '/x', git: true }, envValues: [VALUE], memDir, indexDir: path.join(data, 'cache') });

  assert.equal(open('aaaaaaaaaaaaaaaa').listOwn().length, 2);
  const [index] = fs.readdirSync(path.join(data, 'cache')).filter((f) => f.endsWith('.all.json'));
  const text = fs.readFileSync(path.join(data, 'cache', index), 'utf8');
  assert.ok(!text.includes(VALUE), 'the index holds no secret');
  assert.match(text, /"skip":true/);
  assert.match(text, /Sessions last 15 minutes/);

  // Another project reading the same shared memory uses the same index, without rebuilding it.
  const t0 = fs.statSync(path.join(data, 'cache', index)).mtimeMs;
  const s = open('bbbbbbbbbbbbbbbb');
  assert.deepEqual(s.listOwn().map((m) => m.body).sort(), ['Sessions last 15 minutes.', `The staging password is ${VALUE}.`]);
  assert.equal(fs.statSync(path.join(data, 'cache', index)).mtimeMs, t0);
  assert.ok(!fs.existsSync(path.join(data, 'projects', 'bbbbbbbbbbbbbbbb', 'cache')), 'no index per project');
});

test('a folder that just changed is checked once per store, and an unchanged index is not rewritten; the index is named by the shared memory', () => {
  const data = tmpdir(), memDir = path.join(tmpdir(), 'memories');
  fs.mkdirSync(memDir);
  for (let i = 0; i < 3; i++) fs.writeFileSync(path.join(memDir, `20261210-0000000${i}.md`), mem(`20261210-0000000${i}`, `Note ${i}.`));
  const open = () => new Store({ data, project: { key: 'aaaaaaaaaaaaaaaa', root: '/x', git: true }, memDir, indexDir: path.join(data, 'cache'), indexName: 'room-id-1' });
  const s = open();
  assert.equal(s.listOwn().length, 3); // the folder changed just now: a deep pass, and the index is written
  const index = path.join(data, 'cache', 'scan-room-room-id-1.all.json');
  assert.ok(fs.existsSync(index), 'named by the shared memory, not by its path');
  const t0 = fs.statSync(index).mtimeMs;
  // Later listings on the same store use its pass; another store's deep pass finds nothing changed.
  let stats = 0;
  const statSync = fs.statSync;
  fs.statSync = (...a) => { stats++; return statSync(...a); };
  try {
    s.listOwn(); s.listOwn({ kind: 'note' }); s.list({ kind: 'note' });
    assert.ok(stats <= 6, `one deep pass per store: ${stats} stats for three listings`);
  } finally { fs.statSync = statSync; }
  assert.equal(open().listOwn().length, 3);
  assert.equal(fs.statSync(index).mtimeMs, t0, 'nothing changed: not rewritten');
  // A changed file is picked up and written.
  fs.writeFileSync(path.join(memDir, '20261210-00000001.md'), mem('20261210-00000001', 'Note one, changed.'));
  assert.ok(open().listOwn().some((m) => m.body === 'Note one, changed.'));
  assert.notEqual(fs.statSync(index).mtimeMs, t0);
});
