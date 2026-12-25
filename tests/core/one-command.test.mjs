// What sutartaSafe lets through is run by a hook outside a CLI's sandbox, or approved without a prompt. So the words read
// here have to be the words a shell would pass on: compared with sh over lines put together from pieces that are hard to read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tmpdir } from '../helpers.mjs';
import { sutartaSafe } from '../../core/guards.js';
import { calls, plain } from '../../core/approval.js';

const PIECES = ["'", "'", "'", "'\\''", '"', '"', '\\', '`', '$', '$(echo A)', '`echo B`', '$HOME', "$'", ' ', ' ', 'a', 'it', '#', ';', '&', '|', '<', '>', '(', ')', '\n', '\\$', '\\`', '\\"', "\\'", "'`x`'", "'$y'", '"z"', '!', '{a,b}', '=', '<<E'];

test('a line that counts as one plain sutarta command has the same words here and in a shell', () => {
  let seed = 7;
  const pick = () => PIECES[(seed = (seed * 48271) % 2147483647) % PIECES.length], lines = new Set();
  for (let i = 0; i < 150000; i++) {
    const line = `sutarta list ${Array.from({ length: 1 + (i % 9) }, pick).join('')}`;
    if (!/\{a,b\}/.test(line) && sutartaSafe(line)) lines.add(line); // bash makes two words of {a,b}, sh doesn't
  }
  const safe = [...lines], ticks = safe.filter((l) => /[$`]/.test(l));
  assert.ok(safe.length > 1000 && ticks.length > 300, `${safe.length}, ${ticks.length}`);
  const r = spawnSync('sh', [], { cwd: tmpdir(), encoding: 'utf8', input: `sutarta() { printf '[%s]' "$@"; printf '\\n'; }\n${safe.join('\n')}\n`, maxBuffer: 1e8 });
  assert.equal(r.stderr, '');
  assert.deepEqual(r.stdout.split('\n').slice(0, -1), safe.map((l) => { const all = calls(l, '/'); assert.equal(all.length, 1, l); return all[0].map((w) => `[${w}]`).join(''); }));
  for (const l of safe) assert.ok(plain(l), l);
});
