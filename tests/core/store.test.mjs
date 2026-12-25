import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Store, SecretError, openStore, roomYes, writeEnvFile, shortHash, dirLock, readIdentity, writeIdentity } from '../../core/store.js';
import { teamConfig } from '../../core/team.js';
import { execFileSync, spawnSync } from 'node:child_process';
import { REPO } from '../helpers.mjs';
import { tmpdir } from '../helpers.mjs';

function store(envValues = []) {
  const data = tmpdir();
  return new Store({ data, project: { key: 'abcdef0123456789', root: '/x', git: true }, envValues });
}

test('write, read, list, end', () => {
  const s = store();
  const { meta } = s.write({ kind: 'hold', decided_by: ['Rasa'], said_at: '2026-12-04' }, 'Leave the footer alone.');
  assert.match(meta.id, /^\d{8}-[0-9a-f]{8}$/);
  assert.equal(s.read(meta.id).body, 'Leave the footer alone.');
  assert.equal(s.list().length, 1);
  s.end(meta.id, { by: 'plugin', why: 'branch merged' });
  assert.equal(s.list().length, 0);
  assert.equal(s.list({ status: null })[0].meta.ended_why, 'branch merged');
});

test('secrets are redacted in body and fields, and a file never holds one', () => {
  const key = 'base64:' + crypto.randomBytes(32).toString('base64');
  const s = store([key, key.slice(7)]);
  const tok = 'ghp_' + crypto.randomBytes(18).toString('hex');
  const { meta } = s.write({ kind: 'decision', note: 'use the vault' }, `APP_KEY=${key} and ${tok}`);
  const raw = fs.readFileSync(path.join(s.memDir, meta.id + '.md'), 'utf8');
  // A steering field is never half-redacted: the write is refused.
  assert.throws(() => s.write({ kind: 'hold', until: `token ${tok} rotated` }, 'x'), SecretError);
  assert.ok(!raw.includes(key.slice(15, 31)));
  assert.ok(!raw.includes(tok.slice(4, 20)));
  assert.match(raw, /\[removed\]/);
});

test('session scratch and state go through the filter too', () => {
  const tok = 'ghp_' + 'Z'.repeat(6) + crypto.randomBytes(12).toString('hex');
  const s = store();
  s.setSession('sess-1', { lastCommand: `curl -H "Authorization: Bearer ${tok}" x` });
  s.setState('flags', { shown: [tok] });
  const all = fs.readdirSync(s.dir, { recursive: true }).map((f) => path.join(s.dir, f)).filter((f) => fs.statSync(f).isFile());
  for (const f of all) assert.ok(!fs.readFileSync(f, 'utf8').includes(tok.slice(4, 20)), f);
  assert.ok(s.getSession('sess-1').lastCommand.includes('[removed]'));
});

test('memories from a newer format are skipped and not rewritten', () => {
  const s = store();
  fs.mkdirSync(s.memDir, { recursive: true });
  fs.writeFileSync(path.join(s.memDir, '20261205-aaaaaaaa.md'), '---\nformat: 2\nid: "20261205-aaaaaaaa"\nstatus: "active"\n---\nfuture\n');
  assert.equal(s.list().length, 0);
  assert.throws(() => s.update('20261205-aaaaaaaa', { status: 'ended' }));
});

test('ids are validated, so a crafted id cannot escape the folder', () => {
  const s = store();
  assert.throws(() => s.read('../../etc/passwd') ?? (() => { throw new Error(); })());
  assert.throws(() => s.memoryFile('../x'));
});

test('a stale lock is taken over', () => {
  const s = store();
  fs.mkdirSync(path.join(s.dir, '.lock'), { recursive: true });
  const old = new Date(Date.now() - 60000);
  fs.utimesSync(path.join(s.dir, '.lock'), old, old);
  assert.ok(s.write({ kind: 'hold' }, 'x').meta.id);
});

test('the env file gets exports once, quoted', () => {
  const f = path.join(tmpdir(), 'env');
  writeEnvFile(f, { SUTARTA_DATA: "/a b/it's", SUTARTA_SESSION: 's1' });
  writeEnvFile(f, { SUTARTA_DATA: "/a b/it's", SUTARTA_SESSION: 's1' });
  assert.equal(fs.readFileSync(f, 'utf8'), "export SUTARTA_DATA='/a b/it'\\''s'\nexport SUTARTA_SESSION='s1'\n");
});

test('SecretError is raised when redaction cannot clean the text', () => {
  const s = store();
  assert.throws(() => s.safeWrite(path.join(s.dir, 'x'), 's' + 'k-' + 'A1b2C3d4E5f6G7h8I9j0K1l2'), SecretError);
});


test('parallel session updates lose nothing', () => {
  const data = tmpdir();
  const script = `
    import { Store } from ${JSON.stringify(path.join(REPO, 'core/store.js'))};
    const s = new Store({ data: process.argv[1], project: { key: 'abcdef0123456789', root: '/x', git: true } });
    s.updateSession('s1', (cur) => { cur['k' + process.argv[2]] = 1; });`;
  const procs = [];
  for (let i = 0; i < 8; i++) procs.push(new Promise((res) => {
    import('node:child_process').then(({ spawn }) => spawn(process.execPath, ['--input-type=module', '-e', script, data, String(i)], { stdio: 'ignore' }).on('exit', res));
  }));
  return Promise.all(procs).then(() => {
    const s = new Store({ data, project: { key: 'abcdef0123456789', root: '/x', git: true } });
    assert.equal(Object.keys(s.getSession('s1')).length, 8, JSON.stringify(s.getSession('s1')));
  });
});

