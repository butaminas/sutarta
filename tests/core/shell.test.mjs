import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { splitCommands, words, simple, commands, scriptName, expand, normalise } from '../../core/shell.js';
import { tmpdir } from '../helpers.mjs';

test('split and words', () => {
  assert.deepEqual(splitCommands('a && b || c; d | e').map((x) => x.text), ['a', 'b', 'c', 'd', 'e']);
  assert.deepEqual(splitCommands('echo "a && b"; x').map((x) => x.text), ['echo "a && b"', 'x']);
  assert.deepEqual(words(`git commit -m "fix: it's done" 'x y'`), ['git', 'commit', '-m', "fix: it's done", 'x y']);
});

test('assignments and wrappers are stripped', () => {
  assert.deepEqual(simple('APP_ENV=test FOO=1 node --test a.js').argv, ['node', '--test', 'a.js']);
  assert.equal(simple('APP_ENV=test node x').env.APP_ENV, 'test');
  assert.deepEqual(simple('sudo -E rm -rf data').argv, ['rm', '-rf', 'data']);
});

test('sh -c is looked into', () => {
  assert.deepEqual(commands(`bash -c 'rm data/app.sqlite && echo ok'`).map((c) => c.argv[0]), ['rm', 'echo']);
  assert.deepEqual(commands(`bash -lc 'rm data/app.sqlite'`).map((c) => c.argv[0]), ['rm'], 'bash -lc too');
  assert.deepEqual(commands(`sh -ec 'rm x'`).map((c) => c.argv[0]), ['rm']);
});

test('package-manager scripts', () => {
  assert.equal(scriptName(['npm', 'run', 'db:fresh', '--', '--force']), 'db:fresh');
  assert.equal(scriptName(['npm', '--silent', 'run', 'build']), 'build');
  assert.equal(scriptName(['npm', 'test']), 'test');
  assert.equal(scriptName(['npm', 't']), 'test');
  assert.equal(scriptName(['yarn', 'lint']), 'lint');
  assert.equal(scriptName(['pnpm', 'install']), null);
  assert.equal(scriptName(['npm', 'install']), null);
  assert.equal(scriptName(['node', 'x.js']), null);
});

test('scripts expand to their bodies', () => {
  const d = tmpdir();
  fs.writeFileSync(path.join(d, 'package.json'), JSON.stringify({ scripts: { reset: 'npm run wipe', wipe: 'node scripts/db.mjs wipe' } }));
  const ex = expand('npm run reset', d);
  assert.ok(ex.some((c) => c.argv.join(' ') === 'node scripts/db.mjs wipe' && c.viaScript === 'wipe'));
});

test('normalise drops assignments and extra spaces', () => {
  assert.equal(normalise('APP_ENV=test   node   --test  a.js'), 'node --test a.js');
});

test('guards share shell words and keep actual redirects separate from data', () => {
  const part = simple(`/usr/bin/env MODE=test clau'de' pl\\ugin "con"figure '>' 2>>"log file"`);
  assert.deepEqual(part.argv, ['claude', 'plugin', 'configure', '>']);
  assert.deepEqual(part.redirects, [{ op: '>>', target: 'log file', fd: '2' }]);
  assert.deepEqual(words('echo "a\\b" "a\\\"b" con\\\nfigure'), ['echo', 'a\\b', 'a"b', 'configure']);
  assert.ok(simple('claude plugin "config').incomplete);
});
