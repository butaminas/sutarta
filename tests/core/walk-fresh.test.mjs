// The turn's end looks for new instruction files without reading every folder again: the folders the
// last walk read are checked by mtime, and any change walks again.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from '../helpers.mjs';
import { walkSession, cachedList, freshWalks, walkTree } from '../../core/walk.js';
import { saveWalks } from '../../core/store.js';

test('a fresh walk reuses the list while no folder changed, and sees a file added deep down', () => {
  const root = tmpdir();
  fs.mkdirSync(path.join(root, 'a/b/c'), { recursive: true });
  fs.writeFileSync(path.join(root, 'CLAUDE.md'), 'x');
  walkSession({ data: tmpdir(), sid: 'walk-fresh', save: saveWalks });
  let walks = 0;
  const list = () => cachedList('md', root, () => { walks++; const out = []; walkTree(root, { file: (e, rel) => { if (e.name === 'CLAUDE.md') out.push(rel); } }); return out; });
  assert.deepEqual(list(), ['CLAUDE.md']);
  assert.deepEqual(freshWalks(true, list), ['CLAUDE.md']);
  assert.equal(walks, 1, 'nothing changed: not walked again');
  fs.writeFileSync(path.join(root, 'a/b/c/CLAUDE.md'), 'y');
  assert.deepEqual(list(), ['CLAUDE.md'], 'an ordinary hook keeps the session list');
  assert.deepEqual(freshWalks(true, list).sort(), ['CLAUDE.md', 'a/b/c/CLAUDE.md']);
  assert.equal(walks, 2);
  fs.mkdirSync(path.join(root, 'a/new'));
  fs.writeFileSync(path.join(root, 'a/new/CLAUDE.md'), 'z');
  assert.equal(freshWalks(true, list).length, 3);
  walkSession(null);
});