test('a store written by a newer version is left alone', () => {
  const s = store();
  fs.mkdirSync(s.dir, { recursive: true });
  fs.writeFileSync(path.join(s.dir, 'project.json'), '{"format":2,"key":"abcdef0123456789"}\n');
  const s2 = new Store({ data: s.data, project: s.project });
  assert.ok(s2.readOnly);
  s2.saveProject();
  s2.setState('flags', { a: 1 });
  assert.equal(JSON.parse(fs.readFileSync(path.join(s.dir, 'project.json'), 'utf8')).format, 2);
  assert.ok(!fs.existsSync(path.join(s.dir, 'state')));
});

test('project.json and the identity cache write for a project under the temp folder', () => {
  const root = tmpdir();
  const data = tmpdir();
  const project = { key: shortHash(root, 16), root, git: false, origin: null, rootCommit: null };
  const s = new Store({ data, project });
  s.saveProject();
  assert.ok(fs.existsSync(path.join(s.dir, 'project.json')));
  writeIdentity(data, root, project);
  assert.deepEqual(readIdentity(data, root), project);
  assert.equal(shortHash('x').length, 12);
});

test('moveDir: to another disk (rename refused with EXDEV) it copies, then deletes', async () => {
  const { moveDir } = await import('../../core/store.js');
  const from = path.join(tmpdir(), 'memories'), to = path.join(tmpdir(), 'removed', 'x', 'memories');
  fs.mkdirSync(from); fs.writeFileSync(path.join(from, 'a.md'), 'a');
  const rename = fs.renameSync;
  fs.renameSync = () => { const e = new Error('cross-device link'); e.code = 'EXDEV'; throw e; };
  try { assert.equal(moveDir(from, to), true); } finally { fs.renameSync = rename; }
  assert.equal(fs.readFileSync(path.join(to, 'a.md'), 'utf8'), 'a');
  assert.equal(fs.existsSync(from), false);
});

test('a yes given per project, before it was per shared space, counts once and is then cleared', () => {
  const data = tmpdir(), space = tmpdir(), root = tmpdir();
  const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@x.invalid', ...args], { cwd, stdio: 'ignore' });
  fs.writeFileSync(path.join(space, 'repos.json'), JSON.stringify({ version: 1, name: 'team', repos: { web: { match: ['example.invalid/acme/web'] } } }));
  git(space, 'init', '-q', '-b', 'main'); git(space, 'add', '-A'); git(space, 'commit', '-qm', 'space');
  const env = { SUTARTA_SHARED: `file://${space}` };
  const { id } = teamConfig(env, { dataRoot: data }).teams[0];
  git(data, 'clone', '-q', space, path.join(data, 'shared', id, 'repo'));
  const project = { key: shortHash(root, 16), root, git: true, origin: 'example.invalid/acme/web', rootCommit: null };
  const open = () => openStore(project, { data, env });
  assert.equal(open().team.accepted, false);
  open().setState('team', { id });
  assert.equal(open().team.accepted, true, 'the old yes counts');
  assert.ok(roomYes(data, id));
  assert.deepEqual(open().getState('team', {}), {}, 'and is cleared');
  fs.rmSync(path.join(data, 'shared', id, 'accepted')); // the space removed, and a new copy later
  assert.equal(open().team.accepted, false, 'not a yes again');
});

test('a file of a rule that is there and cannot be looked at: its last version stays, and it is unread until it can', () => {
  const data = tmpdir(), project = { key: 'c'.repeat(16), root: tmpdir(), git: false, origin: null, rootCommit: null };
  const open = () => openStore(project, { data });
  const id = open().write({ kind: 'hold', decided_by: ['Ana'], paths: ['a/**'], why: null }, 'One').meta.id;
  assert.equal(open().list().length, 1);
  const old = new Date(Date.now() - 1e6);
  fs.utimesSync(open().memDir, old, old);
  const was = fs.statSync;
  fs.statSync = (p, ...a) => { if (String(p).endsWith(`${id}.md`)) throw Object.assign(new Error('closed'), { code: 'EACCES' }); return was(p, ...a); };
  try { const s = open(); assert.equal(s.list().length, 1); assert.deepEqual(s.unread(), [`${id}.md`]); } finally { fs.statSync = was; }
  // Put right by its permissions: neither the folder nor the file has changed.
  const later = open();
  assert.equal(later.list().length, 1);
  assert.deepEqual(later.unread(), []);
});

test('a lock left by a process that is gone is taken at once; one of a living process, or of another machine, is waited for', () => {
  const lock = path.join(tmpdir(), '.lock'), owner = path.join(lock, 'owner');
  let mine = '';
  dirLock(lock, () => { mine = fs.readFileSync(owner, 'utf8'); });
  const [, hex, where] = mine.split('.');
  if (process.platform === 'linux') assert.ok(where);
  const gone = spawnSync(process.execPath, ['-e', 'process.stdout.write(String(process.pid))'], { encoding: 'utf8' }).stdout;
  const held = (by) => { fs.mkdirSync(lock); fs.writeFileSync(owner, by); };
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
