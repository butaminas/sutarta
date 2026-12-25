// The lock that guards saved rules (dirLock in core/store.js), when a process that held it was killed.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { clearLock, dirLock, openStore } from '../../core/store.js';
import { hammer } from '../lib/lock-hammer.mjs';
import { tmpdir } from '../helpers.mjs';

const ago = (ms) => new Date(Date.now() - ms);
const setUp = () => {
  const dir = tmpdir(), lock = path.join(dir, '.lock'), owner = path.join(lock, 'owner');
  let mine = '';
  dirLock(lock, () => { mine = fs.readFileSync(owner, 'utf8'); });
  const [, hex, where] = mine.split('.');
  const gone = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;
  return { dir, lock, owner, hex, where, gone, held: (by, age = 0) => { fs.mkdirSync(lock); fs.writeFileSync(owner, by); fs.utimesSync(lock, ago(age), ago(age)); } };
};

test('a lock left by a process that is gone is taken at once; one of a living process, or of another machine, is waited for', () => {
  const { lock, hex, where, gone, held } = setUp();
  if (process.platform === 'linux') assert.ok(where);
  if (where) { // a Mac without a network can't tell
    held(`${gone}.${hex}.${where}`);
    assert.equal(dirLock(lock, () => 'taken', { tries: 0 }), 'taken');
  }
  for (const by of [`${process.pid}.${hex}.${where}`, `${gone}.${hex}.elsewhere`, `${gone}.${hex}`, '']) {
    held(by);
    assert.throws(() => dirLock(lock, () => {}, { tries: 1 }), /locked/, by);
    fs.rmSync(lock, { recursive: true });
  }
});

test('one that comes late to a dead lock does not move the lock another one holds by then', () => {
  for (const age of [0, 60000]) {
    const { lock, owner, hex, where, gone, held } = setUp(), rename = fs.renameSync;
    if (!age && !where) continue;
    held(`${gone}.${hex}${age ? '' : `.${where}`}`, age); // old: without a place, as versions up to 0.10.0 wrote it
    let met = 0, stayed = false;
    fs.renameSync = (from, to) => {
      if (from !== lock || met++) return rename(from, to);
      fs.renameSync = rename;
      // Between its look and its move, another one takes the dead lock away and holds a new one.
      fs.utimesSync(lock, ago(age), ago(age));
      return dirLock(lock, () => {
        const by = fs.readFileSync(owner, 'utf8');
        try { rename(from, to); } finally { stayed = fs.existsSync(owner) && fs.readFileSync(owner, 'utf8') === by; }
      }, { tries: 0 });
    };
    try { assert.equal(dirLock(lock, () => 'then it', { tries: 2 }), 'then it'); } finally { fs.renameSync = rename; }
    assert.ok(met && stayed, 'the living one is where it was');
  }
});

test('one that slept just before its lock was there does not wake with one that looks left behind', () => {
  const { lock } = setUp(), rename = fs.renameSync;
  let slept = 0;
  fs.renameSync = (from, to) => { if (to === lock) { slept++; fs.utimesSync(from, ago(60000), ago(60000)); } return rename(from, to); };
  try {
    dirLock(lock, () => {
      fs.renameSync = rename;
      assert.throws(() => dirLock(lock, () => {}, { tries: 0 }), /locked/);
    });
  } finally { fs.renameSync = rename; }
  assert.equal(slept, 1);
});

test('one that slept there leaves its grave: another one may have found its lock stale in between', () => {
  const { dir, lock } = setUp(), rename = fs.renameSync;
  fs.renameSync = (from, to) => { rename(from, to); if (to === lock) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60); };
  try { dirLock(lock, () => {}, { staleMs: 100 }); } finally { fs.renameSync = rename; }
  assert.match(fs.readdirSync(dir).join(), /^\.lock\.stale\.[^,]+$/);
});

test('a lock with no name in it (killed in between) is waited for, and taken once it is old', () => {
  const { lock, owner } = setUp();
  fs.mkdirSync(lock);
  assert.throws(() => dirLock(lock, () => {}, { tries: 1 }), /locked/);
  fs.utimesSync(lock, ago(60000), ago(60000));
  assert.ok(dirLock(lock, () => fs.readFileSync(owner, 'utf8'), { tries: 0 }));
  assert.ok(!fs.existsSync(lock));
});

test('a lock leaves nothing beside it, but where another one may just have found it left behind; that goes after a day', () => {
  const { dir, lock, hex, gone, held } = setUp(), left = () => fs.readdirSync(dir);
  assert.throws(() => dirLock(lock, () => { throw new Error('mine'); }), /mine/);
  assert.deepEqual(left(), []);
  held(`${gone}.${hex}`, 60000);
  dirLock(lock, () => {});
  const [grave] = left();
  assert.match(grave, /^\.lock\.stale\./);
  assert.ok(Date.now() - fs.statSync(path.join(dir, grave)).mtimeMs < 30000, 'its age counts from when it was moved');
  fs.utimesSync(path.join(dir, grave), ago(25 * 3600e3), ago(25 * 3600e3));
  held(`${gone}.other`, 60000);
  dirLock(lock, () => {});
  assert.equal(left().length, 1);
  assert.notEqual(left()[0], grave);
  dirLock(lock, () => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 60), { staleMs: 100 });
  assert.equal(left().length, 2, 'held for long');
  clearLock(lock);
  assert.deepEqual(left(), []);
});

test('many processes, killed at random and arriving together at dead locks: never two inside, no update lost', async () => {
  for (const r of [await hammer('kills', { rounds: 1e6, ms: 2500, workers: 6 }), await hammer('dead', { rounds: 1e6, ms: 2000, workers: 4 })]) {
    assert.ok(r.updates > 0, JSON.stringify(r));
    assert.deepEqual([r.lost, r.double, r.errors], [0, 0, 0], JSON.stringify(r));
  }
});

test('an unreadable file beside a rule with a secret in it: the index is not written at every look', () => {
  const data = tmpdir(), project = { key: 'c'.repeat(16), root: tmpdir(), git: false, origin: null, rootCommit: null };
  fs.writeFileSync(path.join(project.root, '.env'), 'API_TOKEN=aB3dE5fG7hJ9kL2mN4pQ6rS8\n');
  const open = () => openStore(project, { data }), s = open();
  const [one, two] = ['One', 'Two'].map((t) => path.join(s.memDir, `${s.write({ kind: 'note', decided_by: ['Ana'], why: null }, t).meta.id}.md`));
  fs.appendFileSync(one, 'aB3dE5fG7hJ9kL2mN4pQ6rS8\n');
  fs.writeFileSync(two, 'garbage');
  fs.utimesSync(s.memDir, ago(1e6), ago(1e6));
  const index = () => fs.statSync(path.join(open().indexDir, 'scan-own.all.json')).ino;
  assert.equal(open().list().length, 1);
  assert.match(fs.readFileSync(path.join(s.indexDir, 'scan-own.all.json'), 'utf8'), /"skip":true/);
  const was = index();
  for (let i = 0; i < 2; i++) assert.equal(open().list().length, 1);
  assert.equal(index(), was);
});
