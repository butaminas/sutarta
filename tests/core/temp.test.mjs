// A test process leaves none of its temp folders behind, and touches no other (tests/lib/temp.mjs).
import '../helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { REPO, tmpdir } from '../helpers.mjs';

const HELPERS = path.join(REPO, 'tests/helpers.mjs');
// A process that makes folders in a temp folder of its own, then runs `then`. → { left, code, err }
async function run(then, env = {}, signal = null) {
  const at = tmpdir(), outside = tmpdir();
  for (const n of ['sutarta-unit-AAAAAA', 'sutarta-home-AAAAAA']) fs.mkdirSync(path.join(at, n)); // another run's
  fs.writeFileSync(path.join(outside, 'kept.txt'), 'x');
  const code = `import fs from 'node:fs'; import path from 'node:path'; import { tmpdir, cliData } from ${JSON.stringify(HELPERS)};
    const dir = tmpdir(), closed = path.join(tmpdir('sutarta-other-'), 'closed'); cliData();
    fs.mkdirSync(path.join(dir, 'a/b'), { recursive: true }); fs.writeFileSync(path.join(dir, 'a/b/c.txt'), 'x');
    fs.symlinkSync(${JSON.stringify(outside)}, path.join(dir, 'link'));
    fs.mkdirSync(closed); fs.writeFileSync(path.join(closed, 'x.txt'), 'x'); fs.chmodSync(closed, 0);
    ${then}`;
  const p = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TEST_KEEP: '', ...env, TMPDIR: at, NODE_TEST_CONTEXT: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  if (signal) p.stdout.once('data', () => p.kill(signal));
  const ended = await new Promise((r) => { p.once('close', (c) => r(c)); });
  assert.equal(fs.readFileSync(path.join(outside, 'kept.txt'), 'utf8'), 'x', 'what a link leads to stays');
  const left = fs.readdirSync(at).sort();
  for (const n of left) if (n.startsWith('sutarta-other-')) fs.chmodSync(path.join(at, n, 'closed'), 0o700);
  return { left, code: ended, err };
}
const THEIRS = ['sutarta-home-AAAAAA', 'sutarta-unit-AAAAAA'];

test('a process that ends removes the folders it made, and only those', async () => {
  const { left, code, err } = await run('');
  assert.equal(code, 0, err);
  assert.deepEqual(left, THEIRS);
});

test('so does one that fails', async () => {
  const { left, code } = await run("throw new Error('no');");
  assert.equal(code, 1);
  assert.deepEqual(left, THEIRS);
});

for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130]]) test(`so does one stopped with ${signal}`, async () => {
  const r = await run("console.log('up'); setInterval(() => {}, 1000);", {}, signal);
  assert.equal(r.code, code);
  assert.deepEqual(r.left, THEIRS);
});

test('with TEST_KEEP they stay, and it says where', async () => {
  const { left, err } = await run('', { TEST_KEEP: '1' });
  assert.equal(left.length, THEIRS.length + 3);
  for (const n of left) if (!THEIRS.includes(n)) assert.ok(err.includes(n), `${n}\n${err}`);
});
