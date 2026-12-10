// Agents working at once on one shared folder: four processes, two data folders (two agents on one
// machine), two repos. Nothing written is lost, no id is taken twice, a count raised by all of them
// adds up, and repos.json ends with each repo once.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Store, ID_RE } from '../../core/store.js';
import { identify } from '../../core/project.js';
import { project, git } from '../adapters/claude-code/flow.mjs';
import { tmpdir } from '../helpers.mjs';

const WORKER = path.join(path.dirname(fileURLToPath(import.meta.url)), 'shared-writer.mjs');
const N = 50, B = 20;

function run(...args) {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, [WORKER, ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d; });
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (code) => (code === 0 ? resolve(JSON.parse(out)) : reject(new Error(`writer failed (${code}): ${err}`))));
  });
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? [e.name + '/', ...walk(path.join(dir, e.name)).map((f) => `${e.name}/${f}`)] : [e.name]));
}

test('four agents writing to one folder at once: nothing lost, ids unique, counts add up, each repo listed once', async () => {
  const folder = path.join(tmpdir(), 'sutarta-memory');
  fs.mkdirSync(path.join(folder, 'memories'), { recursive: true });
  const repos = {};
  for (const name of ['api', 'web']) {
    const root = project();
    git(root, 'remote', 'add', 'origin', `https://example.invalid/acme/${name}.git`);
    const p = identify(root);
    // A block each repo's agents raise the breach count of, written before they start.
    const s = new Store({ data: tmpdir(), project: p, memDir: path.join(folder, 'memories') });
    const block = s.write({ kind: 'block', repo: name, state: 'active', breaches: 1, run: ['make deploy-prod'], paths: [], decided_by: ['me'] }, 'No prod deploys from here.').meta.id;
    repos[name] = { root, project: p, block };
  }
  const [dataA, dataB] = [tmpdir(), tmpdir()];
  // A scan before the writers start, kept on disk: the next store must still see what they add.
  const before = new Store({ data: dataA, project: repos.api.project, memDir: path.join(folder, 'memories') });
  assert.equal(before.listOwn({ status: null }).length, 2);

  const jobs = [];
  for (const name of ['api', 'web']) for (const data of [dataA, dataB]) jobs.push(run(data, repos[name].root, folder, String(N), repos[name].block, String(B)));
  const results = await Promise.all(jobs);

  const names = fs.readdirSync(path.join(folder, 'memories'));
  assert.equal(names.length, 4 * N + 2);
  const ids = names.map((f) => f.replace(/\.md$/, ''));
  assert.ok(ids.every((id) => ID_RE.test(id)), 'every file is id-shaped');
  assert.equal(new Set(ids).size, ids.length);
  const written = results.flatMap((r) => r.ids);
  assert.equal(new Set(written).size, 4 * N, 'no id handed out twice');
  assert.ok(written.every((id) => ids.includes(id)));

  for (const name of ['api', 'web']) {
    const s = new Store({ data: tmpdir(), project: repos[name].project, memDir: path.join(folder, 'memories') });
    assert.equal(s.read(repos[name].block).meta.breaches, 1 + 2 * B, `${name}: every raise counted`);
    const mine = s.listOwn().filter((m) => m.meta.repo === name);
    assert.equal(mine.filter((m) => m.meta.kind === 'hold').length, 2 * N);
  }
  assert.deepEqual(results.map((r) => r.name), ['api', 'api', 'web', 'web']);
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(path.join(folder, 'repos.json'), 'utf8')).repos).sort(), ['api', 'web']);

  const left = walk(folder).filter((f) => f.endsWith('.tmp') || f.startsWith('.lock'));
  assert.deepEqual(left, [], 'no temporary file or lock left behind');

  // The scan index on disk from before: a new store over the same data folder sees every file.
  const after = new Store({ data: dataA, project: repos.api.project, memDir: path.join(folder, 'memories') });
  assert.equal(after.listOwn({ status: null }).length, 4 * N + 2);
});

test('store: a taken id is drawn again; one the caller gave is never overwritten', () => {
  const s = new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
  const a = s.write({ kind: 'hold', decided_by: ['me'] }, 'first').meta;
  assert.throws(() => s.write({ kind: 'hold', id: a.id, decided_by: ['me'] }, 'second'), /already exists/);
  assert.equal(s.read(a.id).body, 'first');
  // The first id drawn is taken already: another one is drawn.
  const taken = `${a.id.slice(0, 9)}1a2b3c4d`;
  fs.writeFileSync(s.memoryFile(taken), fs.readFileSync(s.memoryFile(a.id), 'utf8'));
  const real = crypto.randomBytes;
  let first = true;
  crypto.randomBytes = (n) => (n === 4 && first ? ((first = false), Buffer.from('1a2b3c4d', 'hex')) : real(n));
  try {
    const b = s.write({ kind: 'hold', decided_by: ['me'] }, 'third').meta;
    assert.ok(!first, 'the taken id was drawn');
    assert.ok(![a.id, taken].includes(b.id));
    assert.equal(s.read(taken).body, 'first');
  } finally { crypto.randomBytes = real; }
});

test('store: only id-shaped files are read (a sync tool\'s conflicted copy is left alone)', () => {
  const s = new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
  const { meta } = s.write({ kind: 'hold', decided_by: ['me'] }, 'kept');
  const text = fs.readFileSync(s.memoryFile(meta.id), 'utf8');
  fs.writeFileSync(path.join(s.memDir, `${meta.id} (1).md`), text.replace('kept', 'conflicted copy'));
  fs.writeFileSync(path.join(s.memDir, `${meta.id.slice(0, -2)}.md`), text);
  fs.writeFileSync(path.join(s.memDir, 'notes.md'), text);
  s.deep = true;
  assert.deepEqual(s.listOwn().map((m) => m.body), ['kept']);
});

test('store: a patch given as a function is read under the lock', () => {
  const s = new Store({ data: tmpdir(), project: { key: 'abcdef0123456789', root: '/x', git: true } });
  const { meta } = s.write({ kind: 'block', breaches: 1, decided_by: ['me'] }, 'x');
  s.update(meta.id, (m) => ({ breaches: m.breaches + 1 }));
  s.update(meta.id, (m) => ({ breaches: m.breaches + 1 }));
  assert.equal(s.read(meta.id).meta.breaches, 3);
});
