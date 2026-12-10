// The transport contract: what the shared-memory code and the store rely on, run against each kind.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { tmpdir } from '../helpers.mjs';
import { transportFor } from '../../core/transports/index.js';
import { README } from '../../core/transports/folder.js';
import { shortHash } from '../../core/store.js';

function bareRepo() {
  const bare = path.join(tmpdir(), 'mem.git');
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare]);
  return bare;
}

// Each kind: a location, and how a fresh reader (another machine, or another agent here) sees a file.
const KINDS = {
  folder: () => {
    const dir = path.join(tmpdir(), 'shared-memory');
    return { loc: { kind: 'folder', location: dir, path: dir, id: shortHash('folder:' + dir, 12) }, seen: (rel) => fs.existsSync(path.join(dir, rel)) };
  },
  git: () => {
    const bare = bareRepo();
    const url = `file://${bare}`;
    return {
      loc: { kind: 'git', url, id: shortHash(url, 12) },
      seen: (rel) => { try { execFileSync('git', ['--git-dir', bare, 'cat-file', '-e', `main:${rel}`], { stdio: 'ignore' }); return true; } catch { return false; } },
    };
  },
};

for (const [kind, make] of Object.entries(KINDS)) {
  test(`transport ${kind}: ready after ensure; what is written under dir and recorded reaches a fresh reader`, () => {
    const { loc, seen } = make();
    const data = tmpdir();
    const t = transportFor(loc, data);
    assert.equal(t.kind, kind);
    assert.equal(t.leavesMachine, kind === 'git');
    assert.equal(t.ready(), false, 'nothing is made before a project is added');
    assert.deepEqual(t.prepare({ source: 'startup', primary: true }).error, undefined);
    if (kind === 'folder') assert.ok(!fs.existsSync(t.dir), 'a session start makes no folder');
    const e = t.ensure();
    assert.equal(e.error, undefined, e.error);
    assert.equal(t.ready(), true);
    assert.ok(t.status().join('\n').includes(t.dir));
    fs.mkdirSync(path.join(t.dir, 'memories'), { recursive: true });
    fs.writeFileSync(path.join(t.dir, 'memories', '20261210-aaaaaaaa.md'), '---\nid: "20261210-aaaaaaaa"\n---\nx\n');
    const r = t.record('sutarta: add hold 20261210-aaaaaaaa');
    assert.equal(r.error, undefined, r.error);
    const s = t.send();
    assert.equal(s.error, undefined, s.error);
    assert.ok(seen('memories/20261210-aaaaaaaa.md'));
    // Another data root (another agent, or the same person's other machine) gets it at its session start.
    const other = transportFor(loc, tmpdir());
    other.prepare({ source: 'startup', primary: true });
    assert.ok(other.ready());
    assert.ok(fs.existsSync(path.join(other.dir, 'memories', '20261210-aaaaaaaa.md')));
  });
}

test('transport folder: record and send touch nothing; ensure keeps a README that is already there', () => {
  const { loc } = KINDS.folder();
  const t = transportFor(loc, tmpdir());
  t.ensure();
  assert.equal(fs.readFileSync(path.join(t.dir, 'README'), 'utf8'), README);
  const before = fs.readdirSync(t.dir, { recursive: true }).sort();
  assert.deepEqual(t.record('x'), { ok: true, nothing: true });
  assert.deepEqual(t.send(), { ok: true, nothing: true });
  t.sendLater();
  assert.deepEqual(fs.readdirSync(t.dir, { recursive: true }).sort(), before);
  assert.equal(t.lockPath, path.join(t.dir, '.lock'));

  const own = path.join(tmpdir(), 'theirs');
  fs.mkdirSync(own);
  fs.writeFileSync(path.join(own, 'README'), 'mine\n');
  transportFor({ kind: 'folder', location: own, path: own, id: 'x' }, tmpdir()).ensure();
  assert.equal(fs.readFileSync(path.join(own, 'README'), 'utf8'), 'mine\n');
});

test('transport git: a repo that cannot be cloned is said, and not tried again for ten minutes', () => {
  const url = `file://${path.join(tmpdir(), 'missing.git')}`;
  const data = tmpdir();
  const t = transportFor({ kind: 'git', url, id: shortHash(url, 12) }, data);
  const first = t.prepare({ source: 'startup', primary: true });
  assert.ok(first.cloneError);
  assert.equal(t.ready(), false);
  assert.equal(t.prepare({ source: 'startup' }).cloneError, first.cloneError, 'the kept reason, without a new clone');
  assert.match(t.status().join('\n'), /clone: failed/);
});

test('transport git: recording a memory never waits on a sync (network work holds its own lock)', () => {
  const { loc } = KINDS.git();
  const t = transportFor(loc, tmpdir());
  assert.equal(t.ensure().error, undefined);
  // A sync in progress elsewhere (a slow push): its lock is held.
  const sync = path.join(path.dirname(t.dir), 'lock');
  fs.mkdirSync(sync);
  fs.writeFileSync(path.join(sync, 'owner'), 'another process');
  assert.notEqual(t.lockPath, sync);
  fs.mkdirSync(path.join(t.dir, 'memories'), { recursive: true });
  fs.writeFileSync(path.join(t.dir, 'memories', '20261210-bbbbbbbb.md'), '---\nid: "20261210-bbbbbbbb"\n---\nx\n');
  const a = Date.now();
  const r = t.record('sutarta: add hold 20261210-bbbbbbbb', { wait: false });
  assert.equal(r.error, undefined, r.error);
  assert.ok(Date.now() - a < 400, `recorded at once (${Date.now() - a} ms)`);
  fs.rmSync(sync, { recursive: true });
});
