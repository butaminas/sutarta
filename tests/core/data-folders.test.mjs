// The data folders of the person's agents stand in a file per project. Every hook asks for them several times.
import '../helpers.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { base, dataFolders } from '../../core/machine.js';

test('the per-project files are read once in a hook, however often it asks', (t) => {
  const dir = path.join(String(base()), 'projects');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  for (const [i, data] of ['/x/one', '/x/two', '/x/one'].entries()) {
    const d = path.join(dir, `${i}`.repeat(16));
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'project.json'), JSON.stringify({ format: 1, tools: [{ host: 'codex', agent: 'Codex', data }] }));
  }
  const read = t.mock.method(fs, 'readFileSync');
  for (let i = 0; i < 5; i++) assert.deepEqual(dataFolders().filter((d) => d.startsWith('/x/')).sort(), ['/x/one', '/x/two']);
  assert.ok(read.mock.callCount() >= 3);
  assert.equal(new Set(read.mock.calls.map((c) => c.arguments[0])).size, read.mock.callCount());
});
