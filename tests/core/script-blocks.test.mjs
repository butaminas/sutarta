// A block on a script of the project covers that file: every way to start it, no other file or tool of its name.
// The contract tests (tests/contract/blocks.test.mjs) run a few of these through each CLI; this is the whole table.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { checkBlock } from '../../core/enforce.js';
import { partsOf } from '../../core/route.js';
import { tmpdir } from '../helpers.mjs';

const FILES = ['scripts/wipe.sh', 'server/scripts/wipe.sh', 'server/wipe.sh', 'node_modules/.bin/wipe.sh', 'vendor/bin/wipe.sh'];
const PACKAGE = { scripts: { wipe: './scripts/wipe.sh', 'wipe:all': 'sh scripts/wipe.sh --all', other: './server/scripts/wipe.sh' } };

function project() {
  const root = fs.realpathSync(tmpdir());
  spawnSync('git', ['init', '-q', root]);
  for (const f of FILES) { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), 'true\n'); }
  fs.writeFileSync(path.join(root, 'package.json'), JSON.stringify(PACKAGE));
  return root;
}
const stops = (root, run, command, cwd = root, parts = partsOf(command, cwd)) => {
  const b = { body: 'Never wipe', meta: { id: 'b', kind: 'block', state: 'active', start: 'strict', run: [].concat(run) } };
  return !!checkBlock(/** @type {any} */ ({ rules: { block: [b] }, root, cwd, command, parts, session: {}, turnKey: 't' }));
};

test('every way to start it is stopped, however the block was written', () => {
  const root = project();
  const ways = [
    './scripts/wipe.sh', 'scripts/wipe.sh', './scripts/../scripts/wipe.sh', `${root}/scripts/wipe.sh`, 'sh scripts/wipe.sh', 'sh ./scripts/wipe.sh', 'bash scripts/wipe.sh', 'bash -x scripts/wipe.sh --all',
    'bash -eo pipefail scripts/wipe.sh', '/bin/zsh scripts/wipe.sh', `dash ${root}/scripts/wipe.sh`, 'cd scripts && ./wipe.sh', 'cd scripts && sh wipe.sh', '(cd server && ls) && ./scripts/wipe.sh', 'cd server && sh ../scripts/wipe.sh',
    "bash -c './scripts/wipe.sh'", 'true; FORCE=1 ./scripts/wipe.sh', 'npm run wipe', 'pnpm wipe:all',
    '. scripts/wipe.sh', '. ./scripts/wipe.sh --all', 'source scripts/wipe.sh', 'cd scripts && . ./wipe.sh', "bash -c 'source scripts/wipe.sh'", 'set -e; source scripts/wipe.sh && ls',
  ];
  for (const run of ['./scripts/wipe.sh', 'scripts/wipe.sh', 'sh scripts/wipe.sh', 'bash scripts/wipe.sh', 'source scripts/wipe.sh', 'npm run wipe']) for (const c of ways) assert.equal(stops(root, run, c), true, `${run} | ${c}`);
  assert.equal(stops(root, 'scripts/wipe.sh', './wipe.sh', path.join(root, 'scripts')), true, 'from the folder the session is in');
  assert.equal(stops(root, 'scripts/wipe.sh', 'bash scripts/wipe.sh', root, undefined), true, 'without parts');
});

test('another file of that name, and a tool of that name, run', () => {
  const root = project();
  const others = [
    'server/scripts/wipe.sh', 'sh server/scripts/wipe.sh', 'cd server && ./scripts/wipe.sh', 'cd server && sh scripts/wipe.sh', './server/wipe.sh', 'cd server && ./wipe.sh', 'node_modules/.bin/wipe.sh', './vendor/bin/wipe.sh',
    '/opt/other/scripts/wipe.sh', 'sh /opt/other/scripts/wipe.sh', 'npm run other', 'cat scripts/wipe.sh', 'ls scripts', 'bash -n', 'sh', '. server/scripts/wipe.sh', 'cd server && source scripts/wipe.sh', 'source .env', '.',
  ];
  for (const run of ['./scripts/wipe.sh', 'sh scripts/wipe.sh']) for (const c of others) assert.equal(stops(root, run, c), false, `${run} | ${c}`);
  // Also with arguments, which used to make the bare name enough.
  for (const c of others.slice(0, 10)) assert.equal(stops(root, './scripts/wipe.sh --all', `${c} --all`), false, c);
  assert.equal(stops(root, './scripts/wipe.sh', './wipe.sh', path.join(root, 'server')), false);
});

test('arguments count, and a block on a program still covers it by its name', () => {
  const root = project();
  assert.equal(stops(root, './scripts/wipe.sh all', 'bash scripts/wipe.sh --now all'), true);
  assert.equal(stops(root, './scripts/wipe.sh all', 'bash scripts/wipe.sh one'), false);
  for (const c of ['rails db:drop', 'bin/rails db:drop', 'cd server && rails db:drop']) assert.equal(stops(root, 'rails db:drop', c), true, c);
  for (const c of ['rails db:drop', 'bin/rails db:drop']) assert.equal(stops(root, 'bin/rails db:drop', c), true, c);
  assert.equal(stops(root, 'node_modules/.bin/jest --all', './node_modules/.bin/jest --all'), true);
  assert.equal(stops(root, 'sh scripts/wipe.sh', 'docker compose exec app sh scripts/wipe.sh'), true, 'in a container');
});
